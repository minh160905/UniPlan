# 13 — Backend TypeScript, Express/Zod và PostgreSQL/Drizzle

> Bổ sung 2026-12-04: M4 Router/Query/RHF ở [14](14-M4-ROUTER-QUERY-VA-FORM.md), M5 Tailwind/Lucide ở [15](15-M5-TAILWIND-VA-LUCIDE.md), M6 Vitest/Playwright/CI/Docker ở [16](16-M6-KIEM-THU-CI-VA-DOCKER.md) đã triển khai. Cấu hình PG/lệnh local dưới đây vẫn dùng được. Các số test, CSS hash và mục chưa làm bên dưới lưu kết quả lịch sử lúc hoàn thành M3; trạng thái mới nhất xem [10](10-TIEN-DO-VA-BAN-GIAO.md).

Cập nhật 2026-12-01. M1.3, M2 và M3 đã triển khai. Giao diện desktop, CSS, URL hash và nghiệp vụ demo được giữ làm chuẩn. Router/Query/RHF, Tailwind/Lucide và hạ tầng M6 vẫn là các mốc tiếp theo.

## Thành phần đang chạy

| Thành phần | Triển khai thực tế |
| --- | --- |
| Backend | TypeScript strict, không allowJs; tsx khi dev, tsc → dist/*.js khi build |
| HTTP | Express 5.3.0 trên Node HTTP server; JSON, static assets, lỗi và shutdown |
| Contracts | DTO TypeScript và Zod 4.6.7 trong packages/contracts; build ra JS và declaration |
| Database | PostgreSQL 17, driver pg 8.23.1, một pool/process |
| ORM | Drizzle ORM 0.45.4; schema typed và insert typed cho auth; truy vấn nghiệp vụ hiện hữu dùng SQL tham số hóa qua Drizzle |
| Migration | Drizzle Kit 0.31.11 tạo SQL được lưu trong apps/api/drizzle; chạy tường minh |
| Kiểm thử | node:test: 6 test client và 11 nhóm API/DB; chưa đổi sang Vitest |

```mermaid
flowchart LR
  W[React TSX / client.ts] -->|Cookie + X-CSRF-Token khi ghi| E[Express app.ts]
  C[contracts: DTO + Zod] -.-> W
  C -.-> E
  E --> V[Zod request / validation.ts]
  V --> S[auth / planner / reports / imports]
  S --> D[storage.ts: Drizzle và transaction]
  D --> P[pg pool]
  P --> DB[(PostgreSQL)]
  K[Drizzle SQL migrations] --> DB
  L[SQLite nguồn chỉ đọc] --> T[CLI backup / transfer / đối chiếu]
  T --> D
```

Backend còn chia theo các module chức năng hiện có; chưa tách toàn bộ routes/service/repository theo cây đích. `storage.ts` là ranh giới SQL có kiểu; tên cột trong projection phải khớp DTO. Không đưa schema DB hoặc credential sang frontend.

## Chạy trên Windows hiện tại

Yêu cầu Node 24.14+ trong nhánh 24 và PostgreSQL 17 đã cài binary. Từ gốc UniPlan:

```powershell
npm.cmd ci
npm.cmd run db:local
npm.cmd run db:migrate
npm.cmd run build
npm.cmd start
```

Mở http://127.0.0.1:3101. Script `db:local` tạo cluster riêng ở `data/postgres`, chỉ nghe `127.0.0.1:55432`, không sửa service PostgreSQL đã có trên máy. Nếu binary nằm nơi khác, đặt `$env:PG_BIN` tới thư mục `bin` trước khi chạy. Script chỉ dành cho phát triển Windows; chưa có Docker Compose.

Hai role riêng: `uniplan_app` không có quyền superuser/CREATEDB; `uniplan_test` có CREATEDB để tạo DB tạm. Mật khẩu được sinh ngẫu nhiên, dùng SCRAM. `data/postgres-secrets.local`, file mật khẩu admin và `.env.local` đều bị gitignore. Không in nội dung chúng vào log.

`db:local` không ghi đè `.env.local` đã có. Với PostgreSQL bên ngoài, sao chép `.env.example` thành `.env.local`, thay credential và tạo trước DB/role tương ứng. Không chạy `db:local` chỉ để ghi đè cấu hình khác.

| Biến | Ý nghĩa |
| --- | --- |
| DATABASE_URL | Bắt buộc; chỉ PostgreSQL; API và migration đọc |
| TEST_DATABASE_URL | DB riêng tên bắt đầu uniplan_test, role có CREATEDB; tuyệt đối khác DB ứng dụng |
| UNIPLAN_HOST / UNIPLAN_PORT | Mặc định 127.0.0.1 / 3000; file local được tạo dùng 3101 |
| APP_ORIGINS | Các origin được phép, phân cách dấu phẩy; nếu rỗng dùng origin của Host hiện tại |
| UNIPLAN_SECURE_COOKIE | 0 khi HTTP local, 1 khi HTTPS |
| TRUST_PROXY | false hoặc loopback; mặc định false |

Backend và Vite cùng đọc `.env.local` ở gốc repo; biến process có sẵn được ưu tiên. Không còn `UNIPLAN_DATABASE`. Dev dùng hai terminal `npm.cmd run dev:api` và `npm.cmd run dev`; mở http://127.0.0.1:5173, thêm đúng origin nếu đổi cổng. Contracts được build trước dev/typecheck/test của từng app; sau sửa contracts đang chạy dev, build lại package hoặc khởi động lại dev.

## Schema và transaction

- Nguồn chính: `apps/api/src/db/schema.ts`; SQL được review trong `apps/api/drizzle`. `database/schema.sql` và `legacy-auth-schema.sql` chỉ dành cho nguồn/fixture SQLite.
- `npm.cmd run db:generate` tạo migration khi schema đổi; review SQL rồi `npm.cmd run db:migrate`. Không dùng push hoặc tự chạy migration mỗi lần API khởi động. Migration đã áp dụng không sửa lịch sử.
- View `deadline_overview` được viết SQL thủ công ở cuối migration đầu tiên, dùng `statement_timestamp()`. View chưa được khai báo bằng Drizzle pgView; mọi thay đổi view phải có migration SQL riêng. Không xóa phần SQL này khi tạo lại baseline.
- Giữ integer identity, subject ID text, FK ghép theo owner, unique email không phân biệt hoa thường, partial unique học kỳ current và ràng buộc progress/completedAt.
- Instant là timestamptz, ngày học kỳ là date, giờ lặp là time. SQL projections chuẩn hóa về ISO UTC/HH:mm để giữ DTO cũ và ranh giới ngày UTC+7.
- AsyncLocalStorage giữ cùng connection trong transaction lồng nhau. Các request ghi dữ liệu học tập khóa dòng student trước khi đọc–kiểm–ghi, tuần tự hóa ghi trong một tài khoản; tài khoản khác không dùng cùng khóa này. Cập nhật profile cũng khóa student. Chưa có version để phát hiện form cũ giữa hai tab.
- scrypt chạy ngoài transaction. Đổi mật khẩu cập nhật có điều kiện hash cũ, xóa phiên cũ và tạo phiên mới trong cùng transaction.

## Auth, CSRF và HTTP

Cookie session vẫn HttpOnly/SameSite=Lax, token 32 byte, DB chỉ lưu SHA-256; TTL 12 giờ hoặc 30 ngày remember. Hash mật khẩu legacy được giữ nguyên.

`GET /api/auth/csrf` yêu cầu phiên và trả `{token}` 64 ký tự hex với no-store. Mọi request ghi có phiên, trừ register/login, yêu cầu `X-CSRF-Token` khớp session. Logout không có phiên vẫn trả 204. Origin/Sec-Fetch-Site được kiểm thêm. Client lấy CSRF vào bộ nhớ, chia sẻ bootstrap giữa các ghi đồng thời, xóa token khi đổi phiên và không tự retry mutation. Response CSRF/401 cũ không được áp lên phiên mới.

Zod kiểm body; helper Zod kiểm số/enum/ngày giờ/query và service kiểm nghiệp vụ. Lỗi giữ `message`, thêm `code/fieldErrors` khi phù hợp. Giữ body 96 KiB, import browser 1 MiB; JSON lỗi 400, quá lớn 413, sai Content-Type 415. Limiter theo IP + email trong process, tối đa 20 lần sai/15 phút; lần thành công không tiêu ngân sách lỗi. Chưa chia sẻ limiter giữa nhiều replica.

`GET /api/health` là liveness; `GET /api/ready` thử truy vấn bảng students, trả 503 nếu DB/schema chưa dùng được. Readiness này chưa xác minh toàn bộ migration version. SIGINT/SIGTERM đóng HTTP rồi pg pool, giới hạn 10 giây.

## Chuyển SQLite: lệnh và bằng chứng

Chỉ chạy vào PostgreSQL rỗng, dừng ghi nguồn trước lần chuyển cuối:

```powershell
npm.cmd run db:transfer -- --source data/nguon.sqlite --dry-run --report data/dry-run.json
npm.cmd run db:transfer -- --source data/nguon.sqlite --report data/transfer-report.json
```

CLI dùng SQLite backup API để chụp cả dữ liệu WAL vào `data/backups`, mở bản sao read-only rồi nhập theo FK trong một transaction. Mỗi bảng được so toàn bộ giá trị đã chuẩn hóa, ghi count và SHA-256; dry-run rollback; áp dụng thật đặt lại identity sequence. Đích có sinh viên sẽ bị từ chối, không nối/chèn đè. Credential hash được giữ; sessions bị bỏ, người dùng đăng nhập lại. Checklist lệch progress được báo riêng, không sửa lịch sử.

CLI từ chối đường dẫn report trùng nguồn SQLite/snapshot; đã có test bảo đảm file nguồn không đổi. Nếu dữ liệu đã commit nhưng ghi report thất bại, CLI báo rõ trạng thái này để tránh hiểu nhầm là rollback và chạy lại.

Trong phiên này đã chuyển `data/codex-review.sqlite` của bản demo sang DB `uniplan_app` tại 55432. Đây là DB đang phục vụ demo trước chuyển, không phải tuyên bố đã tìm/chuyển mọi file SQLite trên máy. Nguồn và backup được giữ trong data, không commit.

| Bảng | Số bản ghi đối chiếu |
| --- | ---: |
| students / credentials | 2 / 2 |
| semesters / subjects / class_slots | 4 / 16 / 25 |
| deadlines / checklist_items / calendar_events | 120 / 313 / 44 |
| notification_reads / imports | 0 / 1 |
| Tổng | 527 |

Dry-run và áp dụng thật đều verified=true, 0 mismatch checklist; bỏ 2 session cũ. Chi tiết/hash và đường dẫn snapshot ở `data/transfer-dry-run.json` và `data/transfer-report.json`. Dữ liệu phát sinh khi kiểm UI sau chuyển không thuộc snapshot đối chiếu ban đầu.

Sau khi đã mở ghi PostgreSQL, không quay lại SQLite cũ vì sẽ mất các thay đổi mới. Cần tạm dừng ghi và đối soát trước khi chọn phương án phục hồi. Bộ mẫu SQLite vẫn được đọc khi người dùng chủ động nạp mẫu; nó không còn là database vận hành.

## Kiểm chứng và test desktop

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run test:build
```

- Cài sạch bằng npm ci đạt; typecheck kiểm web/contracts/toàn bộ API cùng scripts/config TypeScript.
- 6 test client + 11 nhóm backend đạt; 11 nhóm chạy lại trên bản API biên dịch đạt, kèm HTTP phục vụ HTML/JS/CSS. Mỗi nhóm DB tạo PostgreSQL tạm tên uniplan_test_<random>, chạy migration và tự xóa; không chạy trên DB ứng dụng.
- API test bao gồm CRUD/tenant, ngày UTC+7, checklist/thống kê, imports rollback/persistence, exports, session/password, CSRF/origin, Zod/body errors, concurrent writes và failed-login limiter.
- Transfer fixture kiểm giữ hash đăng nhập, sequence, dry-run rỗng, full-value comparison, FK lỗi rollback, từ chối chạy lại và báo mismatch legacy.
- Browser desktop 1440×900 đã đăng nhập bằng credential chuyển từ SQLite, đọc dữ liệu cũ, tạo deadline và lưu checklist 50%, đánh dấu hoàn thành 100%. CSS nguồn không đổi; CSS build vẫn index-DVed7e7z.css.
- Mở lại deadline thử về 0%, bỏ chọn cả hai bước; reload sau khi khởi động lại API và cluster PostgreSQL riêng vẫn đọc được dữ liệu. Trang thống kê tải đủ các biểu đồ, không có alert lỗi hoặc tràn ngang ở viewport 1440×900. Bản ghi `Kiểm thử PostgreSQL desktop` được giữ để người dùng tự thử tiếp.
- Đã dùng pg_dump dạng custom rồi pg_restore vào một DB thử riêng: đối chiếu toàn bộ giá trị 11 bảng khớp, view có 121 deadline và lịch sử có 1 migration. Snapshot sau kiểm UI gồm 531 dòng (có thêm deadline/checklist/session so với nguồn chuyển ban đầu). Dump ở data/backups/postgres-*.dump; báo cáo count/hash ở data/postgres-restore-report.json. Đây là kiểm restore local, chưa phải lịch backup production.
- Dev Vite đọc đúng .env.local: HTML, main.tsx, /api/health và /api/ready qua proxy 5173 đều 200. Process dev thử đã dừng; bản build 3101 được giữ.
- npm audit --omit=dev: 0 lỗ hổng runtime tại lần kiểm. Drizzle Kit còn 4 cảnh báo moderate trong dependency dev; chưa dùng audit fix --force vì sẽ đổi phiên bản phá vỡ tương thích.

Để tự thử: mở http://127.0.0.1:3101, đăng nhập tài khoản cũ hoặc đăng ký tài khoản thử; tạo deadline với hai bước checklist, chọn một bước rồi lưu phải ra 50%; hoàn thành ra 100%, mở lại về 0%; reload và kiểm danh sách/thống kê/lịch. Đăng xuất rồi đăng nhập lại để kiểm client lấy token CSRF mới. Lưu thay đổi phải không có lỗi 403 với phiên hợp lệ.

## Chưa làm trong mốc này

M4 Router/Query/RHF, M5 Tailwind/Lucide, M6 Vitest/component/Playwright suite/CI/Docker/Caddy chưa triển khai. Kiểm browser trực tiếp không đồng nghĩa đã có Playwright suite trong repo. Chưa có production domain, lịch backup tự động hay quy trình vận hành nhiều replica.
