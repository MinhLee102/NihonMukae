package com.nihonmukae.backend.kaiwa;

import com.nihonmukae.backend.auth.UserRepository;
import com.nihonmukae.backend.auth.jwt.JwtUserPrincipal;
import com.nihonmukae.backend.consent.ConsentController;
import com.nihonmukae.backend.kaiwa.KaiwaService.Event;
import com.nihonmukae.backend.kaiwa.KaiwaService.SaveRequest;
import com.nihonmukae.backend.kaiwa.KaiwaService.SessionDto;
import com.nihonmukae.backend.kaiwa.KaiwaService.Stats;
import com.nihonmukae.backend.shared.entity.User;
import com.nihonmukae.backend.shared.exception.NotFoundException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Cần Postgres (như BackendApplicationTests). Không dùng @Transactional ở test để kiểm tra đúng commit và rollback. */
@SpringBootTest
class KaiwaSessionTest {

    static final OffsetDateTime T0 = OffsetDateTime.parse("2026-12-01T10:00:00Z");
    static final Event ERROR = new Event("error", Map.of("turn", 1, "original", "社長が参ります", "corrected", "社長がいらっしゃいます"));

    @Autowired KaiwaService service;
    @Autowired ConsentController consents;
    @Autowired UserRepository users;
    @Autowired JdbcTemplate jdbc;

    UUID userId;
    UUID otherId;

    @BeforeEach
    void setUp() {
        userId = newUser();
        otherId = newUser();
    }

    @AfterEach
    void tearDown() {
        jdbc.update("DELETE FROM users WHERE id IN (?, ?)", userId, otherId);
        assertEquals(0, events(), "xoá tài khoản phải xoá luôn sự kiện");
    }

    private UUID newUser() {
        UUID id = users.save(User.builder().email("kaiwa-" + UUID.randomUUID() + "@example.test").build()).getId();
        consents.accept(new JwtUserPrincipal(id, "x", "USER"), "kaiwa", new ConsentController.AcceptRequest(2));
        return id;
    }

    private JwtUserPrincipal admin() {
        return new JwtUserPrincipal(userId, "x", "ADMIN");
    }

    private void acceptEvents() {
        consents.accept(admin(), "kaiwa_events", new ConsentController.AcceptRequest(1));
    }

    private static SaveRequest request(UUID clientId, List<Event> events) {
        return new SaveRequest(clientId, 3, "Báo lỗi", "Tóm tắt", 4, T0, T0.plusMinutes(9),
                "mistake-apology", "keigo", new Stats(4, 2, 1, 1, 2, 3, 0), events);
    }

    private int events() {
        return jdbc.queryForObject("SELECT count(*) FROM kaiwa_events WHERE user_id IN (?, ?)", Integer.class, userId, otherId);
    }

    private int sessions() {
        return jdbc.queryForObject("SELECT count(*) FROM kaiwa_sessions WHERE user_id = ?", Integer.class, userId);
    }

    private Map<String, Object> row(UUID id) {
        return jdbc.queryForMap("SELECT * FROM kaiwa_sessions WHERE id = ?", id);
    }

    private void assertNoDetails(UUID id) {
        Map<String, Object> row = row(id);
        assertNull(row.get("scenario_id"));
        assertNull(row.get("register"));
        assertNull(row.get("stats"));
        assertEquals(0, events());
    }

    @Test
    void adminWithConsentStoresDetails() {
        acceptEvents();
        SessionDto s = service.save(userId, true, request(UUID.randomUUID(), List.of(ERROR, new Event("goal_done", Map.of("turn", 2, "goalId", "g1")))));

        Map<String, Object> row = row(s.id());
        assertEquals("mistake-apology", row.get("scenario_id"));
        assertEquals("keigo", row.get("register"));
        assertTrue(row.get("stats").toString().contains("\"goalsTotal\": 3"));
        assertTrue(row.get("stats").toString().contains("\"hintUses\": 2"));
        assertTrue(row.get("stats").toString().contains("\"revealTextCount\": 1"));
        assertEquals(2, events());
        assertEquals("社長が参ります", jdbc.queryForObject(
                "SELECT payload->>'original' FROM kaiwa_events WHERE session_id = ? AND kind = 'error'", String.class, s.id()));
        assertTrue(s.endedAt().isEqual(T0.plusMinutes(9)), "giữ giờ kết thúc thật khi gửi muộn");

        service.delete(userId, s.id());
        assertEquals(0, events(), "xoá buổi thì sự kiện bị xoá theo");
    }

    @Test
    void ordinaryUserAndAdminWithoutConsentStoreOnlyTheSummary() {
        List<Event> invalid = List.of(new Event("lạ", null));
        assertNoDetails(service.save(userId, true, request(UUID.randomUUID(), List.of(ERROR))).id());
        assertNoDetails(service.save(userId, false, request(UUID.randomUUID(), invalid)).id());
        // Có dòng đồng ý nhưng không còn là ADMIN
        acceptEvents();
        assertNoDetails(service.save(userId, false, request(UUID.randomUUID(), List.of(ERROR))).id());
        // Đồng ý ở phiên bản cũ
        jdbc.update("UPDATE user_consents SET version = 0 WHERE user_id = ? AND kind = 'kaiwa_events'", userId);
        assertNoDetails(service.save(userId, true, request(UUID.randomUUID(), List.of(ERROR))).id());
    }

    @Test
    void onlyAdminCanAcceptEvents() {
        assertThrows(AccessDeniedException.class, () -> consents.accept(new JwtUserPrincipal(userId, "x", "USER"),
                "kaiwa_events", new ConsentController.AcceptRequest(1)));
        assertFalse(consents.status(admin(), "kaiwa_events").getData().accepted());
    }

