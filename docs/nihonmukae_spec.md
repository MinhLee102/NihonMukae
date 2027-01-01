# NihonMukae — Spec nâng cấp Kaiwa và tích hợp Shiori

Dec 7, 2026 · @Minh

## Kết luận

Có, Kaiwa cần nâng cấp. Hiện tại nó chỉ là chat theo chủ đề tự do. Lỗi sai chỉ có ở dạng chữ tự do, transcript mất khi đóng tab, không có TTS, và không luyện được tình huống công sở hay kính ngữ. Bản nâng cấp gồm 11 chức năng Kaiwa (K1–K11) và 6 chức năng tích hợp Shiori (P1–P6), chia 4 đợt. **Mọi lời gọi LLM và TTS vẫn chạy trên trình duyệt bằng key của người dùng**, server chỉ nhận thêm vài bảng JSON nhỏ. Vì vậy VM hiện tại không phải nâng cấu hình. Tài liệu này cũng gồm phần NihonMukae cần cung cấp cho Shiori và nhận lại từ Shiori (P1–P6), để mọi thay đổi phía NihonMukae nằm trong một chỗ.

**Mục tiêu**

- Luyện đúng tình huống sẽ gặp: công sở (báo cáo, điện thoại, xin phép, họp), nói chuyện phiếm giờ giải lao, mendan và thủ tục lúc nhập công ty.
- Phản hồi có cấu trúc, đặc biệt về **mức độ lịch sự** (丁寧語 / 尊敬語 / 謙譲語), chứ không chỉ sửa ngữ pháp.
- Có cả input lẫn output: nghe AI nói tốc độ tự nhiên, có tuỳ chọn giấu chữ.
- Lỗi sai không bị mất: lưu thành sự kiện có cấu trúc, biến được thành flashcard, và sau này cung cấp cho Shiori.

**Nguyên tắc**

1. Không thêm LLM hay TTS phía server. Server chỉ lưu kết quả nhỏ gọn.
2. Transcript chỉ lưu trên trình duyệt (IndexedDB). Server chỉ lưu tóm tắt và sự kiện có cấu trúc, và chỉ lưu sự kiện cho tài khoản `ADMIN` đã bật consent `kaiwa_events`.
3. Kịch bản là file tĩnh trong frontend, quản lý bằng git, không cần DB hay trang admin.
4. Mỗi chức năng có checklist hoàn thành riêng. Agent chỉ được đánh dấu xong khi mọi ô đều đạt và CI xanh.

## Ràng buộc kỹ thuật

Backend chạy trên một VM Azure for Students cỡ 1 GiB RAM (loại B1s), chung với Postgres, Redis và Caddy. Vì vậy mọi thay đổi phải nằm trong ngân sách dưới đây.

| Hạng mục | Ngân sách / quy định |
| --- | --- |
| Thư viện backend mới | Không thêm. Chỉ dùng Spring, JPA/JDBC, Flyway đang có |
| RAM backend lúc rảnh | Tăng tối đa 30 MB so với trước khi làm, đo bằng `docker stats` sau 10 phút chạy |
| Request lên server mỗi phiên | 1 lần lấy profile lúc bắt đầu, 1 lần POST lúc kết thúc. Không gọi server mỗi lượt chat |
| Kích thước POST kết thúc phiên | Tối đa 32 KB, tối đa 50 sự kiện. Server từ chối nếu vượt |
| Rate limit | `POST /kaiwa/sessions`: 30 lần/giờ/user, dùng bộ rate limiter Redis sẵn có |
| Lưu trữ | Giữ tối đa 200 phiên/user. Hiện server từ chối khi đủ 200; đổi thành tự xoá phiên cũ nhất và báo trước cho người dùng, để cơ chế gửi lại ở K7 không bị kẹt. Sự kiện bị xoá theo phiên (`ON DELETE CASCADE`) |
| LLM | Giữ kiểu BYO key: key Gemini của người dùng nằm trong `localStorage`, chỉ gửi tới `generativelanguage.googleapis.com` |
| TTS | Web Speech API `speechSynthesis` của trình duyệt. Không lưu audio trên server |
| STT | Giữ Web Speech API hiện tại (chỉ Chrome/Edge). Trình duyệt khác vẫn gõ phím được |
| Frontend | Next.js trên Vercel Hobby. Kịch bản là file tĩnh, không thêm API route nặng |

**Consent.** Consent hiện tại hứa chỉ lưu tóm tắt. Lưu sự kiện lỗi có cấu trúc là thay đổi phạm vi dữ liệu, nên phải:

- Thêm kind mới `kaiwa_events` (version 1) trong `user_consents`, tách khỏi kind `kaiwa`. Không nâng version của `kaiwa`, vì nâng thì người chưa đồng ý bản mới sẽ không chat được.
- **Chỉ áp dụng cho tài khoản `ADMIN`**, vì sự kiện chủ yếu phục vụ Shiori. Tài khoản thường không thấy câu hỏi này và không gửi sự kiện, nhưng vẫn xem được lỗi cuối buổi và thêm thành flashcard (K8). Xác định bằng vai trò `ADMIN` sẵn có (`APP_ADMIN_EMAILS`), không ghi cứng email trong code.
- `kaiwa` vẫn bắt buộc để dùng Kaiwa. `kaiwa_events` là tuỳ chọn: hỏi một lần khi admin vào Kaiwa, nói rõ dữ liệu nào được lưu và có thể gửi cho Shiori, bật hoặc tắt lại được bất cứ lúc nào.
- Nếu không bật `kaiwa_events`: vẫn chat được, chỉ lưu tóm tắt kiểu cũ, không gửi sự kiện. Server cũng tự kiểm tra cả vai trò lẫn consent, thiếu một trong hai thì bỏ qua sự kiện.
- Câu "chúng tôi chỉ lưu tóm tắt" ở màn đồng ý vẫn đúng với tài khoản thường nên giữ nguyên. Nội dung riêng cho admin nằm trong câu hỏi `kaiwa_events`.

