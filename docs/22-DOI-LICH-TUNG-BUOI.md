# Đổi lịch từng buổi

Trong **Lịch học tập**, mở một buổi của lịch tuần để chọn **Nghỉ buổi này**, **Đổi giờ hoặc phòng** hoặc **Thay bằng buổi học bù**. Buổi bù thay thế đúng buổi gốc. Buổi nghỉ vẫn hiện với nhãn Nghỉ học để người dùng có thể mở và hoàn tác. Khi đã đổi giờ hoặc học bù, mở buổi thay thế và chọn **Khôi phục lịch gốc**. Muốn sửa lịch của mọi tuần, vào **Môn học → Chỉnh sửa môn**.

Buổi thay thế phải nằm trong cùng học kỳ và kết thúc sau giờ bắt đầu. Nếu trùng với buổi học hoặc sự kiện khác của tài khoản, hộp thoại nêu tên mục bị trùng và cho phép quyết định lưu. Deadline là mốc nộp nên không được tính là khoảng giờ bận. Giờ nhập và hiển thị theo giờ Việt Nam.

## API và dữ liệu

- `PUT /api/class-exceptions/:id` nhận ID môn ở URL, body `{ originalDate, slotStart, change, allowConflict? }`. `change` là `{ action: "cancel" }`, `{ action: "move" | "makeup", date, start, end, location }` hoặc `null` để phục hồi lịch gốc. Trả `204` khi lưu.
- Gửi session, CSRF và `X-Record-Version` theo `subjectVersion` trong mục lịch. API kiểm chủ sở hữu và cập nhật dưới khóa ghi của tài khoản. Bản cũ trả `409 RECORD_CONFLICT`. Trùng lịch trả `409 CLASS_TIME_CONFLICT`; UI chỉ gửi lại với `allowConflict: true` sau xác nhận.
- Migration 0004 thêm bảng `class_exceptions` tham chiếu môn, thứ và giờ bắt đầu của lịch tuần. Sửa thông tin môn hoặc lịch tuần giữ các ngoại lệ nếu giữ nguyên khóa buổi. Muốn xóa hoặc đổi khóa buổi có ngoại lệ, hay thu hẹp học kỳ khiến ngoại lệ nằm ngoài kỳ, cần hoàn tác ngoại lệ trước. Xóa toàn bộ môn hoặc học kỳ sẽ dọn cả ngoại lệ.
- Calendar trả `originalDate`, `slotStart`, `subjectVersion` và `exception` nếu có. Cả tháng, tuần và danh sách dùng cùng nguồn. ICS dùng `EXDATE` để bỏ lần lặp gốc và tạo sự kiện riêng cho buổi thay thế.
- Snapshot JSON v1 thêm mảng tùy chọn `classExceptions` khi có dữ liệu. File v1 cũ tiếp tục nhập được. Khi phục hồi, API kiểm liên kết đến lịch tuần đã sao lưu, ánh xạ ID môn mới và lưu trong cùng transaction. Bản xem trước ghi số buổi có thay đổi.

## Tự thử trên desktop

1. Tạo môn có một buổi học lặp hằng tuần. Mở lịch dạng danh sách, chọn một buổi và đánh dấu nghỉ. Kiểm buổi ở tuần tiếp theo vẫn giữ nguyên.
2. Mở mục Nghỉ học, chọn thay bằng buổi học bù, nhập ngày giờ và phòng. Nếu đặt trùng với môn khác, thử hủy cảnh báo rồi lặp lại và xác nhận.
3. Kiểm tra buổi bù trên lịch, tải lại trang và mở buổi bù để phục hồi lịch gốc.
4. Tải ICS và JSON từ Hồ sơ. Bản JSON có thể nhập vào tài khoản thử khác, giữ lịch đã đổi và dùng ID môn mới.
