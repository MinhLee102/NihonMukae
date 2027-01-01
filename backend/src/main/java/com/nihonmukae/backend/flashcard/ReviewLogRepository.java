package com.nihonmukae.backend.flashcard;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Types;
import java.time.ZonedDateTime;
import java.util.UUID;

/** Nhật ký ôn thẻ, chỉ thêm không sửa. Gọi trong transaction của lần chấm để hai bên cùng lưu hoặc cùng huỷ. */
@Repository
public class ReviewLogRepository {

    /** intervalBefore và easeBefore là null ở lần ôn đầu tiên của thẻ. */
    public record Entry(UUID userId, UUID cardId, String rating, ZonedDateTime reviewedAt,
                        Integer intervalBefore, int intervalAfter, Float easeBefore, float easeAfter) {
    }

    private final NamedParameterJdbcTemplate jdbc;

    public ReviewLogRepository(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public void add(Entry e) {
        jdbc.update("""
                INSERT INTO flashcard_review_log (user_id, card_id, rating, reviewed_at,
                    interval_before, interval_after, ease_before, ease_after)
                VALUES (:uid, :card, :rating, :at, :intervalBefore, :intervalAfter, :easeBefore, :easeAfter)
                """, new MapSqlParameterSource("uid", e.userId()).addValue("card", e.cardId())
                .addValue("rating", e.rating()).addValue("at", e.reviewedAt().toOffsetDateTime())
                .addValue("intervalBefore", e.intervalBefore(), Types.INTEGER).addValue("intervalAfter", e.intervalAfter())
                .addValue("easeBefore", e.easeBefore(), Types.REAL).addValue("easeAfter", e.easeAfter()));
    }
}
