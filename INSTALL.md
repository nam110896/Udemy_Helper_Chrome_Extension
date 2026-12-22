# Cài đặt Udemy_helper 1.1.0

## A. Cài mới (không cần Python, Node hay dòng lệnh)
1. Tải file `dist/Udemy_helper_1.1.0.zip` trong repo (bấm Download raw file), hoặc tải ZIP của toàn bộ repo bằng nút Code → Download ZIP.
2. Giải nén. Không load trực tiếp file ZIP.
3. Mở Chrome 116+ → địa chỉ `chrome://extensions/`.
4. Bật Developer mode → Load unpacked.
5. Chọn **thư mục Udemy_helper có manifest.json**. Với toàn repo, chọn thư mục con Udemy_helper; với ZIP cài đặt, chọn thư mục Udemy_helper sau giải nén.
6. Pin biểu tượng extension. Refresh trang Udemy đang mở.
7. Mở video khóa học, bật Auto Next/Auto Skip Survey theo nhu cầu. Chọn **English** hoặc **Vietnamese**.
8. Để ghi mà không phát tiếng: giữ âm lượng video bình thường, bật **Mute Playback**, rồi bật Record. Stop & Save và kiểm tra file.

## B. Cập nhật v1.0.0 (giữ ID và setting)
1. Stop & Save và chờ từng file download hoàn thành; nếu file lỗi, retry trước khi update. Sao lưu những video đã lưu nếu cần.
2. Ở chrome://extensions, kiểm tra thư mục gốc đã load của v1.0.0 (Details/Inspect tùy Chrome).
3. Giải nén gói v1.1.0; **chép nội dung vào đúng thư mục v1.0.0 hiện có**, ghi đè các file code cùng tên. Không Remove extension và Load unpacked ở thư mục khác nếu muốn giữ ID.
4. Click Reload trên thẻ Udemy_helper ở chrome://extensions. Phiên bản phải hiện 1.1.0.
5. Refresh các tab Udemy. Bật Auto Skip Survey nếu bản cũ đã lưu OFF.
6. Bộ đếm mới theo từng khóa học bắt đầu từ 1. Video v1.0.0 không tự di chuyển hoặc xóa; nếu Chrome còn lịch sử tải và extension ID không đổi, Storage Management có thể nhận diện chúng.

## C. Gỡ cài đặt
Stop & Save trước, đợi hết download; Remove extension trong chrome://extensions. Video đã tải nằm trong Downloads, không tự xóa theo extension. Cache tạm có thể mất khi Remove.

## D. Kiểm tra lỗi
- Không thấy file manifest: chọn đúng thư mục đã giải nén.
- Không capture: mở tab bài học đang active, phát video để tải metadata, click extension trên tab đó. Reload Udemy nếu vừa cài.
- Không có Vietnamese: chọn English thủ công nếu muốn; extension không tự fallback.
- Tắt tiếng nhưng file không có tiếng: kiểm tra volume Udemy/tab chưa mute; test Mute Playback trên clip ngắn.
- Nút Clean Cache/Delete Videos bị khóa: Stop & Save, đợi download xong. Kiểm tra popup lỗi và Chrome Downloads.