    @Test
    void withdrawingDeletesDetailsButKeepsSummaries() {
        acceptEvents();
        UUID id = service.save(userId, true, request(UUID.randomUUID(), List.of(ERROR))).id();
        consents.accept(new JwtUserPrincipal(otherId, "x", "ADMIN"), "kaiwa_events", new ConsentController.AcceptRequest(1));
        service.save(otherId, true, request(UUID.randomUUID(), List.of(ERROR)));

        consents.withdraw(admin(), "kaiwa_events");

        assertEquals(1, events(), "chỉ còn sự kiện của người khác");
        assertNull(row(id).get("stats"));
        assertEquals("Tóm tắt", row(id).get("summary"));
        assertFalse(consents.status(admin(), "kaiwa_events").getData().accepted());
    }

    @Test
    void resendingTheSameSessionReturnsTheSavedOne() {
        acceptEvents();
        UUID cid = UUID.randomUUID();
        SessionDto first = service.save(userId, true, request(cid, List.of(ERROR)));
        SessionDto again = service.save(userId, true, request(cid, List.of(ERROR)));
        assertEquals(first.id(), again.id());
        assertEquals(1, sessions());
        assertEquals(1, events());
        // Người khác dùng trùng mã vẫn là buổi riêng
        assertFalse(first.id().equals(service.save(otherId, false, request(cid, null)).id()));
        // Client cũ không gửi mã: mỗi lần là một buổi
        service.save(userId, false, request(null, null));
        service.save(userId, false, request(null, null));
        assertEquals(3, sessions());
    }

    @Test
    void sendingFromTwoTabsAtOnceCreatesOneSession() throws Exception {
        UUID cid = UUID.randomUUID();
        try (var pool = Executors.newFixedThreadPool(6)) {
            Callable<UUID> save = () -> service.save(userId, false, request(cid, null)).id();
            var ids = new ArrayList<UUID>();
            for (var f : pool.invokeAll(Collections.nCopies(6, save))) {
                ids.add(f.get());
            }
            assertEquals(1, ids.stream().distinct().count());
        }
        assertEquals(1, sessions());
    }

    @Test
    void oldestSessionIsRemovedAtTheLimit() {
        jdbc.update("""
                INSERT INTO kaiwa_sessions (user_id, level, topic, summary, started_at, ended_at)
                SELECT ?, 3, 'buổi ' || i, 's', now() - make_interval(days => i), now() - make_interval(days => i)
                FROM generate_series(1, 200) i
                """, userId);
        service.save(otherId, false, request(UUID.randomUUID(), null));
        assertEquals(200, service.list(userId).size());

        SessionDto s = service.save(userId, false,
                new SaveRequest(UUID.randomUUID(), 3, "mới", "s", 1, null, null, null, null, null, null));
        List<String> topics = service.list(userId).stream().map(SessionDto::topic).toList();
        assertEquals(200, sessions());
        assertEquals("mới", topics.get(0));
        assertTrue(topics.contains("buổi 199"));
        assertFalse(topics.contains("buổi 200"));

        // Buổi gửi lại rất muộn vẫn được giữ, buổi cũ nhất trong số còn lại bị xoá
        OffsetDateTime old = OffsetDateTime.now().minusYears(2);
        SessionDto late = service.save(userId, false,
                new SaveRequest(UUID.randomUUID(), 3, "gửi muộn", "s", 1, old, old, null, null, null, null));
        List<UUID> ids = service.list(userId).stream().map(SessionDto::id).toList();
        assertEquals(200, sessions());
        assertTrue(ids.containsAll(List.of(s.id(), late.id())));
        assertEquals(1, service.list(otherId).size(), "không đụng tới buổi của người khác");
    }

    @Test
    void invalidEventsRejectTheWholeSave() {
        acceptEvents();
        List<List<Event>> bad = List.of(
                Collections.nCopies(51, ERROR),
                List.of(ERROR, new Event("target_used", Map.of())),
                List.of(new Event("error", null)),
                List.of(new Event("error", Map.of("original", "あ".repeat(700)))));
        for (List<Event> events : bad) {
            assertThrows(IllegalArgumentException.class, () -> service.save(userId, true, request(UUID.randomUUID(), events)));
        }
        assertEquals(0, sessions());
        service.save(userId, true, request(UUID.randomUUID(), Collections.nCopies(50, ERROR)));
        assertEquals(50, events());
    }

    @Test
    void usersCannotSeeOrDeleteEachOthersSessions() {
        UUID id = service.save(userId, false, request(UUID.randomUUID(), null)).id();
        assertTrue(service.list(otherId).isEmpty());
        assertThrows(NotFoundException.class, () -> service.delete(otherId, id));
        assertEquals(1, sessions());
    }

    @Test
    void consentIsRequiredAndSavesAreRateLimited() {
        UUID cid = UUID.randomUUID();
        for (int i = 0; i < KaiwaService.SAVES_PER_HOUR; i++) {
            service.save(userId, false, request(cid, null));
        }
        assertThrows(IllegalArgumentException.class, () -> service.save(userId, false, request(cid, null)));

        consents.withdraw(new JwtUserPrincipal(otherId, "x", "USER"), "kaiwa");
        assertThrows(IllegalArgumentException.class, () -> service.save(otherId, false, request(cid, null)));
        assertEquals(1, Stream.of(userId, otherId).mapToInt(u -> service.list(u).size()).sum());
    }
}
