-- Nghĩa cộng đồng được admin duyệt trở thành nghĩa chính thức trong dict_meanings.
-- source = 'community' đánh dấu các dòng này để script nạp JMdict (import_dict.py, export_sql.py) chỉ xoá và nạp lại
-- nghĩa nguồn JMdict, không xoá nghĩa cộng đồng. Nghĩa cộng đồng đặt idx từ 1000 để luôn đứng sau và không trùng khoá.
-- contribution_id nối về đóng góp gốc: admin bỏ duyệt hoặc xoá đóng góp thì service xoá nghĩa này. Đóng góp mất vì tài
-- khoản người góp bị xoá thì nghĩa đã duyệt vẫn ở lại (SET NULL).
ALTER TABLE dict_meanings ADD COLUMN source VARCHAR(12) NOT NULL DEFAULT 'jmdict';
ALTER TABLE dict_meanings ADD COLUMN contribution_id BIGINT UNIQUE REFERENCES dict_contributions (id) ON DELETE SET NULL;