## Khoảng trống

Có 11 nhu cầu chưa được Kaiwa đáp ứng. Hiện trạng lấy từ `NIHONMUKAE_REPORT.md` (mục A3). Nhu cầu tích hợp với Shiori có bảng riêng ở mục Tích hợp Shiori.

| Nhu cầu | Hiện trạng | Chức năng |
| --- | --- | --- |
| Luyện tình huống công sở, mendan, nói chuyện phiếm, có vai trò rõ ràng | Chỉ có level và ô chủ đề tự do | K1 |
| Ép dùng đúng điểm ngữ pháp, kính ngữ đang yếu | Không có cách đưa mục tiêu vào phiên | K2 |
| Biết mình sai gì, đặc biệt sai mức lịch sự | Dòng "💡" dạng chữ tự do, không phân loại lỗi | K3 |
| Có đường thoát khi bí mà vẫn phải tự nói | Chỉ có cách gõ tiếng Việt | K4 |
| Luyện nghe tốc độ tự nhiên, có khẩu ngữ | Kaiwa không có TTS | K5 |
| Phản xạ nhanh, biết dùng あいづち | Không đo thời gian phản hồi | K6 |
| Xem lại được phiên cũ | Transcript mất khi đóng tab, tóm tắt dạng chữ tự do | K7 |
| Lỗi sai và cụm từ mới được ôn lại | Không nối với flashcard | K8 |
| Mở thẳng một kịch bản từ Fairy hoặc Shiori | `/kaiwa` không đọc tham số URL | K9 |
| Model cũ, dễ lỗi khi hết quota | Hardcode `gemini-2.5-flash`, chỉ có 1 model dự phòng | K10 |
| Shiori lấy được lỗi sai để cập nhật hồ sơ lỗ hổng | Không có sự kiện, không có API | K11 |

## Chức năng

Mỗi chức năng gồm mô tả, thay đổi cần làm, và checklist hoàn thành. Checklist là điều kiện bắt buộc: agent chỉ báo xong khi mọi ô đều đạt.

### K1. Kịch bản hội thoại (Đợt A)

Thêm thư viện kịch bản có sẵn vai trò, bối cảnh, mức lịch sự và nhiệm vụ cần hoàn thành. Chế độ chủ đề tự do vẫn giữ nguyên.

- File tĩnh `frontend/src/lib/kaiwa/scenarios.ts`, kiểu `Scenario` gồm: `id`, `group` (business/zatsudan/onboarding), `titleVi`, `setting`, `aiRole`, `userRole`, `register` (casual/teinei/keigo), `goals[]` (1–3 nhiệm vụ), `keyPhrases[]`, `levels[]`.
- 16 kịch bản ban đầu:
  - **Công sở (8)**: chào buổi sáng và vài câu xã giao với cấp trên; nhận điện thoại và chuyển máy (取次ぎ); gọi điện hẹn lịch với khách; báo cáo tiến độ (報告); báo lỗi và xin lỗi (相談・謝罪); nhờ đồng nghiệp giúp; phát biểu ý kiến trong họp; xin nghỉ phép hoặc về sớm.
  - **Nói chuyện phiếm (5)**: cuối tuần; ăn trưa và quán xá; thời tiết và mùa; sở thích (game, anime, thể thao); cuộc sống ở Nhật.
  - **Nhập công ty (3)**: mendan với nhân sự về chuẩn bị nhập công ty; tự giới thiệu ngày đầu đào tạo; hỏi về nhà ở và thủ tục ở địa phương.
- **Kịch bản tự tạo**, mở cho mọi người dùng: tạo mới bằng form, hoặc bấm "Tuỳ chỉnh" để sao chép một kịch bản có sẵn rồi sửa. Form gồm tên, bối cảnh, vai của AI, vai của người học, mức lịch sự và 1–3 nhiệm vụ, mỗi ô có giới hạn độ dài. Lưu trong `localStorage`, tối đa 20 kịch bản, không gửi lên server và không chia sẻ cho người khác. Riêng tên kịch bản được lưu trên server làm chủ đề của buổi, cùng tóm tắt, và form có ghi rõ điều này.
- UI `/kaiwa`: bước chọn có 3 tab theo nhóm, tab "Của tôi" và tab "Chủ đề tự do". Thẻ kịch bản hiện vai trò, mức lịch sự và nhiệm vụ.
- Khi đang chat, thanh nhiệm vụ có ô tích. AI đánh dấu nhiệm vụ đã hoàn thành qua trường `goalsDone` trong JSON (K3).

* [x] Có đủ 16 kịch bản. Unit test kiểm tra mọi kịch bản có đủ trường, `id` không trùng, và có 1–3 nhiệm vụ.
* [ ] Chọn kịch bản thì AI mở đầu đúng vai và đúng mức lịch sự của kịch bản. Kiểm tra thủ 3 kịch bản, mỗi nhóm một.
* [x] Nhiệm vụ được tích khi hoàn thành. Màn hình kết thúc hiện số nhiệm vụ đã xong trên tổng số.
* [x] Chế độ chủ đề tự do và gợi ý 3 chủ đề vẫn chạy như cũ.
* [x] Tạo, sửa, xoá, sao chép kịch bản tự tạo và giữ được sau khi tải lại trang. Unit test cho validate: thiếu ô, quá dài, quá 20 kịch bản, dữ liệu trong `localStorage` bị hỏng.

