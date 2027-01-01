package com.nihonmukae.backend.flashcard;

import com.nihonmukae.backend.auth.jwt.JwtUserPrincipal;
import com.nihonmukae.backend.flashcard.dto.CardRequest;
import com.nihonmukae.backend.flashcard.dto.CardResponse;
import com.nihonmukae.backend.flashcard.dto.DeckRequest;
import com.nihonmukae.backend.flashcard.dto.DeckResponse;
import com.nihonmukae.backend.flashcard.dto.FlashcardStatsResponse;
import com.nihonmukae.backend.flashcard.dto.ReviewRequest;
import com.nihonmukae.backend.flashcard.dto.ReviewResultResponse;
import com.nihonmukae.backend.shared.dto.ApiResponse;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

// Mọi endpoint dưới /flashcard đều yêu cầu JWT (SecurityConfig: anyRequest authenticated)
@RestController
@RequestMapping("/flashcard")
public class FlashcardController {

    private final FlashcardService flashcardService;

    public FlashcardController(FlashcardService flashcardService) {
        this.flashcardService = flashcardService;
    }

    @GetMapping("/decks")
    public ApiResponse<List<DeckResponse>> listDecks(@AuthenticationPrincipal JwtUserPrincipal principal) {
        return ApiResponse.success(flashcardService.listDecks(principal.getId()));
    }

    @PostMapping("/decks")
    public ApiResponse<DeckResponse> createDeck(@AuthenticationPrincipal JwtUserPrincipal principal,
                                                @Valid @RequestBody DeckRequest req) {
        return ApiResponse.success(flashcardService.createDeck(principal.getId(), req));
    }

    @PutMapping("/decks/{id}")
    public ApiResponse<DeckResponse> updateDeck(@AuthenticationPrincipal JwtUserPrincipal principal,
                                                @PathVariable UUID id,
                                                @Valid @RequestBody DeckRequest req) {
        return ApiResponse.success(flashcardService.updateDeck(principal.getId(), id, req));
    }

    @GetMapping("/decks/{id}/cards")
    public ApiResponse<List<CardResponse>> listCards(@AuthenticationPrincipal JwtUserPrincipal principal,
                                                     @PathVariable UUID id) {
        return ApiResponse.success(flashcardService.listCards(principal.getId(), id));
    }

    @PostMapping("/decks/{id}/cards")
    public ApiResponse<CardResponse> createCard(@AuthenticationPrincipal JwtUserPrincipal principal,
                                                @PathVariable UUID id,
                                                @RequestBody CardRequest req) {
        return ApiResponse.success(flashcardService.createCard(principal.getId(), id, req));
    }

    // Nhập thẻ từ CSV (máy khách đã tách thành các dòng). Xuất CSV thì máy khách dựng từ danh sách thẻ.
    @PostMapping("/decks/{id}/import")
    public ApiResponse<FlashcardService.ImportResult> importCards(@AuthenticationPrincipal JwtUserPrincipal principal,
                                                                  @PathVariable UUID id,
                                                                  @RequestBody FlashcardService.ImportRequest req) {
        return ApiResponse.success(flashcardService.importCards(principal.getId(), id, req));
    }

    // Thẻ để ôn. mode=due (mặc định): thẻ chưa học hoặc đã đến hạn theo SM-2; mode=all: mọi thẻ trong deck.
    // limit: số thẻ tối đa, bỏ trống là lấy hết. Thẻ hay bấm Khó, Bình thường được xếp trước, trong cùng nhóm thì ngẫu nhiên.
    @GetMapping("/decks/{id}/study")
    public ApiResponse<List<CardResponse>> study(@AuthenticationPrincipal JwtUserPrincipal principal,
                                                 @PathVariable UUID id,
                                                 @RequestParam(value = "mode", required = false) String mode,
                                                 @RequestParam(value = "limit", required = false) Integer limit) {
        return ApiResponse.success(flashcardService.getStudyCards(principal.getId(), id, mode, limit));
    }

    // Hàng đợi ôn chung: thẻ đến hạn của mọi deck, cùng cách xếp ưu tiên với ôn từng deck
    @GetMapping("/review/study")
    public ApiResponse<List<CardResponse>> reviewAll(@AuthenticationPrincipal JwtUserPrincipal principal,
                                                     @RequestParam(value = "limit", required = false) Integer limit) {
        return ApiResponse.success(flashcardService.getReviewCards(principal.getId(), limit));
    }

    @PostMapping("/cards/{id}/review")
    public ApiResponse<ReviewResultResponse> review(@AuthenticationPrincipal JwtUserPrincipal principal,
                                                    @PathVariable UUID id,
                                                    @Valid @RequestBody ReviewRequest req) {
        return ApiResponse.success(flashcardService.reviewCard(principal.getId(), id, req.getRating()));
    }

    @GetMapping("/stats")
    public ApiResponse<FlashcardStatsResponse> stats(@AuthenticationPrincipal JwtUserPrincipal principal) {
        return ApiResponse.success(flashcardService.getStats(principal.getId()));
    }

    @PutMapping("/cards/{id}")
    public ApiResponse<CardResponse> updateCard(@AuthenticationPrincipal JwtUserPrincipal principal,
                                                @PathVariable UUID id,
                                                @RequestBody CardRequest req) {
        return ApiResponse.success(flashcardService.updateCard(principal.getId(), id, req));
    }

    @DeleteMapping("/cards/{id}")
    public ApiResponse<Void> deleteCard(@AuthenticationPrincipal JwtUserPrincipal principal,
                                        @PathVariable UUID id) {
        flashcardService.deleteCard(principal.getId(), id);
        return ApiResponse.success(null);
    }

    @DeleteMapping("/decks/{id}")
    public ApiResponse<Void> deleteDeck(@AuthenticationPrincipal JwtUserPrincipal principal,
                                        @PathVariable UUID id) {
        flashcardService.deleteDeck(principal.getId(), id);
        return ApiResponse.success(null);
    }
}
