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
| `frontend/src/lib/kaiwa/voice.ts` | Cài đặt nghe, chọn giọng, tách câu để đọc |
| `frontend/src/lib/kaiwa/cards.ts` | Đổi lỗi và cụm từ thành thẻ flashcard |
| `frontend/src/lib/kaiwa/deepLink.ts` | Đọc tham số của link `/kaiwa?...` |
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

`{ reply, correction, hints, goalsDone }`, với `correction` là `null` hoặc `{ original, corrected, type, explanationVi }`.
`type` là `grammar`, `vocab`, `register` (mức lịch sự) hoặc `naturalness`.

- JSON sai cấu trúc: gọi lại một lần. Vẫn sai thì hiện nguyên văn và đánh dấu `parseFailed`.
- `correction` gắn vào tin nhắn của người học, không gắn vào tin của AI.
- Người học viết tiếng Việt vì chưa biết nói: thẻ hiện là "Cách nói tiếng Nhật", không tính là lỗi.

- `goalsDone` chỉ có khi chạy kịch bản. App chỉ nhận mã có trong kịch bản, chỉ tính ở lượt người học vừa nói tiếng Nhật, và đã tích thì không mất.

- `hints` là 3 bậc gợi ý cho câu đáp lại: ý bằng tiếng Việt, từ khoá, câu mẫu. Thiếu bậc thì lượt đó không có nút Gợi ý, không
  gọi lại. Bậc đã mở (`hintLevel`) lưu ở tin của AI và tính cho lượt nói ngay sau đó.

Trường `targetsUsed` trong spec được thêm cùng K2.

## Nghe và cách nói

Cài đặt nằm trong `localStorage` (`kaiwa.voice`): tự đọc, tốc độ, giọng, nghe trước, cách nói.

- Trình duyệt tự đọc bằng `speechSynthesis`. Thứ tự giọng: có chữ Natural hoặc Neural, giọng trên máy, giọng cần mạng. Với giọng
  cần mạng, trình duyệt gửi chữ của câu đó tới Google hoặc Microsoft.
- Danh sách giọng tải chậm sau khi mở trang. Sau 2 giây vẫn không có giọng Nhật thì hiện thông báo, ẩn nút nghe và không ẩn chữ.
- Mở link có `autostart` mà chưa bấm gì trên trang thì trình duyệt có thể chặn tự đọc câu đầu. Nút Nghe vẫn dùng được.
- Nghe trước: tin của AI có `listen: "hidden"`, bấm Hiện chữ thì thành `"revealed"`. Số lần bấm hiện ở màn hình tóm tắt, và chỉ
  gửi lên server cùng số liệu của `ADMIN` đã bật đồng ý.
- Cách nói "Tự nhiên" chỉ đổi prompt của kịch bản `casual`.

## Thêm vào flashcard

Thẻ gửi qua endpoint nhập CSV, mỗi dòng kèm `kaiwa: { sessionId, errorType }`. Server lưu `extra` gồm `source`, `sessionId`,
`errorType`, `ja` (dòng đầu mặt sau) và bỏ qua thẻ đã có cùng `sessionId`, `errorType`, `ja` ở bất kỳ bộ nào của người dùng.

## Link mở thẳng

`/kaiwa?scenario=<id>&level=<1-5>&targets=<id,id>&autostart=1`

- Không có `autostart` thì chỉ chọn sẵn kịch bản và trình độ.
- Chưa đăng nhập, chưa đồng ý hoặc chưa có key thì làm xong bước đó sẽ vào tiếp. Vào buổi rồi thì tham số bị xoá khỏi địa chỉ.
- `targets` tối đa 4, hiện chỉ kiểm tra, chờ K2.

Link ôn thẻ: `/flashcard/review?limit=20` (mọi bộ) và `/flashcard/<id>/study?mode=due&limit=20`.

## Bộ thẻ có sẵn

`frontend/public/decks/*.csv`, khai báo trong `frontend/src/lib/readyDecks.ts`. Dòng đầu là `#reviewed: chưa duyệt`, duyệt xong thì
đổi thành ngày dạng `2027-01-31`. Sửa xong chạy `npm test`.
