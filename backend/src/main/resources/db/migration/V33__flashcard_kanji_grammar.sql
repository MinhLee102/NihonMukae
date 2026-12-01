-- Thẻ Hán tự và thẻ ngữ pháp. extra là bản chụp nội dung lúc tạo thẻ (Hán Việt, âm On/Kun, từ ví dụ; hoặc nghĩa,
-- cách chia, câu ví dụ của mẫu) để học và xuất CSV không phải tra lại từ điển.
ALTER TABLE flashcards ADD COLUMN kanji VARCHAR(8);
ALTER TABLE flashcards ADD COLUMN grammar_id BIGINT REFERENCES grammar_points (id) ON DELETE SET NULL;
ALTER TABLE flashcards ADD COLUMN extra JSONB;
