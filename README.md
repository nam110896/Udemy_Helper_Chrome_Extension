# Udemy_helper v1.5.0 (security review candidate)

**Máy cấu hình thấp** — [Udemy_helper Lite 1.6.0](Udemy_helper_Lite/README.md) · [ZIP kiểm định](dist/Udemy_helper_Lite_1.6.0-review.zip). Bản riêng, không chạy đồng thời với bản đầy đủ. Chưa có kết quả Defender.


Chrome Extension · Manifest V3 · Chrome 116+ · Windows/macOS/Linux

A local-first learning assistant for Udemy. Automatically skip optional feedback prompts and non-video course items, select English or Vietnamese captions, advance lectures, record authorized tab video and audio, and organize recordings by course.

**Bản v1.5.0 — ứng viên kiểm định bảo mật.** Chỉ ghi nội dung bạn có quyền ghi/lưu. Extension không vượt DRM, paywall hoặc giới hạn truy cập; không tự gửi đánh giá và chỉ yêu cầu tải trực tiếp qua nút tải có sẵn trên Udemy.

> **Cảnh báo bảo mật (22/12/2026):** Windows Defender đã báo `Trojan:Script/Ulthar.A!ml` trên `background.js` bên trong ZIP v1.2.0, trước đó có báo `Trojan:Script/Wacatac.H!ml`. Chưa có kết luận phân tích của Microsoft. Không cài/chạy bản bị cảnh báo hoặc bỏ qua bảo vệ. Bản v1.5.0 kế thừa v1.2.1 gia cố giới hạn luồng download, kiểm tra nguồn message và CSP; chỉ là ứng viên để kiểm định, chưa được xác nhận sạch bởi antivirus. Xem [SECURITY.md](SECURITY.md). Các hướng dẫn cài dưới đây chỉ áp dụng sau khi kiểm định đã hoàn tất.

## Video, âm thanh và lời thoại

- **Tải video Udemy** tìm lệnh tải bài được bật trong Cài đặt của player. Nếu không tìm thấy, kiểm tra trực tiếp menu bánh răng. Nút này không lấy cookie, token hoặc giải mã nội dung. Tệp và tên do Udemy/Chrome quản lý. Bấm thêm **Xuất TXT / SRT** để lấy lời thoại.
- **Record video + audio** ghi toàn tab theo thời gian thực khi bạn có quyền lưu. Khi chốt một đoạn, extension giữ tên cơ sở của video và xếp tải thêm TXT, SRT nếu đọc được. Ví dụ `1.Introduction.mp4`, `1.Introduction.en.txt`, `1.Introduction.en.srt`. MP4 có thể chuyển thành WebM tùy codec. Âm thanh nằm trong video. Không xuất MP3 riêng.
- **Xuất TXT / SRT** dùng ID bài làm tiền tố khi xuất độc lập. Ưu tiên track HTML5 theo English/Vietnamese. Nếu không đọc được track, mở Bản chép lời (Transcript) và chọn đúng ngôn ngữ trong Udemy. Hậu tố `.panel` chỉ nội dung từ bảng, không đảm bảo ngôn ngữ giống popup. Khi xuất thủ công, extension thử cuộn bảng rồi khôi phục vị trí cũ. Trong khi ghi, mỗi 5 giây chỉ đọc phần có sẵn, không cuộn bảng. Bảng ảo hóa hoặc track tải dần có thể thiếu câu. Có giới hạn 15.000 dòng và khoảng 1,5 triệu ký tự mỗi lần ghép.
- Không tạo transcript từ âm thanh. Nếu không có dữ liệu, video vẫn lưu bình thường. Nếu thiếu mốc bắt đầu, chỉ có TXT. Khi bảng chỉ cho thời gian bắt đầu, thời gian kết thúc dùng câu tiếp theo hoặc 3 giây cho câu cuối. SRT theo thời gian video gốc, có thể lệch bản ghi bắt đầu giữa bài, tua hoặc phát 2×. Delete Videos không xóa TXT/SRT.
- Test sau kiểm định với một bài được bật tải và một bài không có nút tải, thử xuất bảng cuộn, bài thiếu thời gian, đoạn ghi ngắn và đổi bài. Kiểm tra âm thanh, tên và thời lượng trong Downloads.

