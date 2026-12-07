# Deadline hàng loạt và lặp hằng tuần

Trong **Deadline → Chọn nhiều deadline**, chọn từng mục hoặc các mục hiển thị. Chọn hoàn thành, mở lại về 0%, hoặc đổi mức ưu tiên rồi xác nhận số lượng. Mỗi lần cập nhật tối đa 50 mục. Khi đổi bộ lọc hoặc học kỳ, danh sách đã chọn được xóa. Sau khi lưu, giao diện hiển thị số mục thay đổi và số mục đã có giá trị yêu cầu.

Trong **Deadline → Thêm deadline**, điền hạn đầu tiên, bật **Lặp hằng tuần** và chọn ngày kết thúc. Có thể nhập checklist mẫu, mỗi bước một dòng. Chọn **Xem trước loạt deadline** để kiểm tra toàn bộ hạn nộp rồi xác nhận. Mỗi hạn cách nhau 7 ngày và cùng giờ Việt Nam. Ngày kết thúc được tính nếu trùng ngày lặp. Cả loạt gồm 2–50 deadline trong học kỳ của môn. Sau khi tạo, từng deadline có thể sửa riêng. Tiến độ bắt đầu từ 0% và mỗi bài có checklist riêng.

| Endpoint | Hành vi |
| --- | --- |
| `PATCH /api/deadlines/batch` | Gửi `records: [{id, version}]` và `change` kiểu `complete`, `reopen` hoặc `priority` kèm mức ưu tiên. Trả số mục `updated` và `skipped`. |
| `POST /api/deadlines/weekly/preview` | Gửi `template` theo trường tạo deadline và `until`. Trả `dueDates` và `requestId`. |
| `POST /api/deadlines/weekly` | Gửi lại `template`, `until`, `dueDates` và `requestId` của bản xem trước. Trả `201` và số deadline tạo thành công. |

Các thao tác yêu cầu đăng nhập và CSRF. Batch kiểm tra quyền sở hữu và phiên bản của toàn bộ mục trước khi ghi trong transaction khóa theo tài khoản. Một mục thay đổi ở tab khác khiến cả yêu cầu trả `409 RECORD_CONFLICT`. Hoàn thành dùng quy tắc checklist hiện có, mở lại chỉ áp dụng cho mục đã hoàn thành và bỏ đánh dấu các bước.

Khi xác nhận loạt tuần, máy chủ tính và đối chiếu lại danh sách ngày. Migration 0005 tạo bảng ghi yêu cầu đã xử lý theo tài khoản. Gửi lại cùng mã và cùng nội dung trả kết quả cũ. Dùng lại mã với nội dung khác trả `409`. Các deadline và bản ghi chống tạo trùng được ghi trong cùng transaction. Xuất và phục hồi JSON xử lý các deadline đã tạo theo định dạng hiện có.

Để thử lỗi xung đột, chọn hai deadline, sửa một mục trong tab khác rồi xác nhận ở tab cũ. Cả hai mục phải giữ nguyên theo trạng thái mới nhất. Sau khi tải lại, chọn lại các mục rồi thử hoàn thành và mở lại.
