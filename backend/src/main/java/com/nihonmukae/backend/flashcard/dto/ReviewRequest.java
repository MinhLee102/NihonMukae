package com.nihonmukae.backend.flashcard.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@NoArgsConstructor
public class ReviewRequest {
    // again, hard, normal hoặc easy (tương ứng nút Không nhớ, Mang máng, Bình thường, Nhớ rõ)
    @NotBlank(message = "Thiếu kết quả ôn tập")
    private String rating;
}
