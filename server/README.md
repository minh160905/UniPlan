# Backend UniPlan

## Chạy trên máy

Yêu cầu Node.js 24.14 trở lên. Chạy từ thư mục UniPlan.

```powershell
npm ci
npm run build
npm start
```

Mở [127.0.0.1:3000](http://127.0.0.1:3000). Đăng ký tài khoản để tạo học kỳ và môn học. Để có sẵn dữ liệu trình bày, vào **Hồ sơ & cài đặt → Dữ liệu mẫu → Nạp bộ mẫu**. Thao tác này sao chép ba học kỳ của một sinh viên mẫu vào tài khoản hiện tại và dịch các mốc ngày theo ngày nạp.

Máy chủ tự tạo `data/uniplan.sqlite`. Tệp `database/uniplan-demo.sqlite` là nguồn dữ liệu mẫu và được đọc ở chế độ chỉ đọc. Dữ liệu ứng dụng cần nằm trên ổ lưu trữ bền vững. Dùng **Tải JSON** để lấy bản sao dữ liệu học tập của tài khoản. Nếu cần sao lưu cả tài khoản và phiên, hãy dừng máy chủ trước khi sao chép tệp SQLite hoặc sử dụng trình sao lưu SQLite có hỗ trợ WAL.

Bản React cũ lưu deadline theo từng địa chỉ web. Để nhập trực tiếp từ bộ nhớ trình duyệt, mở bản mới trên cùng địa chỉ và cổng đã dùng trước đây. Khi hai phiên bản khác địa chỉ hoặc cổng, xuất JSON từ bản cũ và chọn tệp tại **Hồ sơ & cài đặt → Nhập deadline từ bản cũ**. Máy chủ nhập vào một học kỳ riêng. Bản JSON từ backend dùng để sao lưu và đọc lại bằng công cụ ngoài ứng dụng.

## Cấu hình

| Biến môi trường | Mặc định | Công dụng |
| --- | --- | --- |
| `UNIPLAN_HOST` | `127.0.0.1` | Địa chỉ lắng nghe |
| `UNIPLAN_PORT` | `3000` | Cổng HTTP |
| `UNIPLAN_DATABASE` | `data/uniplan.sqlite` | Tệp SQLite lưu tài khoản và dữ liệu |
| `UNIPLAN_SECURE_COOKIE` | `0` | Đặt `1` khi dùng HTTPS. Proxy cần giữ tiêu đề `Host` của ứng dụng |

Cả React và API được phục vụ cùng địa chỉ khi chạy `npm start`. Trong phát triển, `npm run dev:api` chạy API và `npm run dev` chạy Vite có proxy `/api`. Nếu đổi cổng API, đặt cùng `UNIPLAN_PORT` cho cả hai process. Để chạy qua mạng, dùng HTTPS và giới hạn truy cập cổng HTTP nội bộ.

## API

Các đường dẫn dưới đây có tiền tố `/api`. Yêu cầu ghi có dữ liệu dùng `application/json`. Sau khi đăng nhập, trình duyệt giữ cookie phiên HttpOnly. Máy chủ băm mật khẩu bằng scrypt với salt ngẫu nhiên, lưu giá trị băm của token phiên và áp dụng kiểm tra quyền sở hữu theo tài khoản.

| Tài nguyên | Đường dẫn |
| --- | --- |
| Khởi động | `GET /health` |
| Tài khoản | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout` |
| Hồ sơ | `GET/PATCH /users/me`, `PUT /users/me/password` |
| Học kỳ | `GET/POST /semesters`, `GET/PATCH/DELETE /semesters/:id` |
| Môn học và lịch tuần | `GET/POST /subjects`, `GET/PATCH/DELETE /subjects/:id`. Gửi lịch trong mảng `slots` |
| Deadline | `GET/POST /deadlines`, `GET/PATCH/DELETE /deadlines/:id` |
| Trạng thái và checklist | `PATCH /deadlines/:id/status`, `PUT /deadlines/:id/checklist`, `POST /deadlines/:id/duplicate` |
| Sự kiện và lịch | `GET/POST /events`, `GET/PATCH/DELETE /events/:id`, `GET /calendar?from=YYYY-MM-DD&to=YYYY-MM-DD` |
| Thống kê | `GET /statistics/overview`, hỗ trợ `semesterId`, `from`, `to` |
| Nhắc việc | `GET /notifications`, `POST /notifications/read`, `POST /notifications/:id/read` |
| Nạp dữ liệu | `GET /imports`, `POST /imports/demo`, `POST /imports/browser` |
| Xuất dữ liệu | `GET /exports/csv`, `GET /exports/json`, `GET /exports/ics` |

Danh sách deadline hỗ trợ `semesterId`, `subjectId`, `search`, `type`, `status`, `priority`, `from`, `to`, `period=today|next7` và `sort=due|priority|progress|smart`. Thời điểm nhập thiếu offset được hiểu là UTC+7. Backend lưu UTC và trả các trường như `due`, `start`, `end` theo giờ Việt Nam để hiển thị.

Lịch tổng hợp gồm deadline, sự kiện và các buổi học trong học kỳ. Nhắc việc xuất hiện trong ứng dụng theo mốc 1, 3 hoặc 7 ngày. Xóa học kỳ hoặc môn học đồng thời xóa dữ liệu học tập liên quan. Các thao tác xóa trên giao diện yêu cầu xác nhận.

## Kiểm thử

```powershell
npm test
```

Bộ kiểm thử chạy API trên cổng localhost tạm thời với SQLite riêng. Các ca kiểm tra gồm đăng ký và đăng nhập, thu hồi phiên khi đổi mật khẩu, phân tách dữ liệu hai tài khoản, CRUD, lịch, thống kê, nhắc việc, xuất tệp, nhập dữ liệu và lưu bền sau khi khởi động lại.
