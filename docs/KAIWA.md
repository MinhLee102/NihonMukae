# Kaiwa

Trình duyệt gọi thẳng Gemini bằng key của người dùng. Server chỉ nhận bản tóm tắt khi kết thúc buổi, không nhận key và không nhận nội dung hội thoại.

## Các file

| File | Việc |
| --- | --- |
| `frontend/src/lib/kaiwa/models.ts` | Danh sách model, model đã chọn, luật chuyển model |
| `frontend/src/lib/kaiwa/scenarios.ts` | 16 kịch bản có sẵn |
| `frontend/src/lib/kaiwa/customScenarios.ts` | Kịch bản tự tạo: kiểm tra, lưu, đọc lại |
| `frontend/src/lib/kaiwa/prompts.ts` | System prompt và phần chữ để tóm tắt |
| `frontend/src/lib/kaiwa/turn.ts` | Schema mỗi lượt AI, đọc và kiểm tra JSON |
| `frontend/src/lib/kaiwa/history.ts` | Cắt lịch sử: 20 tin gần nhất, khoảng 6.000 token |
| `frontend/src/lib/kaiwa/gemini.ts` | Gọi API, key, thông báo lỗi |
| `frontend/src/lib/kaiwa/*.test.ts` | Unit test, chạy bằng `npm test` |

## Model

Danh sách xếp từ mạnh đến nhẹ, chỉ gồm model có gói miễn phí. Khi sửa danh sách, kiểm tra tên và giá tại
<https://aistudio.google.com/docs/pricing> và <https://aistudio.google.com/docs/deprecations>, và mức `thinkingLevel`
model đó hỗ trợ tại <https://aistudio.google.com/docs/thinking>.

- 404: thử lần lượt các model còn lại.
- 429 hoặc 503: thử model nhẹ nhất một lần, rồi báo lỗi.

## Kịch bản

Thêm kịch bản: thêm một mục vào `SCENARIOS` trong `scenarios.ts`, rồi chạy `npm test`. Test kiểm tra đủ trường, `id` không
trùng, 1 đến 3 nhiệm vụ và 3 đến 5 cụm từ. Test cũng đếm số kịch bản mỗi nhóm nên cần sửa số đó. Không đổi `id` đã phát hành.

- `register` là mức lịch sự **người học** cần dùng. AI nói theo quan hệ giữa hai vai.
- `opening` chỉ cần khi câu mở đầu không hiển nhiên, ví dụ người học là người nhấc máy.
- `levels` là trình độ gợi ý, không khoá trình độ khác.

Kịch bản tự tạo nằm trong `localStorage` (`kaiwa.scenarios`), tối đa 20, không gửi lên server. Riêng **tên** được lưu trên
server làm chủ đề của buổi, cùng tóm tắt. Mục hỏng bị bỏ qua khi đọc. Đổi bối cảnh hoặc vai thì bỏ cụm từ gợi ý và `opening` của bản gốc.

## Schema mỗi lượt

`{ reply, correction, goalsDone }`, với `correction` là `null` hoặc `{ original, corrected, type, explanationVi }`.
`type` là `grammar`, `vocab`, `register` (mức lịch sự) hoặc `naturalness`.

- JSON sai cấu trúc: gọi lại một lần. Vẫn sai thì hiện nguyên văn và đánh dấu `parseFailed`.
- `correction` gắn vào tin nhắn của người học, không gắn vào tin của AI.
- Người học viết tiếng Việt vì chưa biết nói: thẻ hiện là "Cách nói tiếng Nhật", không tính là lỗi.

- `goalsDone` chỉ có khi chạy kịch bản. App chỉ nhận mã có trong kịch bản, chỉ tính ở lượt người học vừa nói tiếng Nhật, và đã tích thì không mất.

Các trường `hints`, `targetsUsed` trong spec được thêm cùng chức năng dùng đến chúng (K4, K2).
