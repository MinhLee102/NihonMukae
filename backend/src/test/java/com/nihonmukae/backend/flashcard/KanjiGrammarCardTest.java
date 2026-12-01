package com.nihonmukae.backend.flashcard;

import com.nihonmukae.backend.dictionary.dto.DictDtos.Entry;
import com.nihonmukae.backend.dictionary.dto.DictDtos.KanjiDetail;
import com.nihonmukae.backend.dictionary.dto.DictDtos.Meaning;
import com.nihonmukae.backend.flashcard.FlashcardQuizService.GrammarItem;
import com.nihonmukae.backend.flashcard.FlashcardQuizService.KanjiItem;
import com.nihonmukae.backend.flashcard.dto.CardContent.GrammarCard;
import com.nihonmukae.backend.flashcard.dto.CardContent.KanjiCard;
import com.nihonmukae.backend.flashcard.dto.QuizDtos.QuizQuestion;
import com.nihonmukae.backend.shared.entity.Flashcard;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class KanjiGrammarCardTest {

    private static Entry word(long id, String kanji, String kana, String meaning) {
        return new Entry(id, kanji, kana, kanji, List.of(), List.of(), null, null, (short) 4, true, false,
                List.of(new Meaning("vi", null, meaning)), List.of(), List.of());
    }

    @Test
    void kanjiContentKeepsThreeWordsThatContainTheKanji() {
        KanjiDetail d = new KanjiDetail("食", List.of("THỰC"), "◆ ăn.", List.of("eat"), List.of("ショク"),
                List.of("た.べる"), 9, 2, 300, null, null, List.of(),
                List.of(word(1, "食", "しょく", "đồ ăn"), word(2, "食事", "しょくじ", "bữa ăn; việc ăn"),
                        word(3, "飲む", "のむ", "uống"), word(4, "食べる", "たべる", "ăn"),
                        word(5, "食堂", "しょくどう", "nhà ăn"), word(6, "和食", "わしょく", "món Nhật")));
        KanjiCard k = FlashcardService.kanjiContent(d);
        assertEquals("ăn", k.meaning());
        // the kanji alone and words without it are skipped; only the first three are kept
        assertEquals(List.of("食事", "食べる", "食堂"), k.words().stream().map(w -> w.word()).toList());
        assertEquals("bữa ăn", k.words().get(0).meaning());
    }

    @Test
    void kindFollowsTheCardLinks() {
        assertEquals("kanji", FlashcardService.kindOf(Flashcard.builder().kanji("食").build()));
        assertEquals("grammar", FlashcardService.kindOf(Flashcard.builder().grammarId(3L).build()));
        // grammar card whose pattern was deleted keeps its saved content
        assertEquals("grammar", FlashcardService.kindOf(Flashcard.builder().extra(Map.of("pattern", "〜ゆえに")).build()));
        assertEquals("word", FlashcardService.kindOf(Flashcard.builder().wordId(1L).build()));
        assertEquals("custom", FlashcardService.kindOf(Flashcard.builder().build()));
    }

    @Test
    void grammarClozeBlanksTheLongestPieceOfThePattern() {
        GrammarItem g = FlashcardQuizService.grammarItem(UUID.randomUUID(), new GrammarCard(1, "〜ゆえに", "N1",
                "Vì, do", List.of("N + ゆえに"), "貧しさゆえに、学校に行けなかった。", "Vì nghèo nên không thể đi học."));
        assertNotNull(g.cloze());
        assertEquals("ゆえに", g.cloze().answer());
        assertEquals("貧しさ（　　）、学校に行けなかった。", g.cloze().sentence());

        GrammarItem noExample = FlashcardQuizService.grammarItem(UUID.randomUUID(),
                new GrammarCard(2, "〜ば〜ほど", "N3", "Càng... càng", List.of(), null, null));
        assertEquals("ほど", noExample.key());
        assertNull(noExample.cloze());
    }

    @Test
    void kanjiQuestionsHaveFourDistinctOptions() {
        List<KanjiItem> deck = new ArrayList<>();
        String[][] rows = {{"食", "THỰC", "ăn"}, {"飲", "ẨM", "uống"}, {"水", "THỦY", "nước"}, {"火", "HỎA", "lửa"}};
        for (String[] r : rows) {
            deck.add(FlashcardQuizService.kanjiItem(UUID.randomUUID(),
                    new KanjiCard(r[0], List.of(r[1]), List.of(), List.of(), r[2], List.of())));
        }
        List<QuizQuestion> qs = FlashcardQuizService.kanjiQuestions(deck, List.of(), 10, new Random(1));
        assertEquals(4, qs.size());
        for (QuizQuestion q : qs) {
            assertEquals(4, q.options().stream().distinct().count());
            assertTrue(q.options().get(q.answer()).contains(" · "));
        }
    }

    @Test
    void grammarQuestionsUsePoolWhenTheDeckIsSmall() {
        GrammarItem g = FlashcardQuizService.grammarItem(UUID.randomUUID(), new GrammarCard(1, "〜ゆえに", "N1",
                "Vì, do", List.of(), "貧しさゆえに、学校に行けなかった。", "Vì nghèo nên không thể đi học."));
        List<String[]> pool = List.of(new String[]{"〜にもかかわらず", "Mặc dù"}, new String[]{"〜ばかりか", "Không những"},
                new String[]{"〜次第", "Ngay sau khi"}, new String[]{"〜ゆえに", "Vì, do"});
        List<QuizQuestion> qs = FlashcardQuizService.grammarQuestions(List.of(g), pool, 5, new Random(3));
        assertEquals(1, qs.size());
        QuizQuestion q = qs.get(0);
        assertEquals(4, q.options().stream().distinct().count());
        assertEquals("grammar", q.kind());
    }
}