### K2. Mục tiêu luyện tập (Đợt C)

Mỗi phiên có 2–4 mục tiêu (điểm ngữ pháp, từ vựng, mẫu kính ngữ). AI phải tạo cơ hội để người học dùng các mục tiêu này một cách tự nhiên.

- Bảng `weakness_profiles` và các endpoint xem mục Data model. Nguồn mục tiêu: hồ sơ do Shiori đẩy vào (Phase 3 của Shiori), hoặc người dùng tự chọn từ danh sách ngữ pháp và thẻ đã Again/Hard gần đây.
- Bước chọn có mục "Mục tiêu phiên này": tự chọn 2–4 mục có priority cao nhất, người dùng bỏ chọn hoặc đổi được.
- Mục tiêu được đưa vào system prompt. AI báo `targetsUsed` mỗi lượt: người học đã dùng đúng hay sai.

* [ ] Phiên có mục tiêu thì `kaiwa_sessions.targets` lưu đúng danh sách đã chọn.
* [ ] Trong 5 phiên thử, mỗi mục tiêu xuất hiện cơ hội dùng ít nhất một lần trong ít nhất 4 phiên.
* [ ] Màn hình kết thúc hiện từng mục tiêu: dùng đúng, dùng sai, hoặc chưa dùng.
* [ ] Không có hồ sơ thì mục này ẩn, phiên chạy như bình thường.

### K3. Phản hồi có cấu trúc (Đợt A)

Mỗi lượt AI trả về JSON theo schema (mục Data model) thay vì chữ tự do kèm dòng "💡". Lỗi được phân loại theo 4 loại: `grammar`, `vocab`, `register` (sai mức lịch sự, dùng nhầm 尊敬/謙譲), `naturalness` (đúng nhưng người Nhật không nói vậy).

- Gọi Gemini với `responseMimeType: application/json` và `responseSchema`.
- Parse lỗi thì thử lại 1 lần. Vẫn lỗi thì hiển thị nguyên văn bản trả về, không crash, và ghi `parse_failures` vào tóm tắt.
- UI: câu trả lời của AI hiển thị như cũ. Phần sửa lỗi là một thẻ nhỏ dưới tin nhắn của người học: câu gốc → câu đúng, nhãn loại lỗi, giải thích tiếng Việt. Loại `register` có màu riêng.
- Kịch bản mức `keigo`: prompt yêu cầu kiểm tra mức lịch sự ở mọi câu, kể cả câu đúng ngữ pháp.

* [ ] 100% lượt AI trong 3 phiên thử parse được theo schema, hoặc rơi vào nhánh fallback mà không crash.
* [x] Unit test cho hàm parse và validate: JSON hợp lệ, thiếu trường, sai kiểu, chuỗi rác.
* [ ] Câu "社長が参ります" trong kịch bản công sở bị bắt lỗi loại `register` (dùng 謙譲語 cho cấp trên bên mình khi nói với người cùng công ty).
* [x] Không còn code nào dựa vào việc tách dòng "💡", trừ phần fallback.

### K4. Trợ giúp khi bí (Đợt B)

Nút "Gợi ý" có 3 bậc, bấm lần lượt:

1. Nên nói ý gì (bằng tiếng Việt).
2. 2–3 từ hoặc cụm từ khoá tiếng Nhật.
3. Một câu mẫu đầy đủ.

Gợi ý được sinh trong cùng lượt trả lời của AI (trường `hints` trong JSON), nên không tốn thêm lời gọi API.

- [x] Bấm Gợi ý hiện đúng bậc kế tiếp, không gọi thêm Gemini. Kiểm tra bằng tab Network.
- [x] Mỗi lượt dùng gợi ý sinh một sự kiện `struggle` kèm bậc cao nhất đã dùng. Gõ tiếng Việt cũng sinh sự kiện `struggle` loại `vi_fallback`.
- [x] Bậc gợi ý reset về 0 ở mỗi lượt mới.

### K5. Nghe: TTS và chế độ nghe trước (Đợt B)

- AI đọc câu trả lời bằng `speechSynthesis`, ngôn ngữ `ja-JP`. Ưu tiên giọng có tên chứa "Natural" hoặc "Neural" (Edge thường có), cho phép chọn giọng.
- Cài đặt (lưu `localStorage`): tự đọc bật/tắt, tốc độ 0.8–1.3, giọng đọc.
- **Chế độ nghe trước**: ẩn chữ của AI cho đến khi người học bấm "Hiện chữ". Mỗi lần bấm hiện chữ được đếm vào tóm tắt.
- **Phong cách nói**: có 2 lựa chọn "Giáo trình" và "Tự nhiên". "Tự nhiên" cho phép rút gọn (〜ちゃう, 〜じゃん), lược chủ ngữ, từ đệm, nhưng chỉ ở kịch bản mức `casual`.
- Nút phát lại trên mỗi tin nhắn của AI.

* [ ] Tự đọc chạy trên Chrome và Edge. Trình duyệt không có giọng `ja-JP` thì hiện thông báo và ẩn nút, không lỗi.
* [x] Dừng đọc khi người học bắt đầu nói (STT bật), để STT không thu tiếng của chính TTS.
* [x] Chế độ nghe trước và phong cách nói được giữ qua các lần tải lại trang.
* [ ] Không có request nào lên server hoặc dịch vụ TTS bên ngoài. App không gọi gì. Riêng giọng "Natural" của Edge và giọng Google của Chrome thì chính trình duyệt gửi chữ đi để đọc, đã ghi rõ trong cài đặt và trang Quyền riêng tư.