### Tham khảo mã nguồn

Đọc [Udemy.py](https://github.com/Puyodead1/udemy-downloader/blob/581901c76dcdbf6f30a1cfc85cd308216127d0a5/udemy_downloader/Udemy.py), [vtt_to_srt.py](https://github.com/Puyodead1/udemy-downloader/blob/581901c76dcdbf6f30a1cfc85cd308216127d0a5/udemy_downloader/vtt_to_srt.py) và [udemy-extractor.ts](https://github.com/pras-ops/udemy-transcript-extractor/blob/79e827eecf33198c9527bf765c4914d96de3db35/src/lib/udemy-extractor.ts). Bản này xử lý bằng JavaScript cục bộ, không chạy Python hay các chương trình ngoài trình duyệt.

## Cài đặt nhanh (sau kiểm định)

1. Sau khi gói cài đặt đã được xác minh an toàn, tải gói chính thức đã được kiểm định. Không dùng gói review để cài đặt khi chưa có kết quả.
2. Giải nén vào thư mục cố định.
3. Mở Chrome → `chrome://extensions` → bật Developer mode → Load unpacked.
4. Chọn thư mục **Udemy_helper** chứa trực tiếp `manifest.json`.
5. Pin extension rồi refresh trang học Udemy. Xem [INSTALL.md](INSTALL.md) để cập nhật an toàn từ v1.0.0 hoặc v1.1.0.

## Tính năng v1.5.0

| Chức năng | Hành vi |
|---|---|
| Auto Next | Phát hiện video ended / completion panel và chuyển đúng một lần theo lecture ID. |
| Auto Skip Survey | Nhận diện câu hỏi xếp hạng tiếng Việt/Anh; ưu tiên Hỏi tôi khi kết thúc khóa học, sau đó Hỏi tôi sau. Không gửi số sao. |
| Auto Skip Non-Video | Bỏ qua quiz, assignment, bài tập lập trình và bài đọc/tài liệu độc lập được nhận diện, ưu tiên nút Bỏ qua của Udemy. Không nộp bài, trả lời câu hỏi hay tự đánh dấu hoàn thành. |
| Lab Workspace | Sau khi chốt bản ghi: đóng X rồi Next hoặc tự kết thúc workspace nếu người dùng xác nhận nguy cơ mất dữ liệu. |
| Video-only Sidebar | Ẩn dòng Quiz, Assignment, tài liệu độc lập nhận diện chắc chắn; giữ video có tài liệu đính kèm và Lab có thể có video. |
| Auto Highest Quality | Tìm và chọn độ phân giải cao nhất có sẵn (ví dụ 1080p hoặc 720p); nếu không nhận diện được, giữ chất lượng hiện tại và báo trạng thái. |
| Hide Subscription | Ẩn marketing tùy chọn hoặc bấm nút dismiss có sẵn; không bỏ paywall. |
| Subtitle Language | **Chỉ English hoặc Vietnamese.** Mặc định English; tự chọn khi mở bài mới hoặc đổi tùy chọn. Không fallback sang ngôn ngữ kia, không tự dịch. |
| Record video + audio | Ghi tab học đang được người dùng kích hoạt, với stream giữ trong offscreen document; tách file theo lecture ID. |
| Mute Playback | Tắt âm thanh ra loa khi ghi nhưng vẫn giữ luồng audio gốc của tab trong MediaRecorder, có thể bật/tắt khi đang ghi. |
| Pause / Resume | Đồng bộ trạng thái video: pause recorder khi video pause, ghi tiếp cùng file khi phát lại. |
| Recording Recovery | Nếu recorder hoặc luồng ghi bị gián đoạn giữa bài, lưu phần có dữ liệu và thử khôi phục; không tăng số bài khi ghi lại cùng video. |
| Stop & Save | Chốt bản ghi hiện tại, giải phóng capture và tải file. |
| Course Folder | Mỗi khóa học có thư mục ổn định và bộ đếm riêng, giữ qua phiên Chrome. |
| Clean Cache | Dọn UUID .part tạm do extension tạo, sau khi dừng ghi và các download đang chạy đã kết thúc; nếu có bản ghi lỗi, chỉ bỏ khi xác nhận. |
| Delete Videos | Chỉ xóa MP4/WebM đã hoàn tất, tồn tại, nằm trong Udemy_helper và do chính extension tạo; xác nhận trước khi xóa vĩnh viễn. |
| Open Download Folder | Hiện file gần nhất trong thư mục của nó; nếu chưa có video quản lý được, mở thư mục Downloads mặc định. |

### Mặc định
- Auto Next OFF; **Auto Skip Non-Video ON**; Video-only Sidebar ON; Auto Highest Quality luôn bật; Auto Skip Survey ON cho cài mới; Hide Subscription ON.
- Subtitle **English**.
- Mute Playback OFF; Record OFF (phải bật trực tiếp từ popup).
- Các setting cũ được giữ khi update cùng extension ID. Nếu v1.0.0 đã lưu Auto Skip Survey OFF, cần bật lại thủ công.

## Video-only mode: Auto Skip Non-Video

Bật **Auto Skip Non-Video** để tự động chuyển qua Quiz, Assignment, bài tập lập trình hoặc tài liệu/bài đọc độc lập. Chức năng này hoạt động riêng với Auto Next. Nếu muốn học liên tục chỉ các video, bật cả **Auto Next** và **Auto Skip Non-Video**.

- Ưu tiên nút **Bỏ qua trắc nghiệm**, **Skip quiz**, **Bỏ qua bài tập**, **Skip assignment** hoặc nút bỏ qua tài liệu tương ứng.
- Nếu không có nút bỏ qua thì tìm nút điều hướng bài học kế tiếp hoặc link curriculum kế tiếp đã hiển thị và cùng khóa học.
- Không click Bắt đầu làm trắc nghiệm, Submit, Mark Complete, generic Next bên trong câu hỏi/assignment. Không vượt bài bắt buộc hoặc khóa truy cập.
- Không coi việc video tải chậm là bài đọc; nhận diện bằng route hoặc dấu hiệu DOM rõ ràng. Video có resources đính kèm vẫn được giữ nguyên.
- Khi đang Record, chốt file bài video trước; chờ bài video tiếp theo sẵn sàng mới ghi. Các trang không-video được nhận diện không làm tăng số thứ tự.
- Bảo vệ chống click lặp theo từng item, kể cả nhiều quiz/assignment liên tiếp. Nếu không tìm được điều hướng an toàn, popup báo chờ và bạn có thể chuyển bài thủ công.

## Lab có video hướng dẫn

Không bỏ qua toàn bộ Lab: video HTML5 truy cập được trong trang học vẫn được ghi như video bài giảng, kể cả nhiều video trong cùng một URL. Bật Auto Next và chọn **Lab Workspace**:

- **Đóng X rồi Next (mặc định):** khi hộp thoại thoát workspace được nhận diện (tiếng Việt/Anh), tạm dừng ghi ngay. Nếu video thực sự đã kết thúc, chốt file, đưa vào hàng đợi tải và chỉ sau xác nhận thành công mới đóng X (hoặc Hủy) rồi chọn nút bài kế tiếp/link curriculum rõ ràng. Record vẫn bật, sẵn sàng bài sau.
- **Kết thúc workspace rồi Next:** chỉ bật sau khi xác nhận rõ ràng nguy cơ mất công việc chưa lưu trong Lab. Khi video đã kết thúc và file đã chốt, ưu tiên nút “Kết thúc workspace và thoát”; nếu không tìm thấy nút chính xác thì dùng X/Hủy. Nếu Udemy tự chuyển bài, không click thêm.
- **Trường hợp bảng trắng / mất player:** chỉ thực hiện khi có hộp thoại workspace nhận diện rõ, trước đó đã thấy video thực và player không còn sẵn sàng liên tục ít nhất 3 giây. Sau khi chốt file ghi dang dở, đánh dấu `(chưa hoàn chỉnh)`, bấm X/Hủy (kể cả mode kết thúc workspace) rồi Next. Không nhầm video đang pause/tải chậm hoặc trang trắng không rõ nguyên nhân với kết thúc bài.
- Khi video đang dừng giữa bài hoặc còn phát, chỉ đóng cảnh báo an toàn và tiếp tục theo dõi video cũ, không tự kết thúc workspace hay nhảy bài. Nếu không tìm được điều hướng an toàn, cảnh báo quay lại, hoặc chốt file thất bại, extension dừng click và báo trạng thái.
- **Xử lý thủ công:** không tự click hộp thoại. Việc ghi vẫn tạm dừng lúc cảnh báo che player. Không tự chọn đáp án, nộp bài hoặc vượt yêu cầu bắt buộc.

Chốt file nghĩa là đóng MediaRecorder/OPFS và xếp file vào hàng đợi download; không đợi tải xong toàn bộ nếu dữ liệu đã được lưu tạm an toàn. Nếu lỗi download, xử lý Retry trong popup. Những giây trước khi phát hiện cảnh báo có thể vẫn xuất hiện trong bản ghi; không bảo đảm frame-accurate. Nếu Lab mở URL riêng ngoài course page hoặc iframe khác origin, chưa hỗ trợ tự nhận diện điều hướng ở đó.

## Auto Highest Quality, pause và khôi phục ghi hình

- Mỗi bài mới, extension tìm menu Settings/Quality, chọn mức cao nhất thực sự xuất hiện, không chọn Auto. Nếu chỉ có 720p thì chọn 720p; có 1080p thì chọn 1080p. Không chỉnh sửa URL hoặc luồng video để ép chất lượng không có sẵn.
- Trạng thái chất lượng trong popup phản ánh việc tìm và chọn menu, không phải kiểm chứng bitrate hay độ phân giải stream sau thích ứng mạng. Chờ menu một thời gian có giới hạn trước khi bắt đầu ghi; vài giây đầu có thể chưa được ghi nếu player đã phát ngay. Có thể pause ở đầu bài, bật Record rồi Play khi chất lượng đã được chọn.
- Video pause (kể cả khi người dùng tạm dừng), recorder pause; video play thì ghi tiếp cùng file. Không tự chạy video user đã pause để cố ghi cho xong.
- Nếu recorder bất ngờ lỗi, giữ đoạn đã ghi có dữ liệu, thử ghi phần còn lại của cùng video tối đa ba lần; nếu tab capture mất, thử kết nối lại khi cùng video chưa kết thúc. Chrome có thể yêu cầu bấm extension lại để cấp phép; popup báo rõ khi cần bật Record lại.
- Ví dụ đoạn đầu bị gián đoạn: `1.Introduction (chưa hoàn chỉnh).mp4`, sau đó `1.Introduction (phần 2).mp4`. Không giả vờ file từng phần đã đủ nội dung, không tự nối MP4/WebM thô; dữ liệu nằm trong khoảng lỗi có thể bị mất. File đã lỗi phần chốt hoặc mất Chrome đột ngột có thể không phát được.
- Stop & Save chủ động, video ended hoặc đổi bài sẽ không tiếp tục thử khôi phục bài đã kết thúc. Không tự ghi lại từ đầu; tiếp tục từ thời điểm video đang phát nếu luồng cho phép.

## Ghi video im lặng mà vẫn có audio

1. Giữ âm lượng của player Udemy ở mức bình thường; **không mute video/tab tại nguồn**.
2. Mở popup, bật Mute Playback.
3. Bật Record video + audio khi tab bài học đang active và video đã tải.
4. Badge REC báo đang ghi. Extension tạo một GainNode riêng cho monitor audio, đặt gain = 0 khi Mute Playback bật. MediaRecorder vẫn nhận MediaStream gốc.
5. Bật/tắt Mute Playback trong khi ghi không khởi động lại recorder, không cắt file.
6. Stop & Save, chờ hoàn thành download rồi kiểm tra hình/tiếng của file.

Chrome không phát âm thanh tab ra loa khi tabCapture nhận stream; extension có thể kết nối luồng này đến AudioContext destination để nghe lại. GainNode chỉ điều chỉnh nhánh nghe loa, không chỉnh luồng record.

## Phụ đề trong v1.5.0

Extension xử lý menu chất lượng trước phụ đề, cả trong Lab. Sau khi chọn, extension kiểm tra lại bảng còn hiện, thử nút điều khiển và Escape. Nếu bảng vẫn che video, extension dùng CSS ẩn tạm bảng đã nhận diện. Di chuột về nút CC hoặc Cài đặt để mở lại. Thao tác của người dùng và chuyển bài hủy lần đóng đang chờ. Cần kiểm tra thêm trên Udemy Business thực tế.

Chọn **English** (mặc định) hoặc **Vietnamese** trong popup. Ngôn ngữ giao diện Udemy có thể khác ngôn ngữ phụ đề. Extension nhận diện nhãn, mã và biến thể như Tiếng Anh [Tự động], English (UK) [Auto], en-US, Tiếng Việt, Vietnamese, Vietnameses và vi-VN. Bỏ qua khác biệt về dấu, hoa thường và một số ký tự ẩn.

- Ưu tiên giữ bản cùng ngôn ngữ đã chọn sẵn. Khi có nhiều bản khác nhau thì ưu tiên bản không gắn nhãn tự động.
- Nếu danh sách ổn định và không có ngôn ngữ đã chọn, dùng Tắt/Off. Quy tắc giống nhau cho cả hai ngôn ngữ, không tự chuyển sang ngôn ngữ kia. Khi chỉ có phụ đề HTML5, chỉ tác động tới captions/subtitles.
- Nếu người học nhấn chọn trong menu player, giữ thay đổi đó đến hết video. Đổi ngôn ngữ trong popup sẽ áp dụng lựa chọn mới. Video kế tiếp dùng cấu hình popup.
- Khi nhãn mâu thuẫn hoặc không nhận diện được menu, popup báo chưa xác minh. Có thể cần chọn thủ công. Trạng thái chọn trong menu phản ánh thao tác gửi đến player, không xác nhận được từng dòng phụ đề thực tế.
- Kiểm tra giao diện Udemy tiếng Anh và tiếng Việt với menu cuộn, trường hợp thiếu từng ngôn ngữ, đổi thủ công, đổi popup, chuyển bài và track tải chậm. Các bài kiểm thử chạy trên DOM mô phỏng.

## Thư mục lưu
```
Downloads/
└── Udemy_helper/
    ├── Python Bootcamp/
    │   ├── 1.Introduction.mp4
    │   └── 2.Cài đặt Python.mp4
    └── Machine Learning/
        ├── 1.Introduction.mp4
        └── 2.Linear Regression.webm
```
Tên khóa học lấy từ header được nhận diện; fallback là URL course slug. Tên thư mục được cố định ở lần ghi đầu theo course ID; nếu tên trùng, thêm hậu tố. Tên video giữ dấu tiếng Việt, khoảng trắng và chữ hoa; loại ký tự Windows cấm. Nếu không lấy được tên bài, dùng `1.mp4`. Bộ đếm tăng theo khóa học; không reset khi Clean Cache hoặc Delete Videos. Chrome tự thêm hậu tố tránh ghi đè file cũ. Số có thể nhảy nếu đoạn không có dữ liệu hoặc encoder lỗi.

MP4 là lựa chọn đầu tiên nếu encoder hỗ trợ, nếu không WebM. Tệp luôn dùng phần mở rộng tương ứng MIME thực tế. Đây là ghi toàn bộ tab ở độ phân giải capture thực tế (không nhất thiết bằng mức chất lượng nguồn đã chọn), không tải video chất lượng nguồn, không ghi mic/camera.

## Quản lý dung lượng
Storage Management tính số lượng và dung lượng video hoàn tất do extension này tạo, còn tồn tại trong Chrome Downloads history, có đường dẫn chứa Udemy_helper. Giữ nguyên extension ID khi cập nhật để tìm thấy video v1.0.0. Dung lượng có thể chậm cập nhật nếu xóa/move file bằng Explorer; Chrome có kiểm tra tồn tại không tức thì.

- **Clean Cache**: không xóa video đã tải. Dọn file tạm .part thuộc recorder; báo rõ nếu bỏ bản ghi lỗi chưa tải được, không thể retry sau khi xóa. Phải Stop & Save và đợi download đang chạy. Xóa cache cũng bỏ dữ liệu tạm có thể khôi phục thủ công.
- **Delete Videos**: xác nhận số file và dung lượng rồi xóa đúng các ID được hiển thị lúc xác nhận. Không xóa file từ extension khác, file ngoài thư mục chỉ định, file đang ghi/download hoặc file không tồn tại. Không thể hoàn tác. Mở thư mục để xem trước khi xóa.
- Không quét toàn bộ ổ đĩa. Video được di chuyển hoặc mất Chrome download history có thể không còn xuất hiện trong thống kê; quản lý thủ công bằng File Explorer.

## Kiến trúc
```
Popup ──> background service worker ──> chrome.tabCapture stream ID
Content script ──> background ──> offscreen media recorder
Offscreen stream ──> MediaRecorder ──> OPFS .part ──> Downloads
        └─────────> AudioContext GainNode ──> loa (mute được)
```

- `manifest.json`: Manifest V3, Chrome 116+, phạm vi udemy.com.
- `content.js` / `styles.css`: DOM automation, survey, subtitle UI, detect SPA/new lesson.
- `shared.js`: validate route/setting, naming, subtitle/survey classifier.
- `background.js`: điều phối trạng thái, sequence per course, downloads và kiểm tra quyền xóa.
- `offscreen.html/js`: giữ stream, encode chunks vào OPFS, tách file, monitor audio, cleanup.
- `popup.html/css/js`: UI và confirmation.
- `tests/*.cjs`: test không phụ thuộc npm.

Permissions: activeTab, storage, tabCapture, offscreen, downloads và host https://*.udemy.com/*. Không cần FFmpeg, Python, Node (trừ khi chạy test), API key, server, mic/camera hoặc quyền all_urls.

## Kiểm thử
Chạy ở thư mục extension (cần Node.js 20+):
```sh
node --test tests/*.cjs
```
Kết quả build: 73/73 contract tests đạt, kiểm tra syntax các file .js và parse manifest. Fixtures mô phỏng Chrome/MediaRecorder/OPFS, menu caption, popup survey tiếng Việt, skip quiz/assignment/tài liệu và bộ đếm chỉ video, quyền xóa file, mute, course sequence, WebM fallback, nhanh đổi bài, highest quality 720p/1080p, sidebar, Lab tutorial/cảnh báo workspace, pause-resume, lỗi encoder/stream và thử reconnect, giới hạn download cục bộ, kiểm tra quyền sở hữu download và chặn lệnh capture trực tiếp từ content script, xác nhận kết thúc workspace, chốt file trước Next, mất player và lỗi chốt file. Không có Chrome/ Udemy end-to-end thực trong môi trường build.

### Test thực tế cần thực hiện sau cài
- Video ngắn được phép ghi: record 10 giây, bật Mute Playback 10 giây, tắt Mute Playback 10 giây, Stop & Save; kiểm tra 3 khoảng đều có tiếng trong file.
- Gặp popup hỏi rating tiếng Việt: Auto Skip Survey ON; kiểm tra ưu tiên Hỏi tôi khi kết thúc khóa học, không gửi sao.
- Chọn English và Vietnamese lần lượt, kiểm tra bài có/không có đúng ngôn ngữ; khi thiếu Vietnamese không tự chọn English.
- Test Auto Skip Non-Video trên quiz tiếng Việt, assignment và bài đọc độc lập; xác nhận clip kế tiếp bắt đầu ghi, không tạo file cho các trang nhận diện không-video. Tắt toggle để kiểm tra vẫn mở quiz thủ công.
- Mở khóa có 720p và khóa có 1080p; kiểm tra menu player chọn mức cao nhất và popup hiển thị trạng thái phù hợp.
- Record 10 giây, pause video 10 giây rồi play thêm 10 giây: badge PAU khi dừng, file không chứa thời gian pause; chỉ một số bài.
- Mở Lab có video: test popup workspace khi video đang pause giữa bài (chỉ đóng X, không nhảy), lúc video đã hết (chốt rồi đóng X và Next), mất player trên 3 giây (chốt partial), lỗi chốt file (không Next). Chỉ test chế độ kết thúc workspace trên Lab thử nghiệm không có công việc cần giữ, sau xác nhận nguy cơ mất dữ liệu.
- Ngắt luồng capture khi thử nghiệm clip ngắn, kiểm tra đoạn đã lưu, badge TRY hoặc yêu cầu bật Record lại nếu Chrome từ chối; không tự nhảy bài.
- Chuyển bài liên tục và đổi khóa học: đúng folder, đúng số, đúng file trước/sau.
- Kiểm tra Chrome Downloads và audio/visual sync MP4 hoặc WebM.
- Test Clean Cache khi đang ghi (bị khóa), khi đã Stop & Save; video tải xong vẫn còn.
- Test Delete Videos trước bằng clip thử ngắn: Hủy không xóa, xác nhận chỉ xóa clip trong danh sách extension quản lý.
- Mở extension từ tab không phải Udemy, kiểm tra báo trạng thái; chuyển tab đang ghi sang site khác hoặc đóng tab sẽ tự Stop & Save.

## Giới hạn
DOM Udemy có nhiều layout/ngôn ngữ; selectors cần kiểm thử trên tài khoản thật. Bài đọc không có dấu hiệu nhận diện rõ hoặc bài bắt buộc/không có nút chuyển hợp lệ sẽ được giữ để người dùng xử lý; extension không vượt giới hạn. Popup marketing không có nút dismiss hoặc rating không nhận diện được phải đóng thủ công. Nếu video đã dừng hoặc người dùng đã pause từ lâu, extension không tự phát lại. Window/tab capture có thể bị Chrome hoặc chính sách nội dung chặn; không vượt bảo vệ. Chrome có thể suspend AudioContext, hoặc encoder MP4 không hoạt động tùy máy. Bản ghi cần được chốt trước khi đóng Chrome/reload extension. OPFS tạm chưa có automatic crash recovery; dọn cache sẽ xóa orphan. Chuyển bài SPA không bảo đảm frame-accurate; bản ghi có thể chứa vài frame chuyển cảnh hoặc thiếu phần đầu. Không bảo đảm auto-next không xung đột với autoplay native; tắt Auto Next hoặc built-in autoplay nếu thấy bỏ qua bài. Chỉ ghi một tab cùng lúc.

## Debug
`chrome://extensions` → Udemy_helper → Errors / Inspect service worker; DevTools Console của Udemy; Inspect views của offscreen document. Stop & Save trước khi reload extension. Refresh tab Udemy sau reload.

Tài liệu: [Chrome tabCapture](https://developer.chrome.com/docs/extensions/reference/api/tabCapture), [offscreen](https://developer.chrome.com/docs/extensions/reference/api/offscreen), [downloads](https://developer.chrome.com/docs/extensions/reference/api/downloads).
