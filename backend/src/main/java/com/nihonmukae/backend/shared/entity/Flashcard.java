package com.nihonmukae.backend.shared.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import java.time.ZonedDateTime;
import java.util.Map;
import java.util.UUID;

@Entity
@Table(name = "flashcards")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Flashcard {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "deck_id", nullable = false)
    private FlashcardDeck deck;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String front;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String back;

    @Column(name = "image_url", columnDefinition = "TEXT")
    private String imageUrl;

    // id mục trong dict_entries (ent_seq của JMdict), liên kết tuỳ chọn tới từ điển
    @Column(name = "word_id")
    private Long wordId;

    // Thẻ Hán tự: chữ Hán được hỏi
    @Column(length = 8)
    private String kanji;

    // Thẻ ngữ pháp: mẫu trong grammar_points
    @Column(name = "grammar_id")
    private Long grammarId;

    // Bản chụp nội dung thẻ Hán tự hoặc ngữ pháp lúc tạo (xem V33)
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(columnDefinition = "jsonb")
    private Map<String, Object> extra;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private ZonedDateTime createdAt;
}
