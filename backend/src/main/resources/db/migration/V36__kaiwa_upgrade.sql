-- Kaiwa: chống lưu trùng và chi tiết buổi nói chuyện.
-- client_session_id do trình duyệt sinh, để gửi lại sau khi mất mạng không tạo buổi thứ hai. Buổi cũ để NULL.
-- scenario_id, register, stats và bảng kaiwa_events chỉ có dữ liệu của ADMIN đã bật đồng ý riêng 'kaiwa_events'.
-- Nội dung hội thoại không bao giờ được lưu ở server.
ALTER TABLE kaiwa_sessions
    ADD COLUMN client_session_id UUID,
    ADD COLUMN scenario_id       VARCHAR(64),
    ADD COLUMN register          VARCHAR(16) CHECK (register IN ('casual', 'teinei', 'keigo')),
    ADD COLUMN stats             JSONB;

CREATE UNIQUE INDEX uq_kaiwa_sessions_client ON kaiwa_sessions (user_id, client_session_id);

CREATE TABLE kaiwa_events (
    id         BIGSERIAL   PRIMARY KEY,
    session_id UUID        NOT NULL REFERENCES kaiwa_sessions(id) ON DELETE CASCADE,
    user_id    UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind       VARCHAR(16) NOT NULL CHECK (kind IN ('error', 'struggle', 'target_used', 'goal_done')),
    payload    JSONB       NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_kaiwa_events_user ON kaiwa_events (user_id, created_at, id);
CREATE INDEX idx_kaiwa_events_session ON kaiwa_events (session_id);