### K6. Phản xạ (Đợt C)

- Đo thời gian từ lúc AI đọc xong (hoặc lúc hiện chữ nếu tắt TTS) đến lúc người học bắt đầu nói hoặc gõ phím đầu tiên.
- Chế độ phản xạ (tuỳ chọn): đồng hồ đếm mềm 8 giây. Hết giờ chỉ hiện nhắc nhẹ, không chặn người học.
- Kịch bản `casual` và `zatsudan`: prompt yêu cầu AI nhận xét việc dùng あいづち (そうなんですね, なるほど…) ở tóm tắt cuối phiên.

* [ ] Tóm tắt có thời gian phản hồi trung vị và lượt chậm nhất (ms).
* [ ] Unit test hàm đo với các mốc thời gian giả lập, gồm trường hợp người học ngắt lời trước khi AI đọc xong.
* [ ] Tắt chế độ phản xạ thì không hiện đồng hồ, nhưng vẫn đo.

### K7. Lưu phiên và tóm tắt có cấu trúc (Đợt A)

- **Transcript lưu trong IndexedDB** (database `nihonmukae-kaiwa`), tối đa 50 phiên gần nhất. Trang lịch sử có nút xem lại, xoá và xuất file `.txt`. Mỗi lượt được lưu ngay, nên đóng tab giữa chừng không mất.
- **Tóm tắt cuối phiên** dạng JSON (schema ở mục Data model), bản đầy đủ chỉ lưu trong trình duyệt, server nhận bản chữ: `summaryVi`, danh sách lỗi tiêu biểu, cụm từ mới, `goalsDone`, kết quả từng mục tiêu, một lời khuyên.
- **POST kết thúc phiên** gửi một lần: phiên (bổ sung `scenario_id`, `register`, `targets`, `stats`) và tối đa 50 sự kiện. Gửi lỗi thì giữ trong IndexedDB và thử lại lần mở trang sau.
- Phiên bị bỏ dở (đóng tab trước khi kết thúc): lần mở `/kaiwa` sau hỏi, với ba nút Nói tiếp, Tóm tắt, Bỏ qua.

* [x] Đóng tab giữa phiên rồi mở lại: transcript còn nguyên, và có lời hỏi tóm tắt.
* [x] Tắt mạng lúc bấm kết thúc: dữ liệu được giữ và gửi thành công ở lần mở sau. Không tạo phiên trùng (dùng `client_session_id` UUID để idempotent).
* [x] Transcript không bao giờ được gửi lên server. Kiểm tra payload trong tab Network.
* [x] Tài khoản thường, hoặc admin chưa bật consent `kaiwa_events`: không gửi sự kiện, chỉ gửi tóm tắt kiểu cũ. Có test server bỏ qua `events` trong cả hai trường hợp.

### K8. Biến lỗi thành flashcard (Đợt B)

Màn hình kết thúc liệt kê các lỗi và cụm từ mới, mỗi dòng có ô chọn. Người học chọn deck (mặc định là deck "Kaiwa", tự tạo nếu chưa có) rồi bấm thêm.

- Thẻ từ lỗi: mặt trước là tình huống tiếng Việt kèm câu sai, mặt sau là câu đúng kèm giải thích. Thẻ từ cụm từ: mặt trước là nghĩa tiếng Việt kèm ngữ cảnh, mặt sau là cụm tiếng Nhật.
- Dùng loại thẻ `custom`, lưu nguồn trong `extra` (`{source: 'kaiwa', sessionId, errorType}`). Gửi bằng endpoint import sẵn có trong một request.

* [x] Thêm 5 thẻ chỉ tốn đúng 1 request (2 nếu phải tạo deck).
* [x] Thẻ mới xuất hiện trong deck và ôn được bằng SM-2 như thẻ thường.
* [x] Thêm lại cùng một lỗi của cùng phiên không tạo thẻ trùng.

### K9. Deep link và cài sẵn (Đợt B)

`/kaiwa?scenario=<id>&level=<1-5>&targets=<id,id>&autostart=1`

- [x] Mở link thì đi thẳng vào phiên đúng kịch bản và đúng level. Nếu chưa đăng nhập, sau khi đăng nhập quay lại đúng link.
- [x] Tham số sai hoặc không tồn tại thì về màn hình chọn, kèm thông báo. `targets` tối đa 4 id. `targets` mới chỉ được kiểm tra, dùng đến khi làm K2.
- [x] Chưa có key Gemini trên thiết bị thì hiện màn nhập key trước, rồi tiếp tục vào phiên.

### K10. Cấu hình model và độ bền (Đợt A)

- Danh sách model là một mảng cấu hình trong `lib/kaiwa/models.ts`. Mặc định dùng model Flash/Flash-Lite đời mới nhất còn trong free tier. Trước khi chốt, agent phải kiểm tra tên model còn hoạt động bằng `models.list`. Người dùng đổi được model trong cài đặt.
- Chuỗi dự phòng: gặp 404 thì chuyển model kế. Gặp 429 thì thử model nhẹ hơn một lần, rồi báo hết quota.
- Ngân sách lịch sử: gửi system prompt cùng 20 tin gần nhất, cắt bớt nếu ước lượng vượt 6.000 token.

