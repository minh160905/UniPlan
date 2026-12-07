# Thùng rác, tài khoản email và bắt đầu sử dụng

## Thùng rác

Xóa deadline, sự kiện, môn hoặc học kỳ đưa mục vào **Hồ sơ & cài đặt → Thùng rác**. Cửa sổ xác nhận xóa môn hoặc kỳ hiển thị số môn, lịch tuần, deadline và sự kiện chịu ảnh hưởng. Mục đã xóa rời giao diện học tập và xuất dữ liệu thông thường.

- **Khôi phục** cho xem cách xử lý tên học kỳ, mã môn và kỳ hiện tại nếu phát sinh xung đột. Nếu môn hoặc kỳ cha cũng bị xóa riêng, hãy khôi phục mục cha trước.
- Hệ thống giữ ID và liên kết cũ, đồng thời tăng phiên bản để tab đã mở trước đó phải tải lại. Các bài giữ checklist, thời điểm hoàn thành và dấu đã đọc. Môn và kỳ giữ lịch tuần và các buổi nghỉ, dời hoặc học bù.
- **Xóa vĩnh viễn** cần xác nhận và loại bỏ bản lưu riêng trong thùng rác. Bản lưu thùng rác được giữ đến khi người dùng phục hồi hoặc xóa vĩnh viễn.

Migration 0006 thêm `trash_entries`. API ghi bản lưu và xóa dữ liệu học tập trong cùng transaction khóa theo chủ tài khoản. Restore tính lại phương án so với bản xem trước, rồi chèn lại mọi bản ghi và xóa mục khỏi thùng rác trong cùng transaction. Bản xuất JSON tài khoản vẫn chứa dữ liệu đang sử dụng.

| API | Kết quả |
| --- | --- |
| `GET /api/deletion-impact/:id?kind=subjects\|semesters` | Số mục bị ảnh hưởng |
| `GET /api/trash` | Mục đã xóa, loại dữ liệu và số mục liên quan |
| `GET /api/trash/:id/preview` | Thay đổi khi khôi phục và `planHash` |
| `POST /api/trash/:id/restore` | Xác nhận bằng `{planHash}`; 409 nếu phương án đổi |
| `DELETE /api/trash/:id` | Xóa bản lưu vĩnh viễn |

## Tài khoản và email

Khi gửi thư đã được cấu hình, đăng ký bằng mật khẩu tự yêu cầu thư xác minh. Hồ sơ cho gửi lại và đổi địa chỉ. Với tài khoản có mật khẩu UniPlan, đổi email yêu cầu nhập mật khẩu hiện tại. Địa chỉ cũ vẫn dùng đến khi xác nhận địa chỉ mới. Sau đổi email hoặc đặt lại mật khẩu, đăng nhập lại trên các thiết bị.

Tài khoản dùng Google tiếp tục đăng nhập bằng Google. Địa chỉ UniPlan khớp với địa chỉ Google đã xác minh được đánh dấu đã xác minh. API đặt lại mật khẩu chỉ gửi thư cho tài khoản có mật khẩu UniPlan và địa chỉ đã xác minh. Biểu mẫu quên mật khẩu trả cùng thông báo cho các email chưa đủ điều kiện. Các thao tác xác minh, đổi email và đặt lại mật khẩu dùng link chỉ một lần. Link xác minh và đổi email có hạn 60 phút, link đặt lại mật khẩu có hạn 30 phút. Cơ sở dữ liệu chỉ lưu hash của mã.

| API | Hành vi |
| --- | --- |
| `GET /api/users/me/email` | Tình trạng cấu hình gửi thư và xác minh |
| `POST /api/users/me/email/verify` | Gửi lại thư xác minh email hiện tại |
| `POST /api/users/me/email/change` | Gửi liên kết đến email mới; yêu cầu mật khẩu hiện tại nếu có |
| `POST /api/auth/confirm-email` | Xác nhận mã trong liên kết xác minh hoặc đổi email |
| `POST /api/auth/request-reset` | Yêu cầu liên kết đặt lại mật khẩu |
| `POST /api/auth/reset-password` | Dùng mã và mật khẩu mới, thu hồi các phiên đang dùng |

Đặt `APP_PUBLIC_URL` thành origin HTTPS của web hoặc origin localhost khi phát triển. Đặt `RESEND_API_KEY` và `MAIL_FROM` trong môi trường API hoặc `.env.docker.local`. `MAIL_FROM` phải là địa chỉ gửi đã cấu hình cho dịch vụ. UniPlan gửi thư qua [Resend Email API](https://resend.com/docs/api-reference/emails/send-email). Khóa chỉ nằm ở máy chủ. Bỏ trống khóa để dùng chế độ demo local với đăng ký, đăng nhập và Google tùy cấu hình. Luồng tài khoản vẫn cho vào ứng dụng trong lúc chờ xác minh. Có thể dùng hộp thư giả lập trong kiểm thử để chạy toàn bộ quy trình mà không gửi thư thật.

## Người mới

Tổng quan gợi ý tạo học kỳ hoặc nạp bộ mẫu khi chưa có học kỳ. Sau đó màn hình gợi ý thêm môn và deadline đầu tiên tùy dữ liệu. Kiểm thử desktop đi từ tài khoản mới đến mẫu, lịch và tải JSON. Luồng **Quên mật khẩu**, xác minh email và phục hồi từ thùng rác cũng có bài Playwright riêng. Các bài này cùng với luồng tạo mới, checklist, nhắc việc và phục hồi JSON hiện có tạo thành bộ nghiệm thu trước triển khai.
