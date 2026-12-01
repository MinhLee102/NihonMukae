package com.nihonmukae.backend.flashcard.dto;

import java.util.List;

/** Nội dung có cấu trúc của thẻ Hán tự và thẻ ngữ pháp, lưu ở cột extra lúc tạo thẻ. */
public final class CardContent {

    private CardContent() {
    }

    /** Mặt trước: chữ Hán và các từ ví dụ (không kèm cách đọc). Mặt sau: Hán Việt, On, Kun, nghĩa, cách đọc từ ví dụ. */
    public record KanjiCard(String kanji, List<String> hanViet, List<String> onYomi, List<String> kunYomi,
                            String meaning, List<KanjiWord> words) {
    }

    public record KanjiWord(String word, String kana, String meaning) {
    }

    /** Mặt trước: mẫu và một câu ví dụ. Mặt sau: nghĩa, cách chia, nghĩa câu ví dụ. */
    public record GrammarCard(long grammarId, String pattern, String levels, String meaning, List<String> connection,
                              String exampleJa, String exampleVi) {
    }
}
