package com.nihonmukae.backend.flashcard;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nihonmukae.backend.dictionary.DictionaryRepository;
import com.nihonmukae.backend.flashcard.dto.CardContent.GrammarCard;
import com.nihonmukae.backend.flashcard.dto.CardContent.KanjiCard;
import com.nihonmukae.backend.grammar.GrammarMatcher;
import com.nihonmukae.backend.dictionary.dto.DictDtos.Entry;
import com.nihonmukae.backend.dictionary.dto.DictDtos.Example;
import com.nihonmukae.backend.dictionary.dto.DictDtos.Meaning;
import com.nihonmukae.backend.flashcard.dto.QuizDtos.Attempt;
import com.nihonmukae.backend.flashcard.dto.QuizDtos.AttemptRequest;
import com.nihonmukae.backend.flashcard.dto.QuizDtos.QuizQuestion;
import com.nihonmukae.backend.shared.entity.Flashcard;
import com.nihonmukae.backend.shared.entity.FlashcardDeck;
import com.nihonmukae.backend.shared.exception.NotFoundException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Predicate;

/**
 * Quiz 4 đáp án từ một bộ thẻ: chọn nghĩa, chọn cách đọc, điền từ vào câu ví dụ; thẻ Hán tự chọn Hán Việt và nghĩa;
 * thẻ ngữ pháp chọn nghĩa của mẫu hoặc chọn mẫu điền vào câu ví dụ. Không đụng tới lịch ôn SM-2.
 * Câu hỏi sinh mới mỗi lần, máy khách tự chấm (đây là tự học) rồi gửi điểm lên để lưu lịch sử.
 */
@Service
public class FlashcardQuizService {

    public static final List<String> KINDS = List.of("meaning", "reading", "cloze", "kanji", "grammar");
    private static final Set<String> WORD_KINDS = Set.of("meaning", "reading", "cloze");
    static final int MAX_COUNT = 100;
    private static final int KEEP_ATTEMPTS = 200;
    private static final int POOL_SIZE = 300;
    private static final String BLANK = "（　　）";

    private final DeckRepository deckRepository;
    private final CardRepository cardRepository;
    private final DictionaryRepository dictionary;
    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper mapper;

    public FlashcardQuizService(DeckRepository deckRepository, CardRepository cardRepository,
                                DictionaryRepository dictionary, NamedParameterJdbcTemplate jdbc, ObjectMapper mapper) {
        this.mapper = mapper;
        this.deckRepository = deckRepository;
        this.cardRepository = cardRepository;
        this.dictionary = dictionary;
        this.jdbc = jdbc;
    }

    /** Dữ liệu một thẻ dùng để hỏi. reading và cloze null khi thẻ không hỏi được dạng đó. */
    record Item(UUID cardId, String word, String meaning, String reading, List<String> otherReadings, String pos,
                Cloze cloze) {
    }

    record Cloze(String sentence, String answer, String translation) {
    }

    // ─── Sinh câu hỏi ──────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<QuizQuestion> generate(UUID userId, UUID deckId, List<String> kinds, Integer count) {
        ownedDeck(userId, deckId);
        Set<String> wanted = new LinkedHashSet<>();
        for (String k : kinds == null ? List.<String>of() : kinds) {
            if (KINDS.contains(k)) {
                wanted.add(k);
            }
        }
        if (wanted.isEmpty()) {
            throw new IllegalArgumentException("Hãy chọn ít nhất một dạng câu hỏi");
        }
        int limit = count == null || count <= 0 ? MAX_COUNT : Math.min(count, MAX_COUNT);

