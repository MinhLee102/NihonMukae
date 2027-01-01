package com.nihonmukae.backend.flashcard;

import com.nihonmukae.backend.auth.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nihonmukae.backend.dictionary.DictionaryService;
import com.nihonmukae.backend.dictionary.KanjiService;
import com.nihonmukae.backend.dictionary.dto.DictDtos.KanjiDetail;
import com.nihonmukae.backend.flashcard.dto.CardContent.GrammarCard;
import com.nihonmukae.backend.flashcard.dto.CardContent.KanjiCard;
import com.nihonmukae.backend.flashcard.dto.CardContent.KanjiWord;
import com.nihonmukae.backend.grammar.GrammarService;
import com.nihonmukae.backend.dictionary.dto.DictDtos.Entry;
import com.nihonmukae.backend.dictionary.dto.DictDtos.Example;
import com.nihonmukae.backend.dictionary.dto.DictDtos.Meaning;
import com.nihonmukae.backend.flashcard.dto.CardRequest;
import com.nihonmukae.backend.flashcard.dto.CardResponse;
import com.nihonmukae.backend.flashcard.dto.DeckRequest;
import com.nihonmukae.backend.flashcard.dto.DeckResponse;
import com.nihonmukae.backend.flashcard.dto.FlashcardStatsResponse;
import com.nihonmukae.backend.flashcard.dto.ReviewResultResponse;
import com.nihonmukae.backend.shared.entity.FlashcardReview;
import com.nihonmukae.backend.shared.entity.Flashcard;
import com.nihonmukae.backend.shared.entity.FlashcardDeck;
import com.nihonmukae.backend.shared.exception.NotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.ZonedDateTime;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Objects;
import java.util.Comparator;
import java.util.Collections;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

@Service
public class FlashcardService {

    private final DeckRepository deckRepository;
    private final CardRepository cardRepository;
    private final CardReviewRepository reviewRepository;
    private final ReviewLogRepository reviewLog;
    private final UserRepository userRepository;
    private final DictionaryService dictionaryService;
    private final SrsService srsService;
    private final KanjiService kanjiService;
    private final GrammarService grammarService;
    private final ObjectMapper mapper;

    /** Số từ ví dụ ở thẻ Hán tự. */
    static final int KANJI_WORDS = 3;

    public FlashcardService(DeckRepository deckRepository,
                            CardRepository cardRepository,
                            CardReviewRepository reviewRepository,
                            ReviewLogRepository reviewLog,
                            UserRepository userRepository,
                            DictionaryService dictionaryService,
                            SrsService srsService,
                            KanjiService kanjiService,
                            GrammarService grammarService,
                            ObjectMapper mapper) {
        this.kanjiService = kanjiService;
        this.grammarService = grammarService;
        this.mapper = mapper;
        this.dictionaryService = dictionaryService;
        this.srsService = srsService;
        this.deckRepository = deckRepository;
        this.cardRepository = cardRepository;
        this.reviewRepository = reviewRepository;
        this.reviewLog = reviewLog;
        this.userRepository = userRepository;
    }

    // ─── Deck ───────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<DeckResponse> listDecks(UUID userId) {
        ZonedDateTime now = ZonedDateTime.now();
        Map<UUID, Long> cardCounts = toCountMap(cardRepository.countCardsByDeck(userId));
        Map<UUID, Long> learnedCounts = toCountMap(reviewRepository.countLearnedByDeck(userId));
        Map<UUID, Long> scheduledCounts = toCountMap(reviewRepository.countNotDueByDeck(userId, now));

