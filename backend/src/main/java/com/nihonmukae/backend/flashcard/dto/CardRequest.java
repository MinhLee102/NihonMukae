package com.nihonmukae.backend.flashcard.dto;

import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * front/back có thể bỏ trống nếu truyền wordId: khi đó service tự điền từ
 * từ điển (front = kanji + kana, back = nghĩa tiếng Việt đầu tiên).
 * kanji (một chữ Hán) hoặc grammarId tạo thẻ Hán tự, thẻ ngữ pháp: nội dung lấy từ từ điển, bỏ qua front/back.
 */
@Getter
@NoArgsConstructor
public class CardRequest {
    private String front;
    private String back;
    private String imageUrl;
    private Long wordId;
    private String kanji;
    private Long grammarId;
}