* [x] Đổi model trong cài đặt có hiệu lực ngay ở lượt kế tiếp.
* [x] Giả lập 404 và 429 (mock fetch trong test): đi đúng chuỗi dự phòng, thông báo tiếng Việt rõ ràng.
* [x] Unit test hàm cắt lịch sử theo ngân sách token.

### K11. Sự kiện và API đọc sự kiện (Đợt C)

- Bảng `kaiwa_events` (mục Data model). Loại sự kiện: `error`, `struggle`, `target_used`, `goal_done`.
- `GET /kaiwa/events?since=&limit=` bằng JWT thường. Bản dùng personal access token (`/ext/v1/kaiwa/events`) nằm ở mục Tích hợp Shiori (P6).

* [ ] Sự kiện của mỗi phiên được lưu trong một transaction cùng phiên. Xoá phiên thì sự kiện bị xoá theo.
* [ ] `since` hoạt động đúng, có phân trang bằng cursor, `limit` tối đa 200.
* [ ] Người dùng chỉ đọc được sự kiện của chính mình. Có test cho trường hợp user A đọc dữ liệu của user B.

## Tích hợp Shiori

Shiori Personal Companion (gọi tắt là Shiori, hệ thống học tập và thói quen cá nhân, chạy trên PC) cần NihonMukae cung cấp số liệu ôn tập và lỗi sai, và gửi lại một hồ sơ lỗ hổng. NihonMukae vẫn tự lên lịch cho mục tiếng Nhật bằng SM-2: Shiori không ghi đè lịch ôn, không tạo hay xoá thẻ.

| Chiều | Nội dung | Chức năng |
| --- | --- | --- |
| NihonMukae → Shiori | Số thẻ đến hạn kèm deep link tới hàng đợi ôn chung | P3, P6 |
| NihonMukae → Shiori | Mục yếu: số lần quên, độ chính xác 30 ngày | P1, P6 |
| NihonMukae → Shiori | Metadata bài đọc trong My Shelf, đoạn văn khi cần | P6 |
| NihonMukae → Shiori | Sự kiện Kaiwa (lỗi, câu bí, mục tiêu) | K11, P6 |
| Shiori → NihonMukae | Hồ sơ lỗ hổng, dùng để chọn mục tiêu cho Kaiwa | K2, P6 |
| Fairy, Shiori → NihonMukae | Chỉ mở deep link, không gửi dữ liệu | P3, K9 |

**Tần suất gọi từ Shiori** (để VM nhỏ chịu được): `/ext/v1/due` tối đa mỗi 5 phút. `weak-items`, `shelf` và `kaiwa/events` mỗi ngày một lần, hoặc khi chạy weekly review. `PUT weakness-profile` tối đa mỗi ngày một lần.

### P1. Review log (Đợt 0, làm ngay)

Lịch sử ôn tập của quá khứ không khôi phục được, nên mỗi ngày chưa có log là một ngày dữ liệu bị mất.

- Bảng `flashcard_review_log` (V35): `id bigserial`, `user_id`, `card_id` (`ON DELETE SET NULL`, để xoá thẻ không mất lịch sử), `rating`, `reviewed_at`, `interval_before`, `interval_after`, `ease_before`, `ease_after`. Index `(user_id, reviewed_at)` và `(card_id, reviewed_at)`.
- Ghi trong `FlashcardService.reviewCard`, cùng transaction với cập nhật `flashcard_reviews`.
- Tuỳ chọn: tính streak từ log thay vì từ `last_reviewed`, để sửa cách tính xấp xỉ hiện tại.

* [x] Mỗi lần chấm thẻ sinh đúng 1 dòng log. Test kiểm tra cả 4 mức rating và trường hợp ôn thêm thẻ chưa đến hạn.
* [x] Transaction lỗi thì không có dòng log mồ côi.
* [ ] Thời gian phản hồi của `POST /flashcard/cards/{id}/review` tăng dưới 10 ms (đo 50 lần trên VM thật).

### P2. Dữ liệu sẵn sàng đồng bộ (Đợt C)

- Thêm `updated_at` (cập nhật trong service hoặc bằng trigger) cho `flashcards`, `flashcard_reviews`, `kaiwa_sessions`, kèm index.
- Bảng `deleted_records(user_id, entity, entity_id, deleted_at)`. Mọi thao tác xoá cứng deck, thẻ, bài shelf, phiên kaiwa đều ghi một dòng vào đây.
- Helper phân trang bằng cursor: cursor là base64 của `(updated_at, id)`, `limit` mặc định 100, tối đa 200.

* [ ] Unit test helper cursor: trang đầu, trang giữa, trang cuối, và hai bản ghi cùng `updated_at`.
* [ ] Xoá một deck sinh tombstone cho deck và cho từng thẻ trong deck.
* [ ] Migration chạy trên bản sao DB production dưới 1 phút.

### P3. Hàng đợi ôn chung và deep link ôn tập (Đợt B)

- `GET /flashcard/review/study?limit=` trả thẻ đến hạn của mọi deck, giữ cách sắp ưu tiên của `getStudyCards`.
- Trang `/flashcard/review` dùng lại giao diện trang study.
- Trang study đọc tham số `?mode=due&limit=`. Sau khi đăng nhập quay lại đúng URL ban đầu.

* [x] Mở `/flashcard/review?limit=20` thì ôn được tối đa 20 thẻ đến hạn từ nhiều deck. Chấm thẻ cập nhật lịch như ôn theo từng deck.
* [x] Số thẻ đến hạn trong `GET /flashcard/stats` khớp với số thẻ hàng đợi chung trả về khi không giới hạn.
* [x] Chưa đăng nhập mà mở deep link: đăng nhập xong vào đúng trang ôn.

