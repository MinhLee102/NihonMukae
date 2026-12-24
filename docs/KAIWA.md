# Kaiwa

Trình duyệt gọi thẳng Gemini bằng key của người dùng. Server chỉ nhận bản tóm tắt khi kết thúc buổi, không nhận key và không nhận nội dung hội thoại.

## Các file

| File | Việc |
| --- | --- |
| `frontend/src/lib/kaiwa/models.ts` | Danh sách model, model đã chọn, luật chuyển model |
| `frontend/src/lib/kaiwa/prompts.ts` | System prompt và phần chữ để tóm tắt |
| `frontend/src/lib/kaiwa/turn.ts` | Schema mỗi lượt AI, đọc và kiểm tra JSON |
| `frontend/src/lib/kaiwa/history.ts` | Cắt lịch sử: 20 tin gần nhất, khoảng 6.000 token |
| `frontend/src/lib/kaiwa/gemini.ts` | Gọi API, key, thông báo lỗi |
| `frontend/src/lib/kaiwa/kaiwa.test.ts` | Unit test, chạy bằng `npm test` |

## Model

Danh sách xếp từ mạnh đến nhẹ, chỉ gồm model có gói miễn phí. Khi sửa danh sách, kiểm tra tên và giá tại
<https://aistudio.google.com/docs/pricing> và <https://aistudio.google.com/docs/deprecations>, và mức `thinkingLevel`
model đó hỗ trợ tại <https://aistudio.google.com/docs/thinking>.

- 404: thử lần lượt các model còn lại.
- 429 hoặc 503: thử model nhẹ nhất một lần, rồi báo lỗi.

## Schema mỗi lượt

`{ reply, correction }`, với `correction` là `null` hoặc `{ original, corrected, type, explanationVi }`.
`type` là `grammar`, `vocab`, `register` (mức lịch sự) hoặc `naturalness`.

- JSON sai cấu trúc: gọi lại một lần. Vẫn sai thì hiện nguyên văn và đánh dấu `parseFailed`.
- `correction` gắn vào tin nhắn của người học, không gắn vào tin của AI.
- Người học viết tiếng Việt vì chưa biết nói: thẻ hiện là "Cách nói tiếng Nhật", không tính là lỗi.

Các trường `hints`, `goalsDone`, `targetsUsed` trong spec được thêm cùng chức năng dùng đến chúng (K4, K1, K2).
