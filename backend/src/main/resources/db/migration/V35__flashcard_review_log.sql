-- Nhật ký ôn thẻ: mỗi lần chấm một thẻ là một dòng. flashcard_reviews chỉ giữ trạng thái mới nhất nên không biết
-- được số lần quên hay độ chính xác theo thời gian.
-- card_id SET NULL: xoá thẻ hoặc deck thì ngày ôn và mức chấm vẫn còn. Xoá tài khoản thì xoá hết nhật ký.
-- interval_before, ease_before là NULL ở lần ôn đầu tiên của thẻ.
CREATE TABLE flashcard_review_log (
    id              BIGSERIAL    PRIMARY KEY,
    user_id         UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    card_id         UUID         REFERENCES flashcards(id) ON DELETE SET NULL,
    rating          VARCHAR(10)  NOT NULL CHECK (rating IN ('again', 'hard', 'normal', 'easy')),
    reviewed_at     TIMESTAMPTZ  NOT NULL,
    interval_before INTEGER,
    interval_after  INTEGER      NOT NULL,
    ease_before     REAL,
    ease_after      REAL         NOT NULL
);

CREATE INDEX idx_flashcard_review_log_user ON flashcard_review_log (user_id, reviewed_at);
CREATE INDEX idx_flashcard_review_log_card ON flashcard_review_log (card_id, reviewed_at);
