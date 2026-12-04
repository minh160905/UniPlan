# 09 — Triển khai và vận hành

Trạng thái: **Docker/Compose/Caddy đã triển khai và kiểm chứng local**, gồm restart persistence, backup/restore sang DB tạm và HTTPS/Secure cookie. Lệnh thực tế hiện tại, giới hạn và cách chạy ở [16](16-M6-KIEM-THU-CI-VA-DOCKER.md); DB local ngoài Docker ở [13](13-BACKEND-POSTGRESQL.md). Phần production/domain/backup ngoài máy bên dưới vẫn là thiết kế đích, chưa deploy online.

M4 đã dùng BrowserRouter với URL không có hash. Express/Vite hiện xử lý SPA fallback; môi trường static/proxy khác phải fallback frontend routes về index.html, giữ /api và file assets ngoài fallback.

## Sơ đồ triển khai đích

```mermaid
flowchart LR
  B[Browser desktop] -->|HTTPS 443| C[Caddy]
  C -->|SPA và assets| F[Web dist]
  C -->|Giữ tiền tố /api| A[Express container]
  A -->|Mạng nội bộ và pg pool| P[(PostgreSQL container)]
  P --> V[Volume dữ liệu bền vững]
  M[Migration job một lần mỗi release] --> P
  P --> K[Backup ngoài volume chính]
```

- Compose quản lý proxy, API và database. Build Vite tạo assets tĩnh; không dùng Vite dev/preview làm server production.
- Caddy phục vụ file tĩnh, fallback index.html cho route frontend; /api phải chuyển tới Express và không bị SPA fallback nuốt mất lỗi.
- Caddy không strip /api nếu Express vẫn mount ở /api. Assets có hash được cache dài; index.html kiểm lại; response riêng tư no-store.
- API và DB ở mạng nội bộ; không mở cổng database công khai. Caddy là điểm vào HTTPS của môi trường triển khai.
- GET /api/health kiểm HTTP; GET /api/ready thử truy vấn bảng students, 503 nếu DB/schema chưa dùng được; chưa kiểm đủ migration version.

## Cấu hình hiện tại

| Biến | Hiện tại |
| --- | --- |
| UNIPLAN_HOST | Mặc định 127.0.0.1 |
| UNIPLAN_PORT | Mặc định 3000 |
| DATABASE_URL | Bắt buộc, PostgreSQL; không còn UNIPLAN_DATABASE |
| TEST_DATABASE_URL | DB riêng cho integration, role có CREATEDB |
| APP_ORIGINS | Origin tin cậy phân cách dấu phẩy |
| TRUST_PROXY | false hoặc loopback; mặc định false |
| UNIPLAN_SECURE_COOKIE | 1 khi dùng HTTPS; mặc định 0 |

Backend/Vite đọc .env.local ở gốc; .env.example không chứa bí mật. db:local sinh HTTP 3101, PG 55432 và hai role app/test. Không tiếp tục truyền UNIPLAN_DATABASE.

## Cấu hình vận hành tương lai — chưa triển khai đầy đủ

| Biến | Nơi đọc / mục đích |
| --- | --- |
| NODE_ENV | API: development/test/production |
| UNIPLAN_HOST / UNIPLAN_PORT | API bind/cổng nội bộ; container cần bind phù hợp mạng nội bộ |
| DATABASE_URL | Chỉ API/migration đọc; chứa credential PostgreSQL |
| APP_ORIGINS | Origin công khai cho kiểm request; phát triển qua Vite có origin riêng |
| UNIPLAN_SECURE_COOKIE | Bật ở HTTPS production |
| TRUST_PROXY | Phạm vi proxy tin cậy; không mặc định tin mọi forwarded header |
| LOG_LEVEL | Mức log; phải redact bí mật |
| TEST_DATABASE_URL | DB riêng cho integration, từ chối trùng đích phát triển/production |

Tên hiện tại đã khóa trong config.ts/.env.example; NODE_ENV và LOG_LEVEL trong bảng vẫn là dự kiến vận hành. Config parse bằng Zod lúc khởi động; thiếu/sai thì dừng sớm. Không đặt DATABASE_URL/password/session secret vào biến frontend có tiền tố VITE_ vì sẽ bị đưa vào bundle. Frontend dùng URL tương đối /api.

Dev: browser → Vite → proxy /api → Express → PostgreSQL. Cấu hình APP_ORIGINS nhận origin Vite đúng, không tắt bảo vệ Origin để làm dev chạy được.

## Build, release và shutdown — đích

1. Cài theo lockfile, typecheck/lint/test, build contracts → API/web; không build bằng dependency latest không được review.
2. Build image; review và backup trước migration có ảnh hưởng dữ liệu.
3. Chạy migration một lần bằng job/command rõ ràng, không để nhiều replica cùng tự sửa schema.
4. Khởi động API, kiểm readiness, bật proxy và smoke login/CRUD/export trên desktop.
5. Theo dõi lỗi HTTP, độ trễ, kết nối DB và số phiên; không log toàn bộ body auth.
6. SIGTERM: dừng nhận request, chờ request trong giới hạn, đóng pg pool rồi thoát; timeout phải có giới hạn để deploy không treo.

## Backup và khôi phục

- Export JSON học tập không phải backup toàn hệ thống và hiện chưa có API nhập lại JSON backend. Backup DB gồm tài khoản, credentials, học tập và dữ liệu vận hành phù hợp.
- PostgreSQL: chuẩn bị quy trình backup logic nhất quán, lưu ngoài volume chính, bảo vệ credential và quyền đọc. Container restart không phải phương án backup.
- Kiểm restore vào DB riêng: row counts, khóa ngoại, tài khoản giả, lịch/checklist/thống kê, migration version và hoạt động API. Không restore thử trên DB đang phục vụ.
- Ghi ngày backup, phiên bản ứng dụng/schema, công cụ và kết quả restore; chưa tuyên bố có backup hữu dụng nếu chỉ tạo file mà chưa kiểm phục hồi.
- Lịch giữ backup, nơi lưu và mục tiêu thời gian phục hồi chốt theo môi trường thực tế trước public, không giả định đã có dịch vụ cloud.

## Tra cứu sự cố

| Hiện tượng | Kiểm trước |
| --- | --- |
| Vào deep link ra 404 | Caddy SPA fallback, route React Router, /api có bị fallback không |
| Mutation trả 403 | APP_ORIGINS, HTTPS/proxy, cookie, CSRF token có cùng session |
| Login nhiều người bị 429 | Client IP sau proxy và cách đếm limiter |
| Dashboard cũ sau sửa | Query keys và invalidation, response mutation, cache của tài khoản |
| Ngày bị lệch | Kiểu date/timestamptz, driver serialization, UTC+7; không sửa bằng cộng giờ nhiều lớp |
| DB không sẵn sàng | DATABASE_URL, readiness, mạng nội bộ, migration version, pool |
| Dữ liệu mất sau restart | Volume mount/đích DB, seed có bị chạy tự động, cấu hình có đổi không |

Thông tin bàn giao cần có: release/schema version, lệnh đã thực thi, môi trường đã kiểm, vị trí backup được phân quyền, và giới hạn còn lại. Không đưa bí mật vào tài liệu bàn giao trong Git.
