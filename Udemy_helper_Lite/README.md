# Udemy_helper Lite 1.6.0

Bản riêng cho máy ít nhân CPU. Không bật đồng thời Lite và bản đầy đủ. Bản Lite giữ Auto Play & Next, phụ đề English nếu có, ghi hình tab kèm tiếng, tạm dừng theo video và lưu riêng từng bài. Không dùng microphone. Không chạy Python, ONNX, FFmpeg hay TTS.

## Kiểm tra trước khi dùng

Bản 1.2.0 từng bị Windows Defender cảnh báo. Lite chưa được kiểm định bằng Defender hoặc thử trên tài khoản Udemy Business thực. Không bỏ qua cảnh báo. Xem SECURITY.md. Chỉ ghi nội dung bạn được phép lưu.

## Cài đặt sau khi kiểm định

1. Stop & Save ở bản cũ, đợi tải xong và tắt bản cũ tại chrome://extensions. Giữ thư mục cũ để có thể quay lại.
2. Giải nén ZIP Lite vào thư mục cố định. Bật Developer mode, chọn Load unpacked và chọn Udemy_helper_Lite chứa manifest.json. Tải lại tab học. Lite có ID và bộ đếm riêng, tên trùng được Chrome phân biệt.
3. Mở bài, nhấn Play một lần nếu Chrome chặn tự phát. Bật Ghi video + âm thanh. Giữ tiếng trong player, dùng Tắt loa khi ghi (mặc định bật) để nghe im lặng mà file vẫn có tiếng.
4. Chọn Stop & Save trước khi đóng Chrome. Kiểm tra Downloads/Udemy_helper. MP4 nếu hỗ trợ, WebM dự phòng. Khi lỗi tải, mở lại popup và chọn Thử lưu lại.

## Hiệu năng

- Mặc định yêu cầu tối đa 960×540, 15 fps, video 1,25 Mbps. Tùy chọn 1280×720, 20 fps, video 2,2 Mbps cho chi tiết bàn tay. Âm thanh 128 kbps. Đổi trước khi bắt đầu ghi. Kích thước và tốc độ thực tế phụ thuộc Chrome, tỷ lệ tab và encoder.
- Không ép player phát chất lượng cao nhất. Nếu máy còn quá tải, chọn 480p hoặc 540p trực tiếp trên Udemy nếu có, phát 1× và thử màn hình laptop thay cho dock.
- Dùng sự kiện video. Khi phát ổn định, kiểm tra URL và kết nối của video mỗi 1,2 giây. Không quan sát thay đổi toàn trang, quét sidebar, thu transcript, ép chất lượng, dọn cache, xử lý khảo sát hay tự kết thúc Lab. Quiz, tài liệu và hộp thoại cần thao tác thủ công.
- Test nhanh cùng một đoạn 60 giây với cùng tốc độ phát, độ phân giải nguồn và màn hình. So sánh CPU Chrome lúc không ghi và lúc ghi Lite. Thử pause, play, chuyển bài và mở file kiểm tra tiếng. Chưa đo CPU trên máy i5-4210U.
- Từ thư mục Lite chạy node --test tests/*.cjs để chạy các kiểm thử mô phỏng.
