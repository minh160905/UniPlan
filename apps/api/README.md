# Backend UniPlan

Backend TypeScript strict + Express 5 + Zod, PostgreSQL 17 + Drizzle/pg. Đọc **[13 — Backend và PostgreSQL](../../docs/13-BACKEND-POSTGRESQL.md)** để biết cấu hình, schema, migration/transfer và kiểm chứng đầy đủ.

## Chạy từ gốc UniPlan

```powershell
npm.cmd ci
npm.cmd run db:local
npm.cmd run db:migrate
npm.cmd run build
npm.cmd start
```

Windows có PostgreSQL binary: cluster riêng ở 55432, demo HTTP ở 3101; .env.local chứa cấu hình và bị gitignore. Dùng PostgreSQL bên ngoài thì cấu hình .env.example và tạo role/DB trước. API bắt buộc DATABASE_URL, không tự migration hoặc seed khi start. Nguồn bộ mẫu SQLite chỉ được đọc khi người dùng chủ động nạp mẫu.

Dev: npm.cmd run dev:api và npm.cmd run dev; Vite đọc cùng env và proxy /api. Backend build ở apps/api/dist/*.js, phục vụ apps/web/dist. Contracts được build trước dev/typecheck/test.

## API

Các đường dẫn dưới đây có tiền tố `/api`. Yêu cầu ghi có dữ liệu dùng `application/json`. Sau khi đăng nhập, trình duyệt giữ cookie phiên HttpOnly. Máy chủ băm mật khẩu bằng scrypt với salt ngẫu nhiên, lưu giá trị băm của token phiên và áp dụng kiểm tra quyền sở hữu theo tài khoản.

| Tài nguyên | Đường dẫn |
| --- | --- |
| Khởi động | `GET /health`, `GET /ready` |
| CSRF | `GET /auth/csrf` → token; request ghi có phiên gửi X-CSRF-Token |
| Tài khoản | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout` |
| Google | `GET /auth/google/config`, `POST /auth/google`, `GET /users/me/auth-methods`, `POST /users/me/google` |
| Hồ sơ | `GET/PATCH /users/me`, `PUT /users/me/password` |
| Học kỳ | `GET/POST /semesters`, `GET/PATCH/DELETE /semesters/:id` |
| Môn học và lịch tuần | `GET/POST /subjects`, `GET/PATCH/DELETE /subjects/:id`. Gửi lịch trong mảng `slots` |
| Deadline | `GET/POST /deadlines`, `GET/PATCH/DELETE /deadlines/:id` |
| Trạng thái và checklist | `PATCH /deadlines/:id/status`, `PUT /deadlines/:id/checklist`, `POST /deadlines/:id/duplicate` |
| Sự kiện và lịch | `GET/POST /events`, `GET/PATCH/DELETE /events/:id`, `GET /calendar?from=YYYY-MM-DD&to=YYYY-MM-DD` |
| Thống kê | `GET /statistics/overview`, hỗ trợ `semesterId`, `from`, `to` |
| Nhắc việc | `GET /notifications`, `POST /notifications/read`, `POST /notifications/:id/read` |
| Nạp dữ liệu | `GET /imports`, `POST /imports/demo`, `POST /imports/browser` |
| Phục hồi JSON | `POST /imports/snapshot/preview`, `POST /imports/snapshot`, `GET /imports/snapshots` |
| Xuất dữ liệu | `GET /exports/csv`, `GET /exports/json`, `GET /exports/ics` |

Danh sách deadline hỗ trợ `semesterId`, `subjectId`, `search`, `type`, `status`, `priority`, `from`, `to`, `period=today|next7` và `sort=due|priority|progress|smart`. Thời điểm nhập thiếu offset được hiểu là UTC+7. Backend lưu UTC và trả các trường như `due`, `start`, `end` theo giờ Việt Nam để hiển thị.

Lịch tổng hợp gồm deadline, sự kiện và các buổi học trong học kỳ. Nhắc việc xuất hiện trong ứng dụng theo mốc 1, 3 hoặc 7 ngày. Xóa học kỳ hoặc môn học đồng thời xóa dữ liệu học tập liên quan. Các thao tác xóa trên giao diện yêu cầu xác nhận.

Khi deadline có checklist, tiến độ được tính từ tỷ lệ các bước hoàn thành; cập nhật tiến độ trực tiếp không ghi đè tỷ lệ này. Đánh dấu hoàn thành chọn tất cả các bước, và mở lại deadline đã hoàn thành bỏ chọn tất cả các bước. Khi xóa hết checklist, có thể nhập tiến độ thủ công.

Thống kê theo khoảng ngày dùng ngày hoàn thành (UTC+7) cho deadline đã hoàn thành và hạn nộp cho deadline chưa hoàn thành. Thống kê tuần áp dụng cùng quy tắc. Biểu đồ hoạt động chỉ hiển thị số bài hoàn thành trong khoảng đã chọn; chuỗi ngày liên tiếp được tính trên toàn bộ lịch sử hoàn thành của học kỳ đang xem.

## Kiểm thử

Sau NV-01/NV-02, sửa/xóa học kỳ/môn/deadline/sự kiện và status/checklist cần header X-Record-Version; import legacy kiểm tính nhất quán lịch sử. Xem [19](../../docs/19-NV01-NV02-TOAN-VEN-VA-XUNG-DOT.md). NV-03 thêm preview/restore JSON với transaction, ID mới và chống nhập trùng; xem [20](../../docs/20-NV03-PHUC-HOI-JSON.md). M7.4 bổ sung regression nhắc việc/cascade/biên lịch và sửa dọn DB tạm ở [21](../../docs/21-M74-KIEM-THU-NGHIEP-VU.md). Suite hiện có 30 frontend, 39 API và 24 E2E desktop; số bên dưới lưu mốc Google trước đó.

npm.cmd test hiện chạy 26 test frontend và 18 nhóm API/DB sau bổ sung Google. npm.cmd run build kiểm strict và build; npm.cmd run test:build chạy 18 nhóm trên API biên dịch và HTTP smoke HTML/JS/CSS. Tests yêu cầu TEST_DATABASE_URL riêng, tên DB bắt đầu uniplan_test, role có CREATEDB; mỗi fixture tạo/xóa DB ngẫu nhiên. Không có fallback SQLite cho integration.

Google sign-in dùng GOOGLE_CLIENT_ID, mặc định tắt khi chưa cấu hình. Luồng popup GIS không cần Client Secret; backend kiểm token/nonce và tạo cùng cookie session UniPlan. Cấu hình, linking và API ở [18](../../docs/18-DANG-NHAP-GOOGLE-VA-API.md).

Request body được kiểm bằng Zod, mặc định 96 KiB, import browser 1 MiB; file snapshot 5 MiB (body thêm 1024 byte wrapper/token). Origin/CSRF bảo vệ thao tác ghi. Response lỗi giữ message, có code/fieldErrors khi phù hợp. /health chỉ kiểm HTTP, /ready kiểm truy vấn bảng students. Xem [hợp đồng API](../../docs/05-HOP-DONG-API.md) và [xác thực](../../docs/06-XAC-THUC-VA-QUYEN.md).