### P4. Bộ thẻ có sẵn (Đợt B)

- `frontend/public/decks/keigo.csv` (đặt trong frontend vì Vercel chỉ build thư mục đó): tối thiểu 60 mục. Gồm động từ đặc biệt (いらっしゃる, 伺う, 申す, 拝見する, 召し上がる, ご覧になる…) và mẫu (お〜になる, お〜する, 〜させていただく). Mỗi thẻ một chiều chuyển đổi, ví dụ thể thường → 尊敬語.
- `frontend/public/decks/casual.csv`: tối thiểu 40 mục giải mã khẩu ngữ (〜ちゃう, 〜じゃん, っていうか, あいづち…), chỉ dạng chữ.
- Trang deck có nút "Thêm bộ có sẵn": tạo deck và import qua endpoint import hiện có.

* [x] Hai file CSV import thành công, không có dòng lỗi. Test kiểm tra định dạng CSV và không có mục trùng.
* [ ] Bạn đã duyệt nội dung cả hai bộ. Ghi ngày duyệt vào đầu file.
* [x] Bấm "Thêm bộ có sẵn" hai lần không tạo deck trùng.

### P5. Personal access token (Đợt C)

Làm sau khi đã rà soát bảo mật ở mức tối thiểu theo checklist dưới đây.

- Bảng `personal_access_tokens`: `id`, `user_id`, `name`, `token_hash` (SHA-256), `display_prefix` (`nmk_` + 6 ký tự đầu), `scopes text[]`, `last_used_at`, `expires_at` (mặc định 180 ngày), `revoked_at`, `created_at`.
- `PatAuthFilter` chỉ áp dụng cho `/ext/v1/**`. JWT không dùng được ở đó, và PAT không dùng được ở chỗ khác.
- Scope: `read:srs`, `read:shelf`, `read:kaiwa`, `write:profile`.
- Rate limit 120 request/giờ/token, dùng Redis.
- Trang Profile: tạo token (chỉ hiện một lần), xem danh sách, thu hồi. Tối đa 5 token đang hoạt động mỗi user.
- **Chỉ tài khoản `ADMIN` tạo và dùng được token.** Mục này ẩn với tài khoản thường, và API tạo token trả 403. `PatAuthFilter` đọc lại vai trò từ DB ở mỗi request, nên tài khoản bị khoá hoặc mất quyền admin thì token mất hiệu lực ngay. Token chỉ đọc được dữ liệu của chính tài khoản đó và không dùng được cho `/admin/**`.

* [ ] Chỉ lưu hash, so sánh bằng phép so sánh thời gian hằng. Token không xuất hiện trong log (test với log level DEBUG).
* [ ] Token đã thu hồi, hết hạn, hoặc sai scope đều bị 401/403. Mỗi trường hợp có test riêng.
* [ ] Tài khoản thường tạo token bị 403. Token của tài khoản bị khoá hoặc mất quyền admin bị từ chối. Có test cho cả hai.
* [ ] `/ext/v1/**` không bật CORS (chỉ gọi server-to-server). Gọi từ trình duyệt bị chặn.
* [ ] Vượt rate limit trả 429 kèm header `Retry-After`.
* [ ] Hoàn thành các mục bảo mật còn treo liên quan trực tiếp: admin guard, giới hạn upload, CORS, header của Caddy.

### P6. Endpoint `/ext/v1` (Đợt C)

Toàn bộ response bọc trong `ApiResponse`. Endpoint có danh sách thì dùng cursor của P2.

| Endpoint | Scope | Nội dung |
| --- | --- | --- |
| `GET /ext/v1/due` | read:srs | `{totalDue, byDeck: [{deckId, name, due}], reviewUrl}` |
| `GET /ext/v1/weak-items?since=&cursor=&limit=` | read:srs | `[{cardId, kind (word/grammar/kanji/custom), wordId?, grammarId?, front, lapses, accuracy30d, lastRating, updatedAt}]`. `lapses` = số lần Again trong log. `accuracy30d` = tỉ lệ rating ≥ normal trong 30 ngày. Chỉ trả thẻ có lapses ≥ 2 hoặc accuracy30d < 0.7 |
| `GET /ext/v1/shelf?since=&cursor=` | read:shelf | `[{id, title, sourceType, charCount, updatedAt, analysis}]`. `analysis` là `null` cho đến khi làm phân tích coverage (B2) |
| `GET /ext/v1/shelf/{id}/passages?from=&to=` | read:shelf | Đoạn văn theo vị trí ký tự, tối đa 4.000 ký tự mỗi lần |
| `GET /ext/v1/kaiwa/events?since=&cursor=` | read:kaiwa | Giống K11. Chỉ trả sự kiện khi người dùng đang bật consent `kaiwa_events` |
| `PUT /ext/v1/weakness-profile` | write:profile | `[{type: grammar\|vocab\|keigo\|theme, ref, priority 1–5}]`, tối đa 50 mục. Mỗi mục có thể kèm reasons (chuỗi ≤ 200 ký tự) do Shiori sinh, giải thích vì sao mục đó được chọn; Kaiwa có thể hiển thị cho người học. Cách Shiori tính hồ sơ nằm ở luồng F9 của spec Shiori |
| `GET /ext/v1/deleted?since=` | read:srs | Tombstone của P2 |

**Quy tắc gộp hồ sơ lỗ hổng:** mỗi mục trong `weakness_profiles.items` mang `source` (manual/shiori). `PUT` từ Shiori thay toàn bộ mục có `source=shiori` và giữ nguyên mục `manual`. Mục trùng `ref` thì giữ bản `manual`.