        List<Flashcard> all = cardRepository.findByDeckIdOrderByCreatedAtAsc(deckId);
        List<KanjiItem> kanjiItems = new ArrayList<>();
        List<GrammarItem> grammarItems = new ArrayList<>();
        List<Flashcard> cards = new ArrayList<>();
        for (Flashcard c : all) {
            String kind = FlashcardService.kindOf(c);
            if (kind.equals("kanji") && c.getExtra() != null) {
                KanjiItem k = kanjiItem(c.getId(), mapper.convertValue(c.getExtra(), KanjiCard.class));
                if (k != null) {
                    kanjiItems.add(k);
                }
            } else if (kind.equals("grammar") && c.getExtra() != null) {
                grammarItems.add(grammarItem(c.getId(), mapper.convertValue(c.getExtra(), GrammarCard.class)));
            } else if (!kind.equals("kanji") && !kind.equals("grammar")) {
                cards.add(c);
            }
        }
        Random random = ThreadLocalRandom.current();
        List<QuizQuestion> extra = new ArrayList<>();
        if (wanted.contains("kanji") && !kanjiItems.isEmpty()) {
            extra.addAll(kanjiQuestions(kanjiItems, kanjiPool(), limit, random));
        }
        if (wanted.contains("grammar") && !grammarItems.isEmpty()) {
            extra.addAll(grammarQuestions(grammarItems, grammarPool(), limit, random));
        }
        Set<String> wordKinds = new LinkedHashSet<>(wanted);
        wordKinds.retainAll(WORD_KINDS);
        if (wordKinds.isEmpty() || cards.isEmpty()) {
            return mix(List.of(), extra, limit, random);
        }

        Map<Long, Entry> entries = byId(dictionary.load(
                cards.stream().map(Flashcard::getWordId).filter(Objects::nonNull).distinct().toList()));
        List<Item> items = new ArrayList<>();
        for (Flashcard c : cards) {
            Item item = toItem(c, c.getWordId() == null ? null : entries.get(c.getWordId()));
            if (item != null) {
                items.add(item);
            }
        }

        // Đáp án nhiễu: thẻ khác trong bộ, từ cùng cấp JLPT, và từ có chung chữ Hán (cho câu hỏi cách đọc)
        Set<Short> levels = new HashSet<>();
        Set<String> kanji = new HashSet<>();
        for (Entry e : entries.values()) {
            if (e.jlptLevel() != null) {
                levels.add(e.jlptLevel());
            }
            if (e.kanji() != null) {
                e.kanji().codePoints().filter(FlashcardQuizService::isKanji)
                        .forEach(cp -> kanji.add(new String(Character.toChars(cp))));
            }
        }
        List<Entry> levelPool = dictionary.load(dictionary.randomQuizIds(levels, POOL_SIZE));
        List<Entry> kanjiPool = wanted.contains("reading")
                ? dictionary.load(dictionary.idsSharingKanji(kanji, POOL_SIZE)) : List.of();

