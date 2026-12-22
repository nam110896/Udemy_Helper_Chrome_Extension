# Udemy_helper v1.1.0

Chrome Extension · Manifest V3 · Chrome 116+ · Windows/macOS/Linux

A local-first learning assistant for Udemy. Automatically skip optional feedback prompts, select English or Vietnamese captions, advance lectures, record authorized tab video and audio, and organize recordings by course.

**Bản v1.1.0 — hướng dẫn tiếng Việt.** Chỉ ghi nội dung bạn có quyền ghi/lưu. Extension không vượt DRM, paywall hoặc giới hạn truy cập; không tự gửi đánh giá và không tải luồng video gốc.

## Cài đặt nhanh

1. Tải [Udemy_helper_1.1.0.zip](dist/Udemy_helper_1.1.0.zip) từ repository, hoặc chọn Code → Download ZIP.
2. Giải nén vào thư mục cố định.
3. Mở Chrome → `chrome://extensions` → bật Developer mode → Load unpacked.
4. Chọn thư mục **Udemy_helper** chứa trực tiếp `manifest.json`.
5. Pin extension rồi refresh trang học Udemy. Xem [INSTALL.md](INSTALL.md) để cập nhật an toàn từ v1.0.0.

## Tính năng v1.1.0

| Chức năng | Hành vi |
|---|---|
| Auto Next | Phát hiện video ended / completion panel và chuyển đúng một lần theo lecture ID. |
| Auto Skip Survey | Nhận diện câu hỏi xếp hạng tiếng Việt/Anh; ưu tiên Hỏi tôi khi kết thúc khóa học, sau đó Hỏi tôi sau. Không gửi số sao. |
| Hide Subscription | Ẩn marketing tùy chọn hoặc bấm nút dismiss có sẵn; không bỏ paywall. |
| Subtitle Language | **Chỉ English hoặc Vietnamese.** Mặc định English; tự chọn khi mở bài mới hoặc đổi tùy chọn. Không fallback sang ngôn ngữ kia, không tự dịch. |
| Record video + audio | Ghi tab học đang được người dùng kích hoạt, với stream giữ trong offscreen document; tách file theo lecture ID. |
| Mute Playback | Tắt âm thanh ra loa khi ghi nhưng vẫn giữ luồng audio gốc của tab trong MediaRecorder, có thể bật/tắt khi đang ghi. |
| Stop & Save | Chốt bản ghi hiện tại, giải phóng capture và tải file. |
| Course Folder | Mỗi khóa học có thư mục ổn định và bộ đếm riêng, giữ qua phiên Chrome. |
| Clean Cache | Dọn UUID .part tạm do extension tạo, sau khi dừng ghi và các download đang chạy đã kết thúc; nếu có bản ghi lỗi, chỉ bỏ khi xác nhận. |
| Delete Videos | Chỉ xóa MP4/WebM đã hoàn tất, tồn tại, nằm trong Udemy_helper và do chính extension tạo; xác nhận trước khi xóa vĩnh viễn. |
| Open Download Folder | Hiện file gần nhất trong thư mục của nó; nếu chưa có video quản lý được, mở thư mục Downloads mặc định. |

### Mặc định
- Auto Next OFF; Auto Skip Survey ON cho cài mới; Hide Subscription ON.
- Subtitle **English**.
- Mute Playback OFF; Record OFF (phải bật trực tiếp từ popup).
- Các setting cũ được giữ khi update cùng extension ID. Nếu v1.0.0 đã lưu Auto Skip Survey OFF, cần bật lại thủ công.

## Ghi video im lặng mà vẫn có audio

1. Giữ âm lượng của player Udemy ở mức bình thường; **không mute video/tab tại nguồn**.
2. Mở popup, bật Mute Playback.
3. Bật Record video + audio khi tab bài học đang active và video đã tải.
4. Badge REC báo đang ghi. Extension tạo một GainNode riêng cho monitor audio, đặt gain = 0 khi Mute Playback bật. MediaRecorder vẫn nhận MediaStream gốc.
5. Bật/tắt Mute Playback trong khi ghi không khởi động lại recorder, không cắt file.
6. Stop & Save, chờ hoàn thành download rồi kiểm tra hình/tiếng của file.