        return deckRepository.findByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(d -> {
                    long total = cardCounts.getOrDefault(d.getId(), 0L);
                    long due = total - scheduledCounts.getOrDefault(d.getId(), 0L);
                    return toDeckResponse(d, total, learnedCounts.getOrDefault(d.getId(), 0L), due);
                })
                .toList();
    }

    @Transactional
    public DeckResponse createDeck(UUID userId, DeckRequest req) {
        FlashcardDeck deck = FlashcardDeck.builder()
                .user(userRepository.getReferenceById(userId))
                .name(req.getName().trim())
                .description(req.getDescription())
                .color(req.getColor())
                .icon(req.getIcon())
                .build();
        deck = deckRepository.saveAndFlush(deck);
        return toDeckResponse(deck, 0, 0, 0);
    }

    @Transactional
    public DeckResponse updateDeck(UUID userId, UUID deckId, DeckRequest req) {
        FlashcardDeck deck = getOwnedDeck(userId, deckId);
        deck.setName(req.getName().trim());
        deck.setDescription(req.getDescription());
        deck.setColor(req.getColor());
        deck.setIcon(req.getIcon());
        long total = cardRepository.countByDeckId(deckId);
        long learned = reviewRepository.countLearnedInDeck(userId, deckId);
        long scheduled = reviewRepository.countNotDueInDeck(userId, deckId, ZonedDateTime.now());
        return toDeckResponse(deck, total, learned, total - scheduled);
    }

    @Transactional
    public void deleteDeck(UUID userId, UUID deckId) {
        deckRepository.delete(getOwnedDeck(userId, deckId));
    }

    // ─── Card ───────────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public List<CardResponse> listCards(UUID userId, UUID deckId) {
        getOwnedDeck(userId, deckId);
        Map<UUID, ZonedDateTime> nextReviews = new HashMap<>();
        for (FlashcardReview r : reviewRepository.findByUserIdAndCardDeckId(userId, deckId)) {
            nextReviews.put(r.getCard().getId(), r.getNextReviewAt());
        }
        return cardRepository.findByDeckIdOrderByCreatedAtAsc(deckId).stream()
                .map(c -> {
                    CardResponse res = toCardResponse(c);
                    res.setNextReviewAt(nextReviews.get(c.getId()));
                    return res;
                })
                .toList();
    }

    @Transactional
    public CardResponse createCard(UUID userId, UUID deckId, CardRequest req) {
        FlashcardDeck deck = getOwnedDeck(userId, deckId);
        if (!isBlank(req.getKanji())) {
            return toCardResponse(cardRepository.saveAndFlush(kanjiCard(deck, req.getKanji().trim())));
        }
        if (req.getGrammarId() != null) {
            return toCardResponse(cardRepository.saveAndFlush(grammarCard(deck, req.getGrammarId())));
        }
        Entry word = req.getWordId() == null ? null : dictionaryService.getEntry(req.getWordId());

        String front = isBlank(req.getFront()) && word != null ? buildFront(word) : req.getFront();
        String back = isBlank(req.getBack()) && word != null ? buildBack(word) : req.getBack();
        requireContent(front, back);

        Flashcard card = Flashcard.builder()
                .deck(deck)
                .front(front.trim())
                .back(back.trim())
                .imageUrl(req.getImageUrl())
                .wordId(word == null ? null : word.id())
                .build();
        return toCardResponse(cardRepository.saveAndFlush(card));
    }

    /** Thẻ Hán tự: nội dung lấy từ từ điển Hán tự, chụp lại ở cột extra. */
    Flashcard kanjiCard(FlashcardDeck deck, String kanji) {
        KanjiCard info = kanjiContent(kanjiService.detail(kanji));
        StringBuilder back = new StringBuilder(String.join(", ", info.hanViet()));
        if (!isBlank(info.meaning())) {
            back.append(back.isEmpty() ? "" : " · ").append(info.meaning());
        }
        back.append("\nOn: ").append(info.onYomi().isEmpty() ? "-" : String.join("、", info.onYomi()))
                .append(" / Kun: ").append(info.kunYomi().isEmpty() ? "-" : String.join("、", info.kunYomi()));
        for (KanjiWord w : info.words()) {
            back.append("\n").append(w.word()).append(" (").append(w.kana()).append(")")
                    .append(isBlank(w.meaning()) ? "" : ": " + w.meaning());
        }
        String front = info.kanji() + (info.words().isEmpty() ? ""
                : "\n" + String.join("、", info.words().stream().map(KanjiWord::word).toList()));
        return Flashcard.builder().deck(deck).front(front).back(back.toString().trim()).kanji(info.kanji())
                .extra(toMap(info)).build();
    }

    static KanjiCard kanjiContent(KanjiDetail d) {
        String meaning = d.meaningVi() != null && !d.meaningVi().isBlank()
                ? cleanMeaning(d.meaningVi())
                : String.join(", ", d.meaningsEn().stream().limit(3).toList());
        List<KanjiWord> words = new ArrayList<>();
        for (Entry e : d.words()) {
            if (words.size() >= KANJI_WORDS) {
                break;
            }
            if (e.kanji() == null || !e.kanji().contains(d.kanji()) || e.kanji().equals(d.kanji())) {
                continue;
            }
            String m = e.meanings().stream().findFirst().map(Meaning::meaning).map(FlashcardService::cleanMeaning).orElse("");
            words.add(new KanjiWord(e.kanji(), e.kana(), m.split("[;；]")[0].trim()));
        }
        return new KanjiCard(d.kanji(), d.hanViet(), d.onYomi(), d.kunYomi(), meaning, words);
    }

    /** Thẻ ngữ pháp: mẫu, nghĩa, cách chia và câu ví dụ đầu tiên của mẫu. */
    Flashcard grammarCard(FlashcardDeck deck, long grammarId) {
        GrammarService.Detail d = grammarService.detail(grammarId);
        GrammarService.Example ex = d.examples().isEmpty() ? null : d.examples().get(0);
        String levels = String.join(" · ", java.util.stream.Stream.concat(java.util.stream.Stream.of(d.level()),
                d.extraLevels().stream()).map(l -> "N" + l).toList());
        GrammarCard info = new GrammarCard(d.id(), d.pattern(), levels, d.meaning(), d.connection(),
                ex == null ? null : ex.ja(), ex == null ? null : ex.vi());
        String front = info.pattern() + (info.exampleJa() == null ? "" : "\n" + info.exampleJa());
        StringBuilder back = new StringBuilder(info.meaning());
        if (!info.connection().isEmpty()) {
            back.append("\nCách chia: ").append(String.join("; ", info.connection()));
        }
        if (info.exampleVi() != null) {
            back.append("\n").append(info.exampleVi());
        }
        return Flashcard.builder().deck(deck).front(front).back(back.toString()).grammarId(d.id())
                .extra(toMap(info)).build();
    }

    static String cleanMeaning(String m) {
        return m.replaceFirst("^◆\\s*", "").replaceFirst("[.。]\\s*$", "").trim();
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> toMap(Object o) {
        return mapper.convertValue(o, Map.class);
    }

    // ─── Nhập từ CSV ────────────────────────────────────────────────────

    /** Số thẻ tối đa mỗi lần nhập: thẻ Hán tự, ngữ pháp phải tra lại từ điển nên không để quá nhiều. */
    public static final int MAX_IMPORT = 500;

    /**
     * Một dòng CSV (máy khách đã tách cột). type: word, kanji, grammar, custom hoặc trống; ref: mã từ, chữ Hán hoặc mã mẫu.
     * kaiwa: chỉ có khi thẻ được tạo từ một buổi Kaiwa.
     */
    public record ImportRow(String type, String front, String back, String ref, KaiwaSource kaiwa) {
    }

    /** Buổi Kaiwa sinh ra thẻ. errorType trống là thẻ cụm từ mới. */
    public record KaiwaSource(UUID sessionId, String errorType) {
    }

    private static final Set<String> KAIWA_ERROR_TYPES = Set.of("grammar", "vocab", "register", "naturalness");

    public record ImportRequest(List<ImportRow> rows) {
    }

    /** skipped gồm cả duplicates: số thẻ Kaiwa đã có sẵn từ lần thêm trước. */
    public record ImportResult(int added, int skipped, int duplicates, List<String> problems) {
    }

    /**
     * Thêm thẻ từ các dòng CSV. Thẻ Hán tự, ngữ pháp có ref thì dựng lại từ từ điển; thẻ ngữ pháp chỉ có tên mẫu thì
     * tìm mẫu trùng tên; thẻ từ vựng không có ref thì tra từ điển theo mặt chữ. Không tra được thì giữ thành thẻ chữ
     * thường nếu dòng có đủ mặt trước, mặt sau. Thẻ từ vựng có ref giữ nguyên nội dung, gắn lại mã từ nếu còn trong
     * từ điển. Không chạy trong một transaction lớn: dòng lỗi bị bỏ qua, các dòng khác vẫn được thêm.
     */
    public ImportResult importCards(UUID userId, UUID deckId, ImportRequest req) {
        FlashcardDeck deck = getOwnedDeck(userId, deckId);
        List<ImportRow> rows = req == null || req.rows() == null ? List.of() : req.rows();
        if (rows.isEmpty()) {
            throw new IllegalArgumentException("File không có thẻ nào");
        }
        if (rows.size() > MAX_IMPORT) {
            throw new IllegalArgumentException("Mỗi lần nhập tối đa " + MAX_IMPORT + " thẻ, file có " + rows.size()
                    + ". Hãy chia file nhỏ hơn.");
        }
        List<Long> wordIds = new ArrayList<>();
        for (ImportRow r : rows) {
            Long id = "word".equals(type(r)) ? parseLong(r.ref()) : null;
            if (id != null) {
                wordIds.add(id);
            }
        }
        Set<Long> knownWords = new HashSet<>();
        for (Entry e : dictionaryService.getEntries(wordIds.stream().distinct().toList())) {
            knownWords.add(e.id());
        }
        Set<String> knownKaiwa = knownKaiwaCards(userId, rows);
        int added = 0;
        int duplicates = 0;
        List<String> problems = new ArrayList<>();
        for (int i = 0; i < rows.size(); i++) {
            ImportRow r = rows.get(i);
            String type = type(r);
            Flashcard card = null;
            try {
                if (type.equals("kanji") && !isBlank(r.ref())) {
                    card = kanjiCard(deck, r.ref().trim());
                } else if (type.equals("grammar") && parseLong(r.ref()) != null) {
                    card = grammarCard(deck, parseLong(r.ref()));
                } else if (type.equals("grammar") && !isBlank(r.front())) {
                    // Chỉ có tên mẫu: tìm mẫu trùng tên trong kho ngữ pháp
                    Long id = grammarService.findId(firstLine(r.front()));
                    card = id == null ? null : grammarCard(deck, id);
                } else if (type.equals("word") && parseLong(r.ref()) == null && !isBlank(r.front())) {
                    // Chỉ có mặt chữ: tra từ điển, lấy cách đọc, nghĩa tiếng Việt và câu ví dụ như khi thêm từ từ điển
                    Entry e = lookupWord(firstLine(r.front()));
                    card = e == null ? null : Flashcard.builder().deck(deck).front(buildFront(e)).back(buildBack(e))
                            .wordId(e.id()).build();
                }
            } catch (RuntimeException e) {
                card = null; // không tra được: thử giữ thành thẻ chữ thường bên dưới
            }
            if (card == null) {
                if (isBlank(r.front()) || isBlank(r.back())) {
                    if (problems.size() < 20) {
                        problems.add("Dòng " + (i + 1) + ": thiếu mặt trước hoặc mặt sau");
                    }
                    continue;
                }
                Map<String, Object> extra = kaiwaExtra(r);
                if (extra != null && !knownKaiwa.add(kaiwaKey(extra))) {
                    duplicates++;
                    continue;
                }
                Long wordId = type.equals("word") ? parseLong(r.ref()) : null;
                card = Flashcard.builder().deck(deck).front(limit(r.front().trim())).back(limit(r.back().trim()))
                        .wordId(wordId != null && knownWords.contains(wordId) ? wordId : null).extra(extra).build();
            }
            cardRepository.save(card);
            added++;
        }
        return new ImportResult(added, rows.size() - added, duplicates, problems);
    }

    /** Nguồn lưu kèm thẻ tạo từ Kaiwa, hoặc null với thẻ khác. ja là dòng đầu mặt sau: câu đúng hoặc cụm từ. */
    private static Map<String, Object> kaiwaExtra(ImportRow r) {
        if (r.kaiwa() == null || r.kaiwa().sessionId() == null || !type(r).equals("custom")) {
            return null;
        }
        Map<String, Object> extra = new HashMap<>();
        extra.put("source", "kaiwa");
        extra.put("sessionId", r.kaiwa().sessionId().toString());
        extra.put("ja", firstLine(limit(r.back().trim())));
        if (r.kaiwa().errorType() != null && KAIWA_ERROR_TYPES.contains(r.kaiwa().errorType())) {
            extra.put("errorType", r.kaiwa().errorType());
        }
        return extra;
    }

    private static String kaiwaKey(Map<String, Object> extra) {
        return extra.get("sessionId") + "|" + extra.getOrDefault("errorType", "") + "|" + extra.get("ja");
    }

    /** Các thẻ đã thêm trước đó từ những buổi này, ở bất kỳ bộ nào của người dùng, kể cả khi đã sửa nội dung thẻ. */
    private Set<String> knownKaiwaCards(UUID userId, List<ImportRow> rows) {
        List<String> sessions = rows.stream().map(ImportRow::kaiwa).filter(Objects::nonNull).map(KaiwaSource::sessionId)
                .filter(Objects::nonNull).map(UUID::toString).distinct().toList();
        return sessions.isEmpty() ? new HashSet<>() : new HashSet<>(cardRepository.findKaiwaKeys(userId, sessions));
    }

    private static String firstLine(String s) {
        return s.split("\n")[0].trim();
    }

    /** Mục từ điển có đúng mặt chữ này (có chữ Hán thì so chữ Hán, toàn kana thì so cách đọc), hoặc null. */
    private Entry lookupWord(String word) {
        boolean kanaOnly = word.codePoints().allMatch(cp -> (cp >= 0x3040 && cp <= 0x30FF) || cp == 0x30FC);
        try {
            return kanaOnly ? dictionaryService.lookup(null, word) : dictionaryService.lookup(word, null);
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static String type(ImportRow r) {
        return r.type() == null ? "" : r.type().trim().toLowerCase(java.util.Locale.ROOT);
    }

    private static Long parseLong(String s) {
        if (s == null) {
            return null;
        }
        try {
            return Long.parseLong(s.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static String limit(String s) {
        return s.length() > 5000 ? s.substring(0, 5000) : s;
    }

    @Transactional
    public CardResponse updateCard(UUID userId, UUID cardId, CardRequest req) {
        Flashcard card = getOwnedCard(userId, cardId);
        requireContent(req.getFront(), req.getBack());
        card.setFront(req.getFront().trim());
        card.setBack(req.getBack().trim());
        card.setImageUrl(req.getImageUrl());
        return toCardResponse(card);
    }

    @Transactional
    public void deleteCard(UUID userId, UUID cardId) {
        cardRepository.delete(getOwnedCard(userId, cardId));
    }

    // ─── Study, review, stats ───────────────────────────────────────────

    private static final int MAX_STUDY_LIMIT = 1000;

    @Transactional(readOnly = true)
    public List<CardResponse> getStudyCards(UUID userId, UUID deckId, String mode, Integer limit) {
        getOwnedDeck(userId, deckId);
        boolean all = "all".equalsIgnoreCase(mode);
        ZonedDateTime now = ZonedDateTime.now();
        Map<UUID, FlashcardReview> reviews = new HashMap<>();
        for (FlashcardReview r : reviewRepository.findByUserIdAndCardDeckId(userId, deckId)) {
            reviews.put(r.getCard().getId(), r);
        }
        List<Flashcard> pool = new ArrayList<>();
        for (Flashcard c : cardRepository.findByDeckIdOrderByCreatedAtAsc(deckId)) {
            if (all || isDue(reviews.get(c.getId()), now)) {
                pool.add(c);
            }
        }
        return pick(pool, reviews, limit);
    }

    /** Hàng đợi ôn chung: thẻ đến hạn của mọi bộ, cùng cách xếp ưu tiên. Không giới hạn thì số thẻ bằng dueToday ở getStats. */
    @Transactional(readOnly = true)
    public List<CardResponse> getReviewCards(UUID userId, Integer limit) {
        Map<UUID, FlashcardReview> reviews = new HashMap<>();
        List<Flashcard> pool = new ArrayList<>();
        for (Object[] row : cardRepository.findDueWithReview(userId, ZonedDateTime.now())) {
            Flashcard card = (Flashcard) row[0];
            pool.add(card);
            if (row[1] != null) {
                reviews.put(card.getId(), (FlashcardReview) row[1]);
            }
        }
        return pick(pool, reviews, limit);
    }

    private List<CardResponse> pick(List<Flashcard> pool, Map<UUID, FlashcardReview> reviews, Integer limit) {
        // Xáo trộn rồi sắp ổn định theo nhóm ưu tiên: trong cùng nhóm thứ tự vẫn ngẫu nhiên
        Collections.shuffle(pool);
        pool.sort(Comparator.comparingInt(c -> priority(reviews.get(c.getId()))));
        if (limit != null && limit > 0 && limit <= MAX_STUDY_LIMIT && pool.size() > limit) {
            pool = pool.subList(0, limit);
        }
        return withDictionary(pool.stream().map(this::toCardResponse).toList());
    }

    static boolean isDue(FlashcardReview review, ZonedDateTime now) {
        return review == null || !review.getNextReviewAt().isAfter(now);
    }

    /**
     * Nhóm ưu tiên khi chọn thẻ ôn (nhỏ hơn đứng trước): 0 lần gần nhất bấm Không nhớ hoặc Mang máng (Khó), 1 Bình thường, 2 chưa học,
     * 3 Dễ. Thẻ ôn trước khi có cột last_rating thì đoán từ SM-2: chuỗi nhớ vừa bị reset là Khó, hệ số dễ
     * dưới mức ban đầu là Bình thường.
     */
    static int priority(FlashcardReview review) {
        if (review == null) {
            return 2;
        }
        String last = review.getLastRating();
        if (last == null) {
            if (review.getRepetitions() == null || review.getRepetitions() == 0) {
                return 0;
            }
            return review.getEaseFactor() != null && review.getEaseFactor() < 2.5f ? 1 : 3;
        }
        return switch (last) {
            case "again", "hard" -> 0;
            case "normal" -> 1;
            default -> 3;
        };
    }

    /** Thêm Hán Việt và một câu ví dụ có bản dịch từ từ điển cho các thẻ tạo từ từ điển. */
    private List<CardResponse> withDictionary(List<CardResponse> cards) {
        List<Long> ids = cards.stream().map(CardResponse::getWordId).filter(Objects::nonNull).distinct().toList();
        Map<Long, Entry> entries = new HashMap<>();
        for (Entry e : dictionaryService.getEntries(ids)) {
            entries.put(e.id(), e);
        }
        for (CardResponse card : cards) {
            Entry e = card.getWordId() == null ? null : entries.get(card.getWordId());
            if (e == null) {
                continue;
            }
            card.setHanViet(isBlank(e.hanViet()) ? null : e.hanViet());
            e.examples().stream()
                    .filter(x -> !isBlank(x.sentence()) && !isBlank(x.translation()))
                    .findFirst()
                    .ifPresent(x -> {
                        card.setExampleJa(x.sentence().trim());
                        card.setExampleVi(x.translation().trim());
                    });
        }
        return cards;
    }

    @Transactional
    public ReviewResultResponse reviewCard(UUID userId, UUID cardId, String rating) {
        int grade = SrsService.gradeFromRating(rating);
        Flashcard card = getOwnedCard(userId, cardId);
        FlashcardReview review = reviewRepository.findByUserIdAndCardId(userId, cardId)
                .orElseGet(() -> FlashcardReview.builder()
                        .user(userRepository.getReferenceById(userId))
                        .card(card)
                        .build());

        ZonedDateTime now = ZonedDateTime.now();
        boolean first = review.getId() == null;
        Integer intervalBefore = first ? null : review.getIntervalDays();
        Float easeBefore = first ? null : review.getEaseFactor();
        review.setLastRating(rating.toLowerCase());
        review.setLastReviewed(now);
        // Ôn thêm thẻ chưa đến hạn không đổi lịch nhắc, trừ khi bấm Khó (đã quên thì cần ôn sớm lại)
        boolean due = first || isDue(review, now);
        if (due || grade < SrsService.GRADE_NORMAL) {
            SrsService.SrsState next = srsService.calculate(
                    review.getEaseFactor(), review.getIntervalDays(), review.getRepetitions(), grade, now);
            review.setEaseFactor(next.easeFactor());
            review.setIntervalDays(next.intervalDays());
            review.setRepetitions(next.repetitions());
            review.setNextReviewAt(next.nextReviewAt());
        }
        reviewRepository.save(review);
        reviewLog.add(new ReviewLogRepository.Entry(userId, cardId, review.getLastRating(), now,
                intervalBefore, review.getIntervalDays(), easeBefore, review.getEaseFactor()));

        return ReviewResultResponse.builder()
                .intervalDays(review.getIntervalDays())
                .repetitions(review.getRepetitions())
                .easeFactor(review.getEaseFactor())
                .nextReviewAt(review.getNextReviewAt())
                .build();
    }

    @Transactional(readOnly = true)
    public FlashcardStatsResponse getStats(UUID userId) {
        long total = cardRepository.countByDeckUserId(userId);
        long scheduled = reviewRepository.countNotDue(userId, ZonedDateTime.now());
        return FlashcardStatsResponse.builder()
                .totalCards(total)
                .learnedCards(reviewRepository.countLearned(userId))
                .dueToday(total - scheduled)
                .streak(calculateStreak(reviewRepository.findReviewDays(userId)))
                .build();
    }

    // reviewDays: các ngày có ôn tập, mới nhất trước. Streak còn giữ nếu hôm nay
    // hoặc hôm qua có ôn (hôm nay chưa ôn thì chưa bị mất chuỗi)
    static int calculateStreak(List<java.sql.Date> reviewDays) {
        java.time.LocalDate expected = java.time.LocalDate.now(java.time.ZoneOffset.UTC);
        if (reviewDays.isEmpty()) {
            return 0;
        }
        if (!reviewDays.get(0).toLocalDate().equals(expected)) {
            expected = expected.minusDays(1);
        }
        int streak = 0;
        for (java.sql.Date d : reviewDays) {
            if (d.toLocalDate().equals(expected)) {
                streak++;
                expected = expected.minusDays(1);
            } else if (d.toLocalDate().isBefore(expected)) {
                break;
            }
        }
        return streak;
    }

    private Flashcard getOwnedCard(UUID userId, UUID cardId) {
        return cardRepository.findByIdAndDeckUserId(cardId, userId)
                .orElseThrow(() -> new NotFoundException("Không tìm thấy flashcard"));
    }

    // Mặt trước: dòng đầu là mặt chữ chính, dòng sau (nếu có) là cách đọc
    private String buildFront(Entry word) {
        if (word.kanji() == null || word.kanji().isBlank()) {
            return word.kana();
        }
        return word.kanji() + "\n" + word.kana();
    }

    // Mặt sau: nghĩa đầu tiên (tiếng Việt, chưa có thì tiếng Anh),
    // kèm 1 câu ví dụ ngẫu nhiên ở dòng thứ hai nếu từ có ví dụ
    private String buildBack(Entry word) {
        String meaning = word.meanings().stream().findFirst()
                .map(Meaning::meaning)
                .map(m -> m.replaceFirst("^◆\\s*", "").replaceFirst("[.。]\\s*$", ""))
                .orElse("");

        List<Example> examples = word.examples().stream()
                .filter(e -> !isBlank(e.sentence()))
                .toList();
        if (examples.isEmpty()) {
            return meaning;
        }
        Example example = examples.get(ThreadLocalRandom.current().nextInt(examples.size()));
        String line = isBlank(example.translation())
                ? example.sentence().trim()
                : example.sentence().trim() + " – " + example.translation().trim();
        return meaning + "\n" + line;
    }

    private void requireContent(String front, String back) {
        if (isBlank(front) || isBlank(back)) {
            throw new IllegalArgumentException("Mặt trước và mặt sau của thẻ không được để trống");
        }
    }

    private boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    private CardResponse toCardResponse(Flashcard c) {
        return CardResponse.builder()
                .id(c.getId())
                .deckId(c.getDeck().getId())
                .front(c.getFront())
                .back(c.getBack())
                .imageUrl(c.getImageUrl())
                .wordId(c.getWordId())
                .kind(kindOf(c))
                .kanji(c.getKanji())
                .grammarId(c.getGrammarId())
                .kanjiInfo(c.getKanji() != null && c.getExtra() != null ? convert(c.getExtra(), KanjiCard.class) : null)
                .grammarInfo(c.getKanji() == null && c.getExtra() != null && c.getExtra().containsKey("pattern")
                        ? convert(c.getExtra(), GrammarCard.class) : null)
                .createdAt(c.getCreatedAt())
                .build();
    }

    /** word (từ điển), kanji, grammar hoặc custom (tự viết). Thẻ ngữ pháp mất liên kết (mẫu bị xoá) vẫn là grammar. */
    static String kindOf(Flashcard c) {
        if (c.getKanji() != null) {
            return "kanji";
        }
        if (c.getGrammarId() != null || (c.getExtra() != null && c.getExtra().containsKey("pattern"))) {
            return "grammar";
        }
        return c.getWordId() != null ? "word" : "custom";
    }

    private <T> T convert(Map<String, Object> extra, Class<T> type) {
        try {
            return mapper.convertValue(extra, type);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    FlashcardDeck getOwnedDeck(UUID userId, UUID deckId) {
        return deckRepository.findByIdAndUserId(deckId, userId)
                .orElseThrow(() -> new NotFoundException("Không tìm thấy bộ flashcard"));
    }

    private DeckResponse toDeckResponse(FlashcardDeck d, long cardCount, long learned, long due) {
        return DeckResponse.builder()
                .id(d.getId())
                .name(d.getName())
                .description(d.getDescription())
                .color(d.getColor())
                .icon(d.getIcon())
                .cardCount(cardCount)
                .learnedCount(learned)
                .dueCount(due)
                .createdAt(d.getCreatedAt())
                .build();
    }

    private Map<UUID, Long> toCountMap(List<Object[]> rows) {
        Map<UUID, Long> map = new HashMap<>();
        for (Object[] row : rows) {
            map.put((UUID) row[0], (Long) row[1]);
        }
        return map;
    }
}