        return mix(build(items, wordKinds, limit, levelPool, kanjiPool, random), extra, limit, random);
    }

    /** Trộn câu hỏi từ vựng với câu hỏi Hán tự, ngữ pháp rồi cắt còn limit câu. */
    static List<QuizQuestion> mix(List<QuizQuestion> words, List<QuizQuestion> extra, int limit, Random random) {
        List<QuizQuestion> out = new ArrayList<>(words);
        out.addAll(extra);
        Collections.shuffle(out, random);
        return out.size() > limit ? new ArrayList<>(out.subList(0, limit)) : out;
    }

    // ─── Thẻ Hán tự, ngữ pháp ───────────────────────────────────────────

    /** answer: "THỰC · ăn" (Hán Việt đầu tiên và ý đầu của nghĩa). */
    record KanjiItem(UUID cardId, String kanji, String answer, String readings) {
    }

    /** cloze null khi câu ví dụ không chứa nguyên văn phần chính của mẫu. */
    record GrammarItem(UUID cardId, String pattern, String meaning, String key, Cloze cloze) {
    }

    static KanjiItem kanjiItem(UUID cardId, KanjiCard k) {
        if (k == null || k.kanji() == null) {
            return null;
        }
        String answer = kanjiAnswer(k.hanViet(), k.meaning());
        if (answer == null) {
            return null;
        }
        List<String> readings = new ArrayList<>();
        if (k.onYomi() != null && !k.onYomi().isEmpty()) {
            readings.add("On: " + String.join("、", k.onYomi()));
        }
        if (k.kunYomi() != null && !k.kunYomi().isEmpty()) {
            readings.add("Kun: " + String.join("、", k.kunYomi()));
        }
        return new KanjiItem(cardId, k.kanji(), answer, String.join(" / ", readings));
    }

    static String kanjiAnswer(List<String> hanViet, String meaning) {
        String hv = hanViet == null || hanViet.isEmpty() ? null : hanViet.get(0).toUpperCase(Locale.ROOT);
        String m = meaning == null ? "" : clean(meaning).split("[,;，、]")[0].trim();
        if (hv == null && m.isEmpty()) {
            return null;
        }
        return hv == null ? m : m.isEmpty() ? hv : hv + " · " + m;
    }

    static GrammarItem grammarItem(UUID cardId, GrammarCard g) {
        String key = grammarKey(g.pattern());
        Cloze cloze = null;
        if (key != null && g.exampleJa() != null && g.exampleVi() != null) {
            int at = g.exampleJa().indexOf(key);
            if (at >= 0) {
                cloze = new Cloze(g.exampleJa().substring(0, at) + BLANK + g.exampleJa().substring(at + key.length()),
                        key, g.exampleVi());
            }
        }
        return new GrammarItem(cardId, g.pattern(), clean(g.meaning()), key, cloze);
    }

    /** Phần dài nhất của mẫu (〜ば〜ほど thì ほど), dùng để đục lỗ câu ví dụ và làm đáp án. */
    static String grammarKey(String pattern) {
        if (pattern == null) {
            return null;
        }
        return GrammarMatcher.pieces(pattern.split("[/／]")[0]).stream()
                .max(java.util.Comparator.comparingInt(String::length)).filter(k -> k.length() >= 2).orElse(null);
    }

    static List<QuizQuestion> kanjiQuestions(List<KanjiItem> items, List<String[]> pool, int limit, Random random) {
        List<QuizQuestion> out = new ArrayList<>();
        List<String> deck = items.stream().map(KanjiItem::answer).toList();
        List<KanjiItem> order = new ArrayList<>(items);
        Collections.shuffle(order, random);
        for (KanjiItem k : order) {
            if (out.size() >= limit) {
                break;
            }
            Set<String> poolOthers = new HashSet<>();
            for (String[] row : pool) {
                if (!row[0].equals(k.kanji())) {
                    poolOthers.add(row[1]);
                }
            }
            List<String> wrong = pick(List.of(deck, new ArrayList<>(poolOthers)), 3,
                    a -> !a.equals(k.answer()) && !hanVietOf(a).equals(hanVietOf(k.answer())), random);
            if (wrong.size() == 3) {
                out.add(options(k.cardId(), "kanji", k.kanji(), k.answer(), wrong, k.kanji(), k.readings(),
                        k.answer(), null, random));
            }
        }
        return out;
    }

    private static String hanVietOf(String answer) {
        return answer.split(" · ")[0];
    }

    /** pool: {pattern, meaning} của các mẫu ngữ pháp khác. Câu đục lỗ khi có, không thì hỏi nghĩa (xen kẽ ngẫu nhiên). */
    static List<QuizQuestion> grammarQuestions(List<GrammarItem> items, List<String[]> pool, int limit, Random random) {
        List<QuizQuestion> out = new ArrayList<>();
        List<GrammarItem> order = new ArrayList<>(items);
        Collections.shuffle(order, random);
        for (GrammarItem g : order) {
            if (out.size() >= limit) {
                break;
            }
            boolean asCloze = g.cloze() != null && random.nextBoolean();
            QuizQuestion q = asCloze ? grammarCloze(g, items, pool, random) : null;
            if (q == null) {
                q = grammarMeaning(g, items, pool, random);
            }
            if (q == null && !asCloze && g.cloze() != null) {
                q = grammarCloze(g, items, pool, random);
            }
            if (q != null) {
                out.add(q);
            }
        }
        return out;
    }

    private static QuizQuestion grammarMeaning(GrammarItem g, List<GrammarItem> deck, List<String[]> pool, Random random) {
        List<String> fromDeck = new ArrayList<>();
        for (GrammarItem d : deck) {
            if (!d.cardId().equals(g.cardId())) {
                fromDeck.add(d.meaning());
            }
        }
        List<String> fromPool = new ArrayList<>();
        for (String[] row : pool) {
            if (!grammarSame(row[0], g.pattern())) {
                fromPool.add(clean(row[1]));
            }
        }
        List<String> wrong = pick(List.of(fromDeck, fromPool), 3, m -> !overlaps(m, g.meaning()), random);
        return wrong.size() < 3 ? null
                : options(g.cardId(), "grammar", g.pattern(), g.meaning(), wrong, g.pattern(), null, g.meaning(), null, random);
    }

    private static QuizQuestion grammarCloze(GrammarItem g, List<GrammarItem> deck, List<String[]> pool, Random random) {
        Cloze c = g.cloze();
        List<String> fromDeck = new ArrayList<>();
        for (GrammarItem d : deck) {
            if (!d.cardId().equals(g.cardId()) && d.key() != null && !overlaps(d.meaning(), g.meaning())) {
                fromDeck.add(d.key());
            }
        }
        List<String> fromPool = new ArrayList<>();
        for (String[] row : pool) {
            String key = grammarKey(row[0]);
            if (key != null && !grammarSame(row[0], g.pattern()) && !overlaps(clean(row[1]), g.meaning())) {
                fromPool.add(key);
            }
        }
        List<String> wrong = pick(List.of(fromDeck, fromPool), 3,
                k -> !k.equals(c.answer()) && !c.sentence().contains(k), random);
        return wrong.size() < 3 ? null
                : options(g.cardId(), "grammar", c.sentence(), c.answer(), wrong, g.pattern(), null, g.meaning(),
                c.translation(), random);
    }

    private static boolean grammarSame(String a, String b) {
        return a.replaceAll("[〜～~\\s]", "").equals(b.replaceAll("[〜～~\\s]", ""));
    }

    private static QuizQuestion options(UUID cardId, String kind, String prompt, String right, List<String> wrong,
                                        String word, String reading, String meaning, String translation, Random random) {
        List<String> opts = new ArrayList<>(wrong);
        opts.add(right);
        Collections.shuffle(opts, random);
        return new QuizQuestion(cardId, kind, prompt, opts, opts.indexOf(right), word, reading, meaning, translation);
    }

    /** Chữ Hán thường dùng ngẫu nhiên làm đáp án nhiễu: {kanji, "HÁN VIỆT · nghĩa"}. */
    private List<String[]> kanjiPool() {
        List<String[]> out = new ArrayList<>();
        jdbc.query("""
                SELECT kanji, han_viet, meaning FROM dict_kanji
                WHERE frequency IS NOT NULL AND cardinality(han_viet) > 0 AND meaning IS NOT NULL
                ORDER BY random() LIMIT :limit
                """, new MapSqlParameterSource("limit", POOL_SIZE), rs -> {
            java.sql.Array arr = rs.getArray("han_viet");
            List<String> hv = arr == null ? List.of() : Arrays.stream((Object[]) arr.getArray()).map(String::valueOf).toList();
            String answer = kanjiAnswer(hv, rs.getString("meaning"));
            if (answer != null) {
                out.add(new String[]{rs.getString("kanji"), answer});
            }
        });
        return out;
    }

    /** Mẫu ngữ pháp ngẫu nhiên (đã có nội dung) làm đáp án nhiễu: {pattern, meaning}. */
    private List<String[]> grammarPool() {
        List<String[]> out = new ArrayList<>();
        jdbc.query("""
                SELECT pattern, meaning FROM grammar_points WHERE meaning IS NOT NULL AND NOT invalid
                ORDER BY random() LIMIT :limit
                """, new MapSqlParameterSource("limit", POOL_SIZE), rs -> {
            out.add(new String[]{rs.getString("pattern"), rs.getString("meaning")});
        });
        return out;
    }

    /** Phần không chạm database, để test được. */
    static List<QuizQuestion> build(List<Item> items, Set<String> wanted, int limit, List<Entry> levelPool,
                                    List<Entry> kanjiPool, Random random) {
        List<Item> order = new ArrayList<>(items);
        Collections.shuffle(order, random);
        Map<String, Integer> used = new HashMap<>();
        List<QuizQuestion> out = new ArrayList<>();
        for (Item item : order) {
            if (out.size() >= limit) {
                break;
            }
            // Dạng thẻ này hỏi được, ưu tiên dạng đang ít câu nhất để các dạng chia đều
            List<String> possible = new ArrayList<>();
            for (String k : wanted) {
                if (k.equals("meaning") || (k.equals("reading") && item.reading() != null)
                        || (k.equals("cloze") && item.cloze() != null)) {
                    possible.add(k);
                }
            }
            Collections.shuffle(possible, random);
            possible.sort((a, b) -> used.getOrDefault(a, 0) - used.getOrDefault(b, 0));
            for (String kind : possible) {
                QuizQuestion q = switch (kind) {
                    case "meaning" -> meaningQuestion(item, items, levelPool, random);
                    case "reading" -> readingQuestion(item, items, levelPool, kanjiPool, random);
                    default -> clozeQuestion(item, items, levelPool, random);
                };
                if (q != null) {
                    out.add(q);
                    used.merge(kind, 1, Integer::sum);
                    break;
                }
            }
        }
        return out;
    }

    private static QuizQuestion meaningQuestion(Item item, List<Item> deck, List<Entry> pool, Random random) {
        List<String> samePos = new ArrayList<>();
        List<String> others = new ArrayList<>();
        for (Item d : deck) {
            if (!d.cardId().equals(item.cardId())) {
                others.add(d.meaning());
            }
        }
        for (Entry e : pool) {
            String m = firstMeaning(e);
            if (m != null && !e.headword().equals(item.word())) {
                (Objects.equals(e.pos(), item.pos()) ? samePos : others).add(m);
            }
        }
        List<String> wrong = pick(List.of(samePos, others), 3, m -> !overlaps(m, item.meaning()), random);
        return wrong.size() < 3 ? null : question(item, "meaning", item.word(), item.meaning(), wrong, null, random);
    }

    private static QuizQuestion readingQuestion(Item item, List<Item> deck, List<Entry> pool, List<Entry> kanjiPool,
                                                Random random) {
        Set<String> wordKanji = new HashSet<>();
        item.word().codePoints().filter(FlashcardQuizService::isKanji)
                .forEach(cp -> wordKanji.add(new String(Character.toChars(cp))));
        List<String> sharing = new ArrayList<>();
        List<String> similar = new ArrayList<>();
        for (Entry e : kanjiPool) {
            if (e.kanji() != null && !e.kanji().equals(item.word()) && wordKanji.stream().anyMatch(e.kanji()::contains)) {
                sharing.add(e.kana());
            }
        }
        for (Item d : deck) {
            if (d.reading() != null && !d.cardId().equals(item.cardId())) {
                similar.add(d.reading());
            }
        }
        for (Entry e : pool) {
            if (e.kanji() != null && Math.abs(e.kana().length() - item.reading().length()) <= 1) {
                similar.add(e.kana());
            }
        }
        Set<String> correct = new HashSet<>(item.otherReadings());
        correct.add(item.reading());
        List<String> wrong = pick(List.of(sharing, similar), 3, r -> !correct.contains(r), random);
        return wrong.size() < 3 ? null : question(item, "reading", item.word(), item.reading(), wrong, null, random);
    }

    private static QuizQuestion clozeQuestion(Item item, List<Item> deck, List<Entry> pool, Random random) {
        Cloze c = item.cloze();
        boolean kanjiAnswer = c.answer().codePoints().anyMatch(FlashcardQuizService::isKanji);
        List<String> samePos = new ArrayList<>();
        List<String> others = new ArrayList<>();
        for (Item d : deck) {
            if (!d.cardId().equals(item.cardId()) && !overlaps(d.meaning(), item.meaning())) {
                (Objects.equals(d.pos(), item.pos()) ? samePos : others).add(d.word());
            }
        }
        for (Entry e : pool) {
            String m = firstMeaning(e);
            if (m != null && !overlaps(m, item.meaning())) {
                (Objects.equals(e.pos(), item.pos()) ? samePos : others).add(e.headword());
            }
        }
        // Cùng kiểu chữ với đáp án đúng (có Hán tự hay toàn kana), để đáp án đúng không lộ vì trông khác các đáp án kia
        Predicate<String> fits = w -> !w.equals(c.answer()) && !c.sentence().contains(w)
                && w.codePoints().anyMatch(FlashcardQuizService::isKanji) == kanjiAnswer;
        List<String> wrong = pick(List.of(samePos, others), 3, fits, random);
        return wrong.size() < 3 ? null
                : question(item, "cloze", c.sentence(), c.answer(), wrong, c.translation(), random);
    }

    private static QuizQuestion question(Item item, String kind, String prompt, String right, List<String> wrong,
                                         String translation, Random random) {
        List<String> options = new ArrayList<>(wrong);
        options.add(right);
        Collections.shuffle(options, random);
        return new QuizQuestion(item.cardId(), kind, prompt, options, options.indexOf(right), item.word(),
                item.reading(), item.meaning(), translation);
    }

    /** Lấy n phần tử khác nhau thỏa điều kiện, ưu tiên danh sách đứng trước, trong mỗi danh sách thì ngẫu nhiên. */
    static List<String> pick(List<List<String>> tiers, int n, Predicate<String> ok, Random random) {
        List<String> chosen = new ArrayList<>();
        for (List<String> tier : tiers) {
            List<String> shuffled = new ArrayList<>(tier);
            Collections.shuffle(shuffled, random);
            for (String s : shuffled) {
                if (chosen.size() >= n) {
                    return chosen;
                }
                if (s != null && !s.isBlank() && ok.test(s)
                        && chosen.stream().noneMatch(x -> x.equals(s) || overlaps(x, s))) {
                    chosen.add(s);
                }
            }
        }
        return chosen;
    }

    // ─── Dữ liệu thẻ ───────────────────────────────────────────────────

    static Item toItem(Flashcard card, Entry entry) {
        if (entry != null) {
            String meaning = firstMeaning(entry);
            if (meaning == null) {
                meaning = clean(card.getBack().split("\n")[0]);
            }
            if (meaning.isBlank()) {
                return null;
            }
            boolean hasKanji = entry.kanji() != null && !entry.kanji().equals(entry.kana());
            String word = entry.headword();
            return new Item(card.getId(), word, meaning, hasKanji ? entry.kana() : null,
                    entry.otherReadings() == null ? List.of() : entry.otherReadings(), entry.pos(),
                    cloze(entry));
        }
        // Thẻ tự viết: chỉ hỏi được nghĩa
        String word = card.getFront().split("\n")[0].trim();
        String meaning = clean(card.getBack().split("\n")[0]);
        if (word.isEmpty() || meaning.isEmpty()) {
            return null;
        }
        return new Item(card.getId(), word, meaning, null, List.of(), null, null);
    }

    /** Câu ví dụ có bản dịch chứa nguyên văn từ (dạng từ điển); từ đã chia (食べた) thì bỏ qua. */
    static Cloze cloze(Entry entry) {
        List<String> forms = new ArrayList<>();
        if (entry.kanji() != null) {
            forms.add(entry.kanji());
        }
        // Từ thuần kana ngắn (1 ký tự) dễ khớp nhầm vào giữa từ khác
        if (entry.kana() != null && entry.kana().length() >= 2) {
            forms.add(entry.kana());
        }
        for (Example x : entry.examples()) {
            if (x.sentence() == null || x.translation() == null || x.translation().isBlank()) {
                continue;
            }
            for (String f : forms) {
                int at = x.sentence().indexOf(f);
                if (at >= 0) {
                    String sentence = x.sentence().substring(0, at) + BLANK + x.sentence().substring(at + f.length());
                    return new Cloze(sentence.trim(), f, x.translation().trim());
                }
            }
        }
        return null;
    }

    static String firstMeaning(Entry e) {
        for (Meaning m : e.meanings()) {
            if ("vi".equals(m.lang()) && m.meaning() != null && !m.meaning().isBlank()) {
                return clean(m.meaning());
            }
        }
        return null;
    }

    static String clean(String s) {
        return s == null ? "" : s.replaceFirst("^◆\\s*", "").replaceFirst("[.。]\\s*$", "").trim();
    }

    /** Hai nghĩa trùng nhau ở ít nhất một ý (tách theo dấu phẩy, chấm phẩy), để không có hai đáp án cùng đúng. */
    static boolean overlaps(String a, String b) {
        Set<String> pa = parts(a);
        for (String p : parts(b)) {
            if (pa.contains(p)) {
                return true;
            }
        }
        return false;
    }

    private static Set<String> parts(String s) {
        Set<String> out = new HashSet<>();
        for (String p : s.toLowerCase(Locale.ROOT).replaceAll("\\([^)]*\\)", "").split("[,;，、/]")) {
            String t = p.trim();
            if (!t.isEmpty()) {
                out.add(t);
            }
        }
        return out;
    }

    private static boolean isKanji(int cp) {
        return Character.UnicodeScript.of(cp) == Character.UnicodeScript.HAN;
    }

    private static Map<Long, Entry> byId(List<Entry> entries) {
        Map<Long, Entry> map = new HashMap<>();
        entries.forEach(e -> map.put(e.id(), e));
        return map;
    }

    private FlashcardDeck ownedDeck(UUID userId, UUID deckId) {
        return deckRepository.findByIdAndUserId(deckId, userId)
                .orElseThrow(() -> new NotFoundException("Không tìm thấy bộ thẻ"));
    }

    // ─── Lịch sử ───────────────────────────────────────────────────────

    @Transactional
    public Attempt saveAttempt(UUID userId, AttemptRequest req) {
        if (req.deckId() == null || req.total() == null || req.correct() == null) {
            throw new IllegalArgumentException("Thiếu thông tin lượt quiz");
        }
        int total = req.total();
        int correct = req.correct();
        if (total < 1 || total > MAX_COUNT || correct < 0 || correct > total) {
            throw new IllegalArgumentException("Điểm không hợp lệ");
        }
        List<String> kinds = req.kinds() == null ? List.of() : req.kinds().stream().filter(KINDS::contains).distinct().toList();
        if (kinds.isEmpty()) {
            throw new IllegalArgumentException("Thiếu dạng câu hỏi");
        }
        FlashcardDeck deck = ownedDeck(userId, req.deckId());
        UUID id = UUID.randomUUID();
        MapSqlParameterSource p = new MapSqlParameterSource("id", id).addValue("user", userId)
                .addValue("deck", deck.getId()).addValue("name", deck.getName())
                .addValue("kinds", String.join(",", kinds)).addValue("total", total).addValue("correct", correct)
                .addValue("keep", KEEP_ATTEMPTS);
        jdbc.update("""
                INSERT INTO flashcard_quiz_attempts (id, user_id, deck_id, deck_name, kinds, total, correct)
                VALUES (:id, :user, :deck, :name, :kinds, :total, :correct)
                """, p);
        // Chỉ giữ các lượt gần nhất để lịch sử không phình mãi
        jdbc.update("""
                DELETE FROM flashcard_quiz_attempts WHERE user_id = :user AND id NOT IN (
                    SELECT id FROM flashcard_quiz_attempts WHERE user_id = :user ORDER BY created_at DESC LIMIT :keep)
                """, p);
        return attempts(userId, deck.getId(), 1).get(0);
    }

    @Transactional(readOnly = true)
    public List<Attempt> attempts(UUID userId, UUID deckId, int limit) {
        MapSqlParameterSource p = new MapSqlParameterSource("user", userId).addValue("limit", Math.min(Math.max(limit, 1), 50));
        String deckFilter = "";
        if (deckId != null) {
            p.addValue("deck", deckId);
            deckFilter = " AND deck_id = :deck";
        }
        return jdbc.query("SELECT id, deck_id, deck_name, kinds, total, correct, created_at FROM flashcard_quiz_attempts"
                        + " WHERE user_id = :user" + deckFilter + " ORDER BY created_at DESC LIMIT :limit", p,
                (rs, i) -> new Attempt(rs.getObject("id", UUID.class), rs.getObject("deck_id", UUID.class),
                        rs.getString("deck_name"), Arrays.asList(rs.getString("kinds").split(",")),
                        rs.getInt("total"), rs.getInt("correct"),
                        rs.getObject("created_at", OffsetDateTime.class).atZoneSameInstant(ZoneOffset.UTC)));
    }
}