Chrome không phát âm thanh tab ra loa khi tabCapture nhận stream; extension có thể kết nối luồng này đến AudioContext destination để nghe lại. GainNode chỉ điều chỉnh nhánh nghe loa, không chỉnh luồng record.

## Phụ đề
Menu popup có đúng **English** và **Vietnamese**. Extension tìm phụ đề đúng ngôn ngữ trong menu captions của player hoặc native text tracks. Nếu không có loại phụ đề đó, popup báo không tìm thấy và giữ trạng thái hiện có. Không dịch phụ đề hoặc chuyển sang ngôn ngữ khác. Nếu player thay đổi DOM hoặc track không nhận diện được, chọn thủ công. Phụ đề hiển thị trên chính tab sẽ xuất hiện trong file ghi hình.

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

MP4 là lựa chọn đầu tiên nếu encoder hỗ trợ, nếu không WebM. Tệp luôn dùng phần mở rộng tương ứng MIME thực tế. Đây là ghi toàn bộ tab, không tải video chất lượng nguồn, không ghi mic/camera.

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
Kết quả build: 15/15 contract tests đạt, kiểm tra syntax các file .js và parse manifest. Fixtures mô phỏng Chrome/MediaRecorder/OPFS, menu caption, popup survey tiếng Việt, quyền xóa file, mute, course sequence, WebM fallback, nhanh đổi bài. Không có Chrome/ Udemy end-to-end thực trong môi trường build.

### Test thực tế cần thực hiện sau cài
- Video ngắn được phép ghi: record 10 giây, bật Mute Playback 10 giây, tắt Mute Playback 10 giây, Stop & Save; kiểm tra 3 khoảng đều có tiếng trong file.
- Gặp popup hỏi rating tiếng Việt: Auto Skip Survey ON; kiểm tra ưu tiên Hỏi tôi khi kết thúc khóa học, không gửi sao.
- Chọn English và Vietnamese lần lượt, kiểm tra bài có/không có đúng ngôn ngữ; khi thiếu Vietnamese không tự chọn English.
- Chuyển bài liên tục và đổi khóa học: đúng folder, đúng số, đúng file trước/sau.
- Kiểm tra Chrome Downloads và audio/visual sync MP4 hoặc WebM.
- Test Clean Cache khi đang ghi (bị khóa), khi đã Stop & Save; video tải xong vẫn còn.
- Test Delete Videos trước bằng clip thử ngắn: Hủy không xóa, xác nhận chỉ xóa clip trong danh sách extension quản lý.
- Mở extension từ tab không phải Udemy, kiểm tra báo trạng thái; chuyển tab đang ghi sang site khác hoặc đóng tab sẽ tự Stop & Save.

## Giới hạn
DOM Udemy có nhiều layout/ngôn ngữ; selectors cần kiểm thử trên tài khoản thật. Popup marketing không có nút dismiss hoặc rating không nhận diện được phải đóng thủ công. Nếu video đã dừng hoặc người dùng đã pause từ lâu, extension không tự phát lại. Window/tab capture có thể bị Chrome hoặc chính sách nội dung chặn; không vượt bảo vệ. Chrome có thể suspend AudioContext, hoặc encoder MP4 không hoạt động tùy máy. Bản ghi cần được chốt trước khi đóng Chrome/reload extension. OPFS tạm chưa có automatic crash recovery; dọn cache sẽ xóa orphan. Chuyển bài SPA không bảo đảm frame-accurate; bản ghi có thể chứa vài frame chuyển cảnh hoặc thiếu phần đầu. Không bảo đảm auto-next không xung đột với autoplay native; tắt Auto Next hoặc built-in autoplay nếu thấy bỏ qua bài. Chỉ ghi một tab cùng lúc.

## Debug
`chrome://extensions` → Udemy_helper → Errors / Inspect service worker; DevTools Console của Udemy; Inspect views của offscreen document. Stop & Save trước khi reload extension. Refresh tab Udemy sau reload.

Tài liệu: [Chrome tabCapture](https://developer.chrome.com/docs/extensions/reference/api/tabCapture), [offscreen](https://developer.chrome.com/docs/extensions/reference/api/offscreen), [downloads](https://developer.chrome.com/docs/extensions/reference/api/downloads).
