# Cài đặt Udemy_helper 1.5.0 (chỉ sau kiểm định)

**Tạm dừng cài đặt:** xem [SECURITY.md](SECURITY.md) về cảnh báo Defender trên bản 1.2.0. Bản 1.5.0 là ứng viên kiểm định; chưa được xác nhận an toàn bằng Defender thực tế. Không bỏ qua cảnh báo antivirus.

## A. Cài mới (không cần Python, Node hay dòng lệnh)
1. Chỉ tải gói cài đặt chính thức khi đã được kiểm định. Không dùng ZIP đang bị cảnh báo hoặc gói review chưa xác minh.
2. Giải nén. Không load trực tiếp file ZIP.
3. Mở Chrome 116+ → địa chỉ `chrome://extensions/`.
4. Bật Developer mode → Load unpacked.
5. Chọn **thư mục Udemy_helper có manifest.json**. Với toàn repo, chọn thư mục con Udemy_helper; với ZIP cài đặt, chọn thư mục Udemy_helper sau giải nén.
6. Pin biểu tượng extension. Refresh trang Udemy đang mở.
7. Mở video khóa học, bật Auto Next / Auto Skip Non-Video / Video-only Sidebar / Auto Skip Survey theo nhu cầu. Chọn **English** hoặc **Vietnamese**.
8. Để ghi mà không phát tiếng: giữ âm lượng video bình thường, bật **Mute Playback**, rồi bật Record. Stop & Save và kiểm tra file.

## B. Cập nhật v1.0.0/v1.1.0 (giữ ID và setting)
1. Stop & Save và chờ từng file download hoàn thành; nếu file lỗi, retry trước khi update. Sao lưu những video đã lưu nếu cần.
2. Ở chrome://extensions, kiểm tra thư mục gốc đã load của phiên bản cũ (Details/Inspect tùy Chrome).
3. Giải nén gói v1.5.0 đã được kiểm định; **chép nội dung vào đúng thư mục extension hiện có**, ghi đè các file code cùng tên. Không Remove extension và Load unpacked ở thư mục khác nếu muốn giữ ID.
4. Click Reload trên thẻ Udemy_helper ở chrome://extensions. Phiên bản phải hiện 1.5.0.
5. Refresh các tab Udemy. Bật Auto Skip Survey nếu bản cũ đã lưu OFF.
6. Bộ đếm từng khóa học từ v1.1.0 được giữ khi cập nhật đúng thư mục; chỉ bắt đầu từ 1 với khóa chưa ghi. Video cũ không tự di chuyển hoặc xóa; nếu Chrome còn lịch sử tải và extension ID không đổi, Storage Management có thể nhận diện chúng.

## C. Gỡ cài đặt
Stop & Save trước, đợi hết download; Remove extension trong chrome://extensions. Video đã tải nằm trong Downloads, không tự xóa theo extension. Cache tạm có thể mất khi Remove.

## D. Kiểm tra lỗi
- Không thấy file manifest: chọn đúng thư mục đã giải nén.
- Không capture: mở tab bài học đang active, phát video để tải metadata, click extension trên tab đó. Reload Udemy nếu vừa cài.
- Không bỏ qua quiz/bài đọc: bật **Auto Skip Non-Video**, refresh Udemy. Nếu bài không có dấu hiệu/nút điều hướng hợp lệ hoặc khóa yêu cầu hoàn tất, hãy xử lý thủ công.
- Thiếu English hoặc Vietnamese thì chọn Tắt/Off nếu có. Đổi trực tiếp trong player để ghi đè cho video hiện tại, đổi trong popup để áp dụng cho các bài sau.
- Tắt tiếng nhưng file không có tiếng: kiểm tra volume Udemy/tab chưa mute; test Mute Playback trên clip ngắn.
- Nút Clean Cache/Delete Videos bị khóa: Stop & Save, đợi download xong. Kiểm tra popup lỗi và Chrome Downloads.

- Lab có video: bật Auto Next, chọn Lab Workspace → Đóng X rồi Next, hoặc Kết thúc workspace rồi Next nếu chấp nhận mất công việc Lab sau xác nhận. Video chưa hết và vẫn sẵn sàng sẽ không bị bỏ qua. Mất player kèm cảnh báo ít nhất 3 giây sau khi từng thấy video: lưu partial, đóng X rồi Next. Nếu không chốt được video hoặc không tìm thấy nút Next, xử lý thủ công.
- Chất lượng: popup báo mức cao nhất được chọn nếu menu player tương thích. Nếu thấy báo không tìm thấy, dùng Settings → Quality trong player; độ phân giải file capture còn phụ thuộc kích thước tab.
- Khi video pause, badge PAU; khi play, tiếp tục cùng file. Nếu lỗi encoder/capture, extension thử ghi tiếp cùng số thứ tự, giữ đoạn đã lưu. Nếu Chrome yêu cầu quyền, mở popup của đúng tab và bật Record lại. Kiểm tra các file từng phần trước khi xóa cache.

## Lưu bài học
Dùng Tải video Udemy nếu lệnh tải khả dụng, bấm thêm Xuất TXT / SRT để lưu lời thoại. Với Record, lời thoại được xuất tự động nếu đọc được. Mở bảng Transcript khi không có track, xuất thủ công để thử đọc toàn bảng. Xem giới hạn mốc thời gian trong README.
