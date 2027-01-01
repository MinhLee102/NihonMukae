package com.nihonmukae.backend.flashcard;

import com.nihonmukae.backend.shared.entity.Flashcard;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CardRepository extends JpaRepository<Flashcard, UUID> {

    // Lấy toàn bộ danh sách các thẻ flashcard nằm trong một bộ deck nhất định
    List<Flashcard> findByDeckId(UUID deckId);

    List<Flashcard> findByDeckIdOrderByCreatedAtAsc(UUID deckId);

    // Tìm kèm chủ sở hữu deck để user không sửa/xóa được card của người khác
    Optional<Flashcard> findByIdAndDeckUserId(UUID id, UUID userId);

    long countByDeckUserId(UUID userId);

    long countByDeckId(UUID deckId);

    // [deckId, số card] cho mọi deck của user — dùng cho trang danh sách deck
    @Query("SELECT c.deck.id, COUNT(c) FROM Flashcard c WHERE c.deck.user.id = :userId GROUP BY c.deck.id")
    List<Object[]> countCardsByDeck(@Param("userId") UUID userId);

    // [card, review hoặc null] của mọi thẻ chưa học hoặc đã đến hạn, ở mọi deck của user
    @Query("SELECT c, r FROM Flashcard c LEFT JOIN FlashcardReview r ON r.card = c AND r.user.id = :userId " +
            "WHERE c.deck.user.id = :userId AND (r.id IS NULL OR r.nextReviewAt <= :now)")
    List<Object[]> findDueWithReview(@Param("userId") UUID userId, @Param("now") ZonedDateTime now);

    // Khoá chống trùng của thẻ tạo từ Kaiwa, cùng dạng với FlashcardService.kaiwaKey
    @Query(value = "SELECT (c.extra->>'sessionId') || '|' || coalesce(c.extra->>'errorType', '') || '|' || (c.extra->>'ja') " +
            "FROM flashcards c JOIN flashcard_decks d ON d.id = c.deck_id " +
            "WHERE d.user_id = :userId AND c.extra->>'source' = 'kaiwa' AND c.extra->>'sessionId' IN (:sessionIds)",
            nativeQuery = true)
    List<String> findKaiwaKeys(@Param("userId") UUID userId, @Param("sessionIds") List<String> sessionIds);
}
