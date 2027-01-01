package com.nihonmukae.backend.flashcard;

import com.nihonmukae.backend.auth.UserRepository;
import com.nihonmukae.backend.flashcard.FlashcardService.ImportRequest;
import com.nihonmukae.backend.flashcard.FlashcardService.ImportResult;
import com.nihonmukae.backend.flashcard.FlashcardService.ImportRow;
import com.nihonmukae.backend.flashcard.FlashcardService.KaiwaSource;
import com.nihonmukae.backend.flashcard.dto.CardResponse;
import com.nihonmukae.backend.shared.entity.Flashcard;
import com.nihonmukae.backend.shared.entity.FlashcardDeck;
import com.nihonmukae.backend.shared.entity.User;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Hàng đợi ôn chung và thẻ tạo từ Kaiwa. Cần Postgres. */
@SpringBootTest
class SharedReviewTest {

    @Autowired FlashcardService service;
    @Autowired UserRepository users;
    @Autowired DeckRepository decks;
    @Autowired CardRepository cards;
    @Autowired JdbcTemplate jdbc;

    UUID userId;
    UUID otherId;
    FlashcardDeck first;
    FlashcardDeck second;

    @BeforeEach
    void setUp() {
        userId = user();
        otherId = user();
        first = deck(userId, "A");
        second = deck(userId, "B");
    }

    @AfterEach
    void tearDown() {
        jdbc.update("DELETE FROM users WHERE id IN (?, ?)", userId, otherId);
    }

    private UUID user() {
        return users.save(User.builder().email("shared-" + UUID.randomUUID() + "@example.test").build()).getId();
    }

    private FlashcardDeck deck(UUID owner, String name) {
        return decks.save(FlashcardDeck.builder().user(users.getReferenceById(owner)).name(name).build());
    }

    private UUID card(FlashcardDeck deck, String front) {
        return cards.save(Flashcard.builder().deck(deck).front(front).back("x").build()).getId();
    }

    private Set<UUID> queue() {
        return service.getReviewCards(userId, null).stream().map(CardResponse::getId).collect(Collectors.toSet());
    }

    @Test
    void queueHasDueCardsOfEveryDeckAndMatchesStats() {
        UUID fresh = card(first, "mới");
        UUID scheduled = card(first, "chưa đến hạn");
        UUID overdue = card(second, "quá hạn");
        card(deck(otherId, "C"), "của người khác");
        service.reviewCard(userId, scheduled, "easy");
        service.reviewCard(userId, overdue, "normal");
        jdbc.update("UPDATE flashcard_reviews SET next_review_at = now() - interval '1 day' WHERE card_id = ?", overdue);

        assertEquals(Set.of(fresh, overdue), queue());
        assertEquals(2, service.getStats(userId).getDueToday());

        // Chấm thẻ trong hàng đợi chung đổi lịch như ôn từng bộ
        service.reviewCard(userId, overdue, "easy");
        assertEquals(Set.of(fresh), queue());
        assertEquals(1, service.getStats(userId).getDueToday());
    }

    @Test
    void limitKeepsTheHardCardsFirst() {
        for (int i = 0; i < 5; i++) {
            card(first, "mới " + i);
        }
        UUID hard = card(second, "khó");
        service.reviewCard(userId, hard, "again");
        jdbc.update("UPDATE flashcard_reviews SET next_review_at = now() - interval '1 hour' WHERE card_id = ?", hard);

        List<CardResponse> list = service.getReviewCards(userId, 3);
        assertEquals(3, list.size());
        assertEquals(hard, list.get(0).getId());
        assertEquals(second.getId(), list.get(0).getDeckId());
    }

    private static ImportRow kaiwa(UUID session, String errorType, String back) {
        return new ImportRow("custom", "Báo đến muộn\nCâu sai: 社長が参ります", back, "", new KaiwaSource(session, errorType));
    }

    private ImportResult add(FlashcardDeck deck, ImportRow... rows) {
        return service.importCards(userId, deck.getId(), new ImportRequest(List.of(rows)));
    }

    @Test
    void kaiwaCardsKeepTheirSourceAndAreNotAddedTwice() {
        UUID session = UUID.randomUUID();
        ImportRow error = kaiwa(session, "register", "社長がいらっしゃいます\nDùng 尊敬語");
        ImportRow phrase = kaiwa(session, null, "確認不足");

        assertEquals(new ImportResult(2, 1, 1, List.of()), add(first, error, phrase, error));
        Map<String, Object> extra = cards.findByDeckIdOrderByCreatedAtAsc(first.getId()).stream()
                .filter(c -> c.getBack().startsWith("社長")).findFirst().orElseThrow().getExtra();
        assertEquals(Map.of("source", "kaiwa", "sessionId", session.toString(), "errorType", "register",
                "ja", "社長がいらっしゃいます"), extra);

        // Thẻ đã sửa nội dung, hoặc thêm vào bộ khác, vẫn là thẻ cũ
        jdbc.update("UPDATE flashcards SET front = 'đã sửa', back = 'đã sửa' WHERE deck_id = ?", first.getId());
        assertEquals(new ImportResult(0, 2, 2, List.of()), add(second, error, phrase));
        // Buổi khác thì là thẻ mới
        assertEquals(1, add(second, kaiwa(UUID.randomUUID(), "register", "社長がいらっしゃいます")).added());
    }

    @Test
    void kaiwaCardsAreStudiedLikeOtherCards() {
        add(first, kaiwa(UUID.randomUUID(), "lạ", "はい"));
        CardResponse card = service.getStudyCards(userId, first.getId(), "due", null).get(0);
        assertEquals("custom", card.getKind());
        assertNull(card.getGrammarInfo());
        service.reviewCard(userId, card.getId(), "normal");
        assertTrue(service.getStudyCards(userId, first.getId(), "due", null).isEmpty());
        assertFalse(cards.findById(card.getId()).orElseThrow().getExtra().containsKey("errorType"), "loại lỗi lạ bị bỏ");
    }

    @Test
    void ordinaryRowsAreStillAddedAsTheyAre() {
        ImportRow row = new ImportRow("custom", "a", "b", "", null);
        assertEquals(new ImportResult(2, 0, 0, List.of()), add(first, row, row));
        assertNull(cards.findByDeckIdOrderByCreatedAtAsc(first.getId()).get(0).getExtra());
    }
}
