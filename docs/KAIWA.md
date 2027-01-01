# Kaiwa

Trình duyệt gọi thẳng Gemini bằng key của người dùng. Server chỉ nhận bản tóm tắt khi kết thúc buổi, không nhận key và không nhận nội dung hội thoại. Hội thoại nằm trong IndexedDB của trình duyệt.

## Các file

| File | Việc |
| --- | --- |
| `frontend/src/lib/kaiwa/models.ts` | Danh sách model, model đã chọn, luật chuyển model |
| `frontend/src/lib/kaiwa/scenarios.ts` | 16 kịch bản có sẵn |
| `frontend/src/lib/kaiwa/customScenarios.ts` | Kịch bản tự tạo: kiểm tra, lưu, đọc lại |
| `frontend/src/lib/kaiwa/prompts.ts` | System prompt và phần chữ để tóm tắt |
| `frontend/src/lib/kaiwa/turn.ts` | Schema mỗi lượt AI, đọc và kiểm tra JSON |
| `frontend/src/lib/kaiwa/history.ts` | Cắt lịch sử: 20 tin gần nhất, khoảng 6.000 token |
| `frontend/src/lib/kaiwa/session.ts` | Kiểu một buổi, dữ liệu gửi server, sự kiện, ghép lịch sử, xuất file |
| `frontend/src/lib/kaiwa/store.ts` | Đọc ghi IndexedDB, khoá buổi đang mở ở tab khác |
| `frontend/src/lib/kaiwa/summary.ts` | Schema tóm tắt, bản dự phòng, bản chữ cho server |
| `frontend/src/lib/kaiwa/finish.ts` | Kết thúc buổi và gửi lại khi trước đó gửi lỗi |
| `backend/.../kaiwa/KaiwaService.java` | Lưu tóm tắt, sự kiện, giới hạn 200 buổi |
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

## Vòng đời một buổi

| Trạng thái trên máy | Nghĩa |
| --- | --- |
| `active` | Chưa kết thúc. Lưu sau mỗi tin. Mở lại Kaiwa thì hỏi: Nói tiếp, Tóm tắt, Bỏ qua |
| `pending` | Đã tóm tắt, chưa gửi được lên server. Tự gửi lại mỗi lần mở Kaiwa |
| `saved` | Server đã nhận |
| `skipped` | Người dùng bỏ qua, chỉ còn hội thoại trên máy |

- Database `nihonmukae-kaiwa`, tách theo id tài khoản, tối đa 50 buổi mỗi tài khoản. Buổi `pending` không bị dọn.
- Mã buổi do trình duyệt sinh, gửi lên là `clientSessionId`. Gửi lại cùng mã thì server trả về buổi đã lưu.
- Buổi đang chat giữ một Web Lock tên `kaiwa:<id>`, nên tab khác không coi là bỏ dở.
- Server giữ 200 buổi mỗi tài khoản. Lưu buổi mới khi đã đủ thì xoá hẳn buổi cũ nhất.

## Dữ liệu ở server

- Mọi tài khoản: chủ đề, bản chữ của tóm tắt, trình độ, số lượt, giờ bắt đầu và kết thúc.
- Chỉ `ADMIN` đã bật đồng ý `kaiwa_events`: thêm mã kịch bản, mức lịch sự, số liệu buổi và bảng `kaiwa_events`
  (`error`, `struggle`, `goal_done`; tối đa 50 mỗi buổi, 2 KB mỗi sự kiện). Server tự kiểm tra và bỏ qua phần này với
  người khác. Tắt đồng ý thì xoá hẳn các dữ liệu đó, tóm tắt vẫn còn.

Gửi thêm loại dữ liệu nào cho mọi tài khoản thì phải sửa nội dung đồng ý, tăng phiên bản trong `ConsentController` và cập nhật
trang Quyền riêng tư.

## Schema mỗi lượt

`{ reply, correction, goalsDone }`, với `correction` là `null` hoặc `{ original, corrected, type, explanationVi }`.
`type` là `grammar`, `vocab`, `register` (mức lịch sự) hoặc `naturalness`.

- JSON sai cấu trúc: gọi lại một lần. Vẫn sai thì hiện nguyên văn và đánh dấu `parseFailed`.
- `correction` gắn vào tin nhắn của người học, không gắn vào tin của AI.
- Người học viết tiếng Việt vì chưa biết nói: thẻ hiện là "Cách nói tiếng Nhật", không tính là lỗi.

- `goalsDone` chỉ có khi chạy kịch bản. App chỉ nhận mã có trong kịch bản, chỉ tính ở lượt người học vừa nói tiếng Nhật, và đã tích thì không mất.

Các trường `hints`, `targetsUsed` trong spec được thêm cùng chức năng dùng đến chúng (K4, K2).