- [ ] Mỗi endpoint có test cho: đúng scope, sai scope, và user A không đọc được dữ liệu user B.
- [ ] `weak-items` tính đúng `lapses` và `accuracy30d` trên bộ log giả lập.
- [ ] `shelf` không bao giờ trả nội dung bài đọc. `passages` từ chối đoạn dài hơn 4.000 ký tự.
- [ ] `PUT weakness-profile` giữ các mục `manual` sau khi Shiori ghi đè. Có test.
- [ ] File `docs/EXT_API.md` mô tả mọi endpoint kèm ví dụ `curl`.

## Data model, API và prompt

Mọi thay đổi DB của phần Kaiwa nằm trong một migration Flyway `V36__kaiwa_upgrade.sql` (V34 đã dùng cho nghĩa cộng đồng, V35 cho review log). P2 và P5 ở đợt C có migration riêng. Phần đọc ghi dùng `NamedParameterJdbcTemplate` như các module khác.

**Thay đổi DB**

| Bảng | Thay đổi |
| --- | --- |
| `kaiwa_sessions` | Thêm `client_session_id uuid` (unique theo user, dùng cho idempotent), `scenario_id varchar(64)`, `register varchar(16)`, `stats jsonb`. Ba cột sau chỉ có dữ liệu của `ADMIN` đã bật consent `kaiwa_events`. Cột `targets` để đợt C. Không lưu `summary_json` ở server. Giữ cột `summary` chữ tự do cho các phiên cũ |
| `kaiwa_events` (mới) | `id bigserial`, `session_id` FK `ON DELETE CASCADE`, `user_id`, `kind varchar(16)` CHECK thuộc (error, struggle, target\_used, goal\_done), `payload jsonb` (≤ 2 KB), `created_at`. Index `(user_id, created_at, id)` |
| `weakness_profiles` (mới, để đợt C, không nằm trong V36) | `user_id` PK, `items jsonb` (≤ 50 mục), `source varchar(32)` (manual/shiori), `updated_at` |
| `user_consents` | Không đổi cấu trúc bảng. Thêm kind `kaiwa_events` (version 1) trong code, kèm nội dung consent riêng |

`stats` gồm: `turns`, `hintUses`, `viFallbacks`, `revealTextCount`, `latencyMedianMs`, `latencyMaxMs`, `goalsDone`, `goalsTotal`, `parseFailures`.

**API**

| Endpoint | Thay đổi |
| --- | --- |
| `POST /kaiwa/sessions` | Body mở rộng: các trường mới của phiên và `events[]` (≤ 50). Validate kích thước. Gửi lại cùng `client_session_id` thì trả về phiên đã có, không tạo mới. Rate limit 30 lần/giờ. Không phải `ADMIN` hoặc chưa bật consent `kaiwa_events` thì bỏ qua `events` |
| `GET /kaiwa/weakness-profile` | Trả hồ sơ của chính user. Chưa có thì trả mảng rỗng |
| `PUT /kaiwa/weakness-profile` | User tự sửa hồ sơ (`source=manual`). Shiori ghi qua `/ext/v1` theo P6 |
| `GET /kaiwa/events?since=&cursor=&limit=` | Sự kiện của chính user, sắp theo `(created_at, id)`, `limit` ≤ 200 |

**Schema mỗi lượt AI** (truyền vào `responseSchema`):

```json
{
  "reply": "string — tiếng Nhật, 1–3 câu, kết thúc bằng câu hỏi hoặc lượt nói tiếp",
  "correction": null,
  "correction_shape": {
    "original": "string", "corrected": "string",
    "type": "grammar | vocab | register | naturalness",
    "explanationVi": "string, ≤ 200 ký tự",
    "relatedGrammarId": "number | null", "relatedWord": "string | null"
  },
  "hints": ["ý cần nói (VI)", "từ khoá (JA)", "câu mẫu (JA)"],
  "goalsDone": ["goal id"],
  "targetsUsed": [{ "targetId": "string", "correct": true }]
}
```

`correction` là `null` hoặc một object theo `correction_shape`. Trong code chỉ có một schema: `correction_shape` ở trên chỉ để mô tả.

**Schema tóm tắt cuối phiên**:

```json
{
  "summaryVi": "string, ≤ 120 từ",
  "errors": [{ "original": "", "corrected": "", "type": "", "explanationVi": "" }],
  "newPhrases": [{ "ja": "", "vi": "", "context": "" }],
  "goalsDone": ["goal id"],
  "targetResults": [{ "targetId": "", "status": "used_correct | used_wrong | not_used" }],
  "aizuchiNote": "string | null",
  "tip": "string"
}
```

Giới hạn: `errors` tối đa 5, `newPhrases` tối đa 8.

**Payload sự kiện:**

- `error`: `{turn, original, corrected, type, explanationVi, relatedGrammarId?}`
- `struggle`: `{turn, kind: hint | vi_fallback, hintLevel}`
- `target_used`: `{turn, targetId, correct}`
- `goal_done`: `{turn, goalId}`

**Khung system prompt** (hàm `chatSystem` trong `lib/kaiwa/prompts.ts`, giữ tiếng Việt như hiện tại). Các khối theo thứ tự:

