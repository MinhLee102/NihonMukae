package com.nihonmukae.backend.flashcard;

import com.nihonmukae.backend.auth.UserRepository;
import com.nihonmukae.backend.shared.entity.Flashcard;
import com.nihonmukae.backend.shared.entity.FlashcardDeck;
import com.nihonmukae.backend.shared.entity.User;
import com.nihonmukae.backend.shared.exception.NotFoundException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** Cần Postgres (như BackendApplicationTests). Không dùng @Transactional ở test để kiểm tra đúng commit và rollback. */
@SpringBootTest
class ReviewLogTest {

    @Autowired FlashcardService service;
    @Autowired UserRepository users;
    @Autowired DeckRepository decks;
    @Autowired CardRepository cards;
    @Autowired JdbcTemplate jdbc;
    @Autowired TransactionTemplate tx;

    UUID userId;
    UUID deckId;
    UUID cardId;

    @BeforeEach
    void setUp() {
        User user = users.save(User.builder().email("review-log-" + UUID.randomUUID() + "@example.test").build());
        FlashcardDeck deck = decks.save(FlashcardDeck.builder().user(user).name("Test").build());
        Flashcard card = cards.save(Flashcard.builder().deck(deck).front("犬").back("con chó").build());
        userId = user.getId();
        deckId = deck.getId();
        cardId = card.getId();
    }

    @AfterEach
    void tearDown() {
        jdbc.update("DELETE FROM users WHERE id = ?", userId);
        assertEquals(0, log().size(), "xoá tài khoản phải xoá luôn nhật ký");
    }

    private List<Map<String, Object>> log() {
        return jdbc.queryForList("SELECT * FROM flashcard_review_log WHERE user_id = ? ORDER BY id", userId);
    }

    @ParameterizedTest
    @ValueSource(strings = {"again", "hard", "normal", "easy"})
    void everyRatingWritesOneRow(String rating) {
        var result = service.reviewCard(userId, cardId, rating);

        assertEquals(1, log().size());
        Map<String, Object> row = log().get(0);
        assertEquals(rating, row.get("rating"));
        assertEquals(cardId, row.get("card_id"));
        assertNull(row.get("interval_before"));
        assertNull(row.get("ease_before"));
        assertEquals(result.getIntervalDays(), row.get("interval_after"));
        assertEquals(result.getEaseFactor(), row.get("ease_after"));
    }

    @Test
    void ratingIsStoredInLowerCase() {
        service.reviewCard(userId, cardId, "EASY");
        assertEquals("easy", log().get(0).get("rating"));
    }

    @Test
    void extraReviewOfACardThatIsNotDueIsLoggedWithUnchangedSchedule() {
        service.reviewCard(userId, cardId, "normal");
        service.reviewCard(userId, cardId, "easy");

        assertEquals(2, log().size());
        Map<String, Object> row = log().get(1);
        assertEquals(row.get("interval_before"), row.get("interval_after"));
        assertEquals(row.get("ease_before"), row.get("ease_after"));
    }

    @Test
    void dueCardLogsStateBeforeAndAfter() {
        service.reviewCard(userId, cardId, "normal");
        jdbc.update("UPDATE flashcard_reviews SET next_review_at = now() - interval '1 day' WHERE card_id = ?", cardId);
        service.reviewCard(userId, cardId, "easy");

        Map<String, Object> row = log().get(1);
        assertEquals(1, row.get("interval_before"));
        assertEquals(6, row.get("interval_after"));
        assertEquals(log().get(0).get("ease_after"), row.get("ease_before"));
        assertEquals((Float) row.get("ease_before") + 0.1f, (Float) row.get("ease_after"), 0.001f);
    }

    @Test
    void rolledBackReviewLeavesNoLog() {
        assertThrows(IllegalStateException.class, () -> tx.executeWithoutResult(s -> {
            service.reviewCard(userId, cardId, "normal");
            throw new IllegalStateException("lỗi sau khi chấm");
        }));

        assertEquals(0, log().size());
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM flashcard_reviews WHERE card_id = ?", Integer.class, cardId));
    }

    @Test
    void rejectedReviewsLeaveNoLog() {
        assertThrows(IllegalArgumentException.class, () -> service.reviewCard(userId, cardId, "sai"));
        assertThrows(NotFoundException.class, () -> service.reviewCard(UUID.randomUUID(), cardId, "easy"));
        assertEquals(0, log().size());
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM flashcard_review_log WHERE card_id = ?", Integer.class, cardId));
    }

    @Test
    void deletingTheDeckKeepsTheHistory() {
        service.reviewCard(userId, cardId, "again");
        service.deleteDeck(userId, deckId);

        assertEquals(1, log().size());
        assertNull(log().get(0).get("card_id"));
        assertEquals("again", log().get(0).get("rating"));
    }
}
