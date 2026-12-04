# 06 — Xác thực và quyền

## Hiện tại sau M2/M3

Bổ sung 2026-12-04: đã có code đăng nhập/liên kết Google với nonce chống replay, cấp cùng session UniPlan; mặc định tắt tới khi cấu hình Client ID. Tài khoản Google-only không có password_hash. Chi tiết API, chính sách không tự gộp email và test ở [18](18-DANG-NHAP-GOOGLE-VA-API.md).

| Phần | Triển khai |
| --- | --- |
| Mật khẩu | scrypt, salt ngẫu nhiên, timingSafeEqual; giữ hash legacy đã test đăng nhập |
| Session | Token 32 byte; PostgreSQL lưu SHA-256, CSRF độc lập và expires_at |
| Cookie | uniplan_session; HttpOnly; SameSite=Lax; Secure theo cấu hình |
| TTL | 12 giờ thường, 30 ngày remember |
| Nguồn ghi | APP_ORIGINS và Sec-Fetch-Site |
| CSRF | GET /auth/csrf, X-CSRF-Token gắn session; rotate theo phiên |
| Quyền | Owner trong service/query và FK ghép PostgreSQL |
| Limiter | IP+email trong process; 20 lần sai/15 phút; thành công không tiêu budget lỗi |

Chi tiết cấu hình và kiểm chứng ở [13](13-BACKEND-POSTGRESQL.md).

## Luồng đăng nhập và bootstrap — đã triển khai

```mermaid
sequenceDiagram
  participant B as Browser / fetch
  participant E as Express auth
  participant P as PostgreSQL
  B->>E: POST /api/auth/login, JSON, Origin
  E->>E: Kiểm nguồn, limiter, Zod
  E->>P: Tìm credentials theo email chuẩn hóa
  E->>E: scrypt và so sánh an toàn
  alt Sai thông tin
    E-->>B: 401, thông báo chung
  else Đúng thông tin
    E->>P: Lưu session token hash và dữ liệu CSRF
    E-->>B: Profile + Set-Cookie HttpOnly
    B->>E: GET /api/auth/csrf kèm cookie
    E-->>B: CSRF token của session, Cache-Control no-store
    B->>E: Mutation kèm cookie, Origin và X-CSRF-Token
    E->>E: Xác thực session và CSRF
    E->>P: Thao tác trong phạm vi owner
    E-->>B: DTO công khai
  end
```

Reload dùng GET /users/me xác định phiên; GET /auth/csrf khôi phục token cho frontend. Public register/login được bảo vệ bằng origin, fetch metadata, JSON và limiter; chưa có session thì không yêu cầu token của session. Logout thiếu phiên vẫn có thể trả 204; nếu đang có phiên thì kiểm CSRF trước thu hồi.

## Quyền sở hữu

- actorId chỉ lấy từ session hợp lệ. Bỏ qua hoặc từ chối studentId do client gửi để nhận quyền sở hữu.
- Lookup chi tiết, sửa, xóa và export luôn dùng owner. ID hợp lệ không đồng nghĩa có quyền.
- Bản ghi của tài khoản khác trả 404 như không tồn tại. Khóa ngoại ghép vẫn cần thiết dù service đã kiểm quyền.
- Class slot/checklist lấy quyền qua môn/deadline cha; không thao tác bảng con chỉ dựa vào ID client.
- Import chỉ ghi vào tài khoản hiện tại. Bộ mẫu là nguồn chỉ đọc, không dùng tài khoản mẫu để đăng nhập.
- Không có vai trò admin/owner/member của TeamBoard trong mô hình UniPlan hiện tại.

## Transaction và cạnh tranh — đã triển khai

Chuyển SQLite đồng bộ sang PostgreSQL bất đồng bộ phải xem lại các đoạn đọc–kiểm–ghi. Dùng transaction cùng connection, không giữ transaction mở trong lúc scrypt hoặc gọi dịch vụ ngoài.

| Luồng | Biện pháp cần kiểm chứng |
| --- | --- |
| Đổi học kỳ current | Khóa dòng student trước khi đổi; partial unique index bảo vệ tối đa một current |
| Thay checklist/status | Khóa student của actor trước đọc mới; thay bước và tiến độ nguyên tử |
| Đổi mật khẩu | Tính hash ngoài transaction, cập nhật có điều kiện hash cũ; thu hồi phiên cũ và tạo phiên mới nguyên tử |
| Import | Transaction toàn lần nhập, unique student/source; không còn bản ghi dở khi lỗi |
| Trùng email/mã/tên | DB unique constraint là chốt cuối; ánh xạ lỗi constraint sang 409 |
| Xóa cha trong lúc sửa con | Foreign key + transaction; kết quả 404/409 phù hợp, không tạo dữ liệu mồ côi |

Khóa và transaction bảo vệ tính nguyên tử. Chống ghi đè form cũ giữa hai tab bằng version/optimistic concurrency là cải tiến riêng chưa được triển khai; không tuyên bố row lock tự giải quyết toàn bộ lost update từ client cũ.

## Vận hành bảo mật

- Backend không tin forwarded headers từ mọi địa chỉ. Caddy/trusted proxy và origin cho phép phải được cấu hình cùng nhau; không bật trust proxy toàn bộ theo thói quen.
- Limiter theo IP phải đọc đúng địa chỉ sau proxy; login hợp lệ không nên làm nhiều người dùng chung proxy bị chặn nhầm. Kiểm cả giới hạn request sai và nhiều người dùng hợp lệ.
- Không ghi cookie, Authorization, mật khẩu, CSRF token hoặc DATABASE_URL đầy đủ vào log. Request ID/log tập trung là phần vận hành cần bổ sung sau.
- Session/CSRF response dùng no-store; logout và 401 xóa cache frontend, hủy request cũ trước khi đăng nhập người khác.
- Cấu hình headers bảo mật phù hợp frontend, giữ nosniff/frame protection; CSP kiểm với font/assets thực tế, không thêm rule làm hỏng giao diện.
- Kiểm liên kết tài liệu chỉ HTTP/HTTPS, React render nội dung người dùng dưới dạng text; giữ chống CSV formula injection khi export.
- Migration mặc định không mang phiên đăng nhập SQLite sang PostgreSQL: người dùng đăng nhập lại, mật khẩu hash được giữ. Xem kế hoạch cutover trong tài liệu 07.
