package com.nihonmukae.backend.kaiwa;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nihonmukae.backend.consent.ConsentController;
import com.nihonmukae.backend.shared.config.RateLimiter;
import com.nihonmukae.backend.shared.exception.NotFoundException;
import java.nio.charset.StandardCharsets;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class KaiwaService {

    static final int MAX_SESSIONS_PER_USER = 200;
    static final int MAX_SUMMARY = 3000;
    static final int MAX_EVENTS = 50;
    static final int MAX_PAYLOAD_BYTES = 2048;
    static final int SAVES_PER_HOUR = 30;
    private static final Set<String> EVENT_KINDS = Set.of("error", "struggle", "goal_done");
    private static final Set<String> REGISTERS = Set.of("casual", "teinei", "keigo");
    private static final String COLUMNS = "id, client_session_id, level, topic, summary, turns, started_at, ended_at";

    public record Stats(Integer turns, Integer hintUses, Integer revealTextCount, Integer viFallbacks,
                        Integer goalsDone, Integer goalsTotal, Integer parseFailures) {
    }

    public record Event(String kind, Map<String, Object> payload) {
    }

    /** scenarioId, register, stats và events chỉ được lưu cho ADMIN đã bật đồng ý 'kaiwa_events', còn lại bị bỏ qua. */
    public record SaveRequest(UUID clientSessionId, Integer level, String topic, String summary, Integer turns,
                              OffsetDateTime startedAt, OffsetDateTime endedAt,
                              String scenarioId, String register, Stats stats, List<Event> events) {
    }

    public record SessionDto(UUID id, UUID clientSessionId, int level, String topic, String summary, int turns,
                             OffsetDateTime startedAt, OffsetDateTime endedAt) {
    }

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final RateLimiter limiter = new RateLimiter(SAVES_PER_HOUR, 60 * 60_000L);

    public KaiwaService(NamedParameterJdbcTemplate jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
    }

    public List<SessionDto> list(UUID userId) {
        return jdbc.query("SELECT " + COLUMNS + " FROM kaiwa_sessions WHERE user_id = :uid ORDER BY ended_at DESC LIMIT "
                + MAX_SESSIONS_PER_USER, new MapSqlParameterSource("uid", userId), (rs, i) -> toDto(rs));
    }

    /**
     * Lưu buổi, sự kiện và xoá buổi cũ nhất khi vượt giới hạn, tất cả trong một transaction.
     * Gửi lại cùng clientSessionId thì trả về buổi đã lưu.
     */
    @Transactional
    public SessionDto save(UUID userId, boolean admin, SaveRequest req) {
        if (!limiter.tryAcquire(userId.toString(), System.currentTimeMillis())) {
            throw new IllegalArgumentException("Bạn lưu quá nhiều buổi trong một giờ, vui lòng thử lại sau");
        }
        MapSqlParameterSource uid = new MapSqlParameterSource("uid", userId);
        Integer consented = jdbc.queryForObject("SELECT count(*) FROM user_consents WHERE user_id = :uid AND kind = 'kaiwa'",
                uid, Integer.class);
        if (consented == null || consented == 0) {
            throw new IllegalArgumentException("Bạn cần đồng ý điều khoản dùng Kaiwa trước");
        }
        int level = req.level() == null ? 0 : req.level();
        if (level < 1 || level > 5) {
            throw new IllegalArgumentException("Cấp độ phải từ N1 đến N5");
        }
        String topic = clean(req.topic(), 200);
        String summary = clean(req.summary(), MAX_SUMMARY);
        if (topic.isEmpty() || summary.isEmpty()) {
            throw new IllegalArgumentException("Cần có chủ đề và tóm tắt");
        }

        // Các lần lưu của cùng một người chạy lần lượt: hai tab gửi cùng buổi không tạo hai dòng, và đếm giới hạn luôn đúng.
        // Việc rút đồng ý cũng khoá dòng này, nên không có chi tiết nào lọt vào sau khi đã rút.
        lockUser(jdbc, userId);

        if (req.clientSessionId() != null) {
            List<SessionDto> existing = jdbc.query("SELECT " + COLUMNS
                            + " FROM kaiwa_sessions WHERE user_id = :uid AND client_session_id = :cid",
                    new MapSqlParameterSource("uid", userId).addValue("cid", req.clientSessionId()), (rs, i) -> toDto(rs));
            if (!existing.isEmpty()) {
                return existing.get(0);
            }
        }

        boolean detailed = admin && ConsentController.isAccepted(jdbc, userId, ConsentController.KAIWA_EVENTS);
        List<Event> events = detailed && req.events() != null ? req.events() : List.of();
        List<String> payloads = validate(events);
        String register = detailed ? blankToNull(req.register()) : null;
        if (register != null && !REGISTERS.contains(register)) {
            throw new IllegalArgumentException("Mức lịch sự không hợp lệ");
        }

        OffsetDateTime now = OffsetDateTime.now();
        // Buổi gửi lại sau khi mất mạng giữ đúng giờ kết thúc thật
        OffsetDateTime ended = req.endedAt() == null || req.endedAt().isAfter(now) ? now : req.endedAt();
        OffsetDateTime started = req.startedAt() == null || req.startedAt().isAfter(ended) ? ended : req.startedAt();
        SessionDto saved = jdbc.queryForObject("""
                INSERT INTO kaiwa_sessions (user_id, client_session_id, level, topic, summary, turns, started_at, ended_at,
                                            scenario_id, register, stats)
                VALUES (:uid, :cid, :level, :topic, :summary, :turns, :started, :ended,
                        :scenario, :register, CAST(:stats AS jsonb))
                RETURNING\s""" + COLUMNS, new MapSqlParameterSource("uid", userId).addValue("cid", req.clientSessionId())
                .addValue("level", level).addValue("topic", topic).addValue("summary", summary)
                .addValue("turns", count(req.turns())).addValue("started", started).addValue("ended", ended)
                .addValue("scenario", detailed ? blankToNull(clean(req.scenarioId(), 64)) : null)
                .addValue("register", register)
                .addValue("stats", detailed && req.stats() != null ? json(normalize(req.stats())) : null), (rs, i) -> toDto(rs));

        MapSqlParameterSource[] rows = new MapSqlParameterSource[events.size()];
        for (int i = 0; i < rows.length; i++) {
            rows[i] = new MapSqlParameterSource("sid", saved.id()).addValue("uid", userId)
                    .addValue("kind", events.get(i).kind()).addValue("payload", payloads.get(i));
        }
        if (rows.length > 0) {
            jdbc.batchUpdate("""
                    INSERT INTO kaiwa_events (session_id, user_id, kind, payload)
                    VALUES (:sid, :uid, :kind, CAST(:payload AS jsonb))
                    """, rows);
        }

        // Không xoá buổi vừa lưu, kể cả khi nó là buổi cũ được gửi lại muộn
        jdbc.update("""
                DELETE FROM kaiwa_sessions WHERE id IN (
                    SELECT id FROM kaiwa_sessions WHERE user_id = :uid AND id <> :id
                    ORDER BY ended_at DESC, id OFFSET :keep)
                """, new MapSqlParameterSource("uid", userId).addValue("id", saved.id()).addValue("keep", MAX_SESSIONS_PER_USER - 1));
        return saved;
    }

    public void delete(UUID userId, UUID id) {
        int n = jdbc.update("DELETE FROM kaiwa_sessions WHERE id = :id AND user_id = :uid",
                new MapSqlParameterSource("id", id).addValue("uid", userId));
        if (n == 0) {
            throw new NotFoundException("Không tìm thấy buổi hội thoại");
        }
    }

    /** NO KEY UPDATE: không chặn các bảng khác đang thêm dòng tham chiếu tới user này. */
    public static void lockUser(NamedParameterJdbcTemplate jdbc, UUID userId) {
        jdbc.query("SELECT id FROM users WHERE id = :uid FOR NO KEY UPDATE", new MapSqlParameterSource("uid", userId), rs -> {
        });
    }

    /** Trả payload dạng JSON theo đúng thứ tự sự kiện. */
    private List<String> validate(List<Event> events) {
        if (events.size() > MAX_EVENTS) {
            throw new IllegalArgumentException("Tối đa " + MAX_EVENTS + " sự kiện mỗi buổi");
        }
        return events.stream().map(e -> {
            if (e == null || e.kind() == null || !EVENT_KINDS.contains(e.kind()) || e.payload() == null) {
                throw new IllegalArgumentException("Sự kiện không hợp lệ");
            }
            String payload = json(e.payload());
            if (payload.getBytes(StandardCharsets.UTF_8).length > MAX_PAYLOAD_BYTES) {
                throw new IllegalArgumentException("Sự kiện quá dài");
            }
            return payload;
        }).toList();
    }

    private String json(Object value) {
        try {
            return mapper.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalArgumentException("Dữ liệu không hợp lệ");
        }
    }

    private static Stats normalize(Stats s) {
        return new Stats(count(s.turns()), count(s.hintUses()), count(s.revealTextCount()), count(s.viFallbacks()),
                count(s.goalsDone()), count(s.goalsTotal()), count(s.parseFailures()));
    }

    private static int count(Integer n) {
        return Math.max(0, Math.min(n == null ? 0 : n, 1000));
    }

    private static SessionDto toDto(ResultSet rs) throws SQLException {
        return new SessionDto(rs.getObject("id", UUID.class), rs.getObject("client_session_id", UUID.class), rs.getInt("level"),
                rs.getString("topic"), rs.getString("summary"), rs.getInt("turns"),
                rs.getObject("started_at", OffsetDateTime.class), rs.getObject("ended_at", OffsetDateTime.class));
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s;
    }

    static String clean(String s, int max) {
        String t = s == null ? "" : s.trim();
        return t.length() > max ? t.substring(0, max) : t;
    }
}