1. Vai trò: bạn đóng vai `aiRole` trong bối cảnh `setting`, người học là `userRole`. Luôn giữ vai, không chuyển sang giảng giải.
2. Mức lịch sự `register` và gợi ý theo level. Nếu là `keigo`: kiểm tra mức lịch sự ở mọi câu của người học, báo loại `register`.
3. Nhiệm vụ `goals` (kèm id). Khi người học hoàn thành một nhiệm vụ thì ghi id vào `goalsDone`.
4. Mục tiêu `targets` (nếu có): tạo cơ hội tự nhiên để người học dùng, không nói thẳng ra là đang kiểm tra.
5. Phong cách nói: "Giáo trình" hoặc "Tự nhiên" (chỉ áp dụng cho `casual`).
6. Sửa lỗi: tối đa một lỗi quan trọng nhất mỗi lượt. Bỏ qua lỗi do nhận dạng giọng nói.
7. Gợi ý: luôn sinh đủ 3 bậc cho lượt kế tiếp của người học.
8. Chỉ trả về JSON đúng schema.

## Thứ tự triển khai và định nghĩa hoàn thành

Chia 4 đợt, mỗi đợt là một PR riêng và deploy riêng. Đợt 0 chỉ có review log và nên làm ngay. Đợt A đã đủ để luyện tình huống công sở có sửa lỗi kính ngữ. Đợt C phụ thuộc vào hồ sơ lỗ hổng từ Shiori.

1. **Đợt 0, khoảng nửa ngày, làm ngay.** P1 (review log). Mỗi ngày chưa có log là một ngày dữ liệu bị mất.
2. **Đợt A, khoảng 2–3 ngày.** K10 (model) → K3 (JSON có cấu trúc) → K1 (kịch bản) → K7 (IndexedDB, tóm tắt, POST mở rộng, migration V36, consent `kaiwa_events`).
3. **Đợt B, khoảng 2–3 ngày.** K5 (TTS, nghe trước) → K4 (gợi ý) → K8 (thêm thẻ) → K9 (deep link Kaiwa) → P3 (hàng đợi ôn chung) → P4 (bộ thẻ có sẵn).
4. **Đợt C, khoảng 3–4 ngày, làm khi Shiori đã đến Phase 3 (\~04/2027).** P2 (sẵn sàng đồng bộ) → P5 (personal access token) → K11 và P6 (`/ext/v1`) → K2 (mục tiêu từ hồ sơ lỗ hổng) → K6 (phản xạ).

**Định nghĩa hoàn thành chung**, áp dụng cho mọi đợt ngoài checklist riêng của từng chức năng:

- [ ] CI xanh: test, lint, type check, build của cả frontend và backend (`.github/workflows/ci.yml`).
- [ ] Logic mới đều có unit test: prompt builder, parse/validate schema, ánh xạ sự kiện, đo độ trễ, cắt lịch sử. Endpoint mới hoặc đã sửa có ít nhất một test mức service, gồm trường hợp vượt giới hạn kích thước và truy cập dữ liệu của user khác.
- [ ] Migration chạy thành công trên bản sao DB production (từ `pg_dump`) trước khi deploy. Có file backup trước lần deploy đợt A.
- [ ] RAM backend lúc rảnh tăng không quá 30 MB so với trước. Ghi số đo `docker stats` trước và sau vào mô tả PR.
- [ ] Kiểm tra thủ trên Chrome và Edge desktop và Chrome Android: một phiên kịch bản công sở và một phiên nói chuyện phiếm, từ lúc chọn đến màn hình kết thúc. Ghi kết quả vào PR.
- [ ] Phiên cũ (chỉ có `summary` chữ tự do) vẫn hiển thị đúng trong lịch sử.
- [ ] Key Gemini và transcript không xuất hiện trong bất kỳ request nào tới backend.
- [ ] Cập nhật `docs/KAIWA.md`: luồng mới, schema, cách thêm kịch bản.
- [ ] Commit không kèm dòng co-author hay "Generated with…".

**Cách giao việc cho agent:** mỗi lần giao một đợt, kèm tài liệu này và `NIHONMUKAE_REPORT.md` làm ngữ cảnh. Agent báo xong bằng cách dán lại các checklist với từng ô đã đánh dấu và bằng chứng ngắn (tên test, số đo, ảnh chụp).

## Ngoài phạm vi và quyết định còn mở

**Ngoài phạm vi spec này**

- Phân tích coverage cho Shelf (B2): trường `analysis` trong `/ext/v1/shelf` để `null` cho đến khi làm B2.
- TTS hoặc LLM phía server, lưu audio.
- Chấm phát âm.
- Sinh truyện theo trình độ và gói chuẩn bị mendan (B4, B9): dùng lại prompt và schema của spec này, nhưng là spec khác.
- Trang admin để sửa kịch bản: sửa thẳng file `scenarios.ts`.
- Webhook hoặc đẩy sự kiện thời gian thực sang Shiori: Shiori tự kéo dữ liệu theo tần suất ở mục Tích hợp Shiori.

**Quyết định còn mở**

- [x] Người dùng khác có dùng được kịch bản công sở và nhập công ty không? Đã chốt: bật cho tất cả, và mọi người tự tạo được kịch bản riêng.
- [x] Model Gemini mặc định: `gemini-helium`, dự phòng `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`. Cả bốn có free tier theo trang giá của Google ngày 25/12/2026.
- [ ] Nội dung 16 kịch bản: agent viết nháp, bạn duyệt lại bối cảnh và nhiệm vụ cho sát thực tế công ty Nhật. Có thể hỏi thêm người quen đang làm ở Nhật.
- [ ] Chế độ "Tự nhiên" có nên cho phép cả tiếng địa phương (ví dụ Kansai) không, nếu nơi bạn sẽ làm việc dùng nhiều?
