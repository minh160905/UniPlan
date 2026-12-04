# 16 — M6: Kiểm thử, CI và Docker

Cập nhật 2026-12-04, giờ Việt Nam. Test/Compose/Caddy đã kiểm chứng local và GitHub Actions đã xanh cả hai job trên Ubuntu. Link run và commit được ghi ở [10](10-TIEN-DO-VA-BAN-GIAO.md). Chưa triển khai DB online, domain hoặc Vercel.

## Các lớp kiểm thử

| Lớp | Lệnh | Phạm vi |
| --- | --- | --- |
| Kiểm kiểu/build | `npm.cmd run build` | Contracts → web/API, source/config/script TS strict |
| Kiểu E2E | `npm.cmd run typecheck:e2e` | Fixture/spec/config; chạy sau build API |
| Frontend Vitest | `npm.cmd run test -w @uniplan/web` | 22 test client, cache/session, form, component |
| API Vitest | `npm.cmd run test -w @uniplan/api` | 11 nhóm API, owner/CSRF, migration/transfer, transaction/nghiệp vụ |
| API biên dịch | `npm.cmd run test:build` | 11 nhóm trên dist, thêm HTTP smoke HTML/JS/CSS |
| Playwright | `npm.cmd run test:e2e` | 4 luồng × 2 desktop = 8 bài |
| Toàn bộ ứng dụng | `npm.cmd run verify` | Build → kiểu E2E → test → test:build → E2E |
| Docker HTTP | `npm.cmd run docker:verify` | Proxy, auth/CSRF, ghi, restart, backup/restore |
| Docker HTTPS | `npm.cmd run docker:tls:verify` | HTTPS local, cookie Secure/HttpOnly/SameSite, CSRF |

Vitest thay runner node:test, giữ assertion nghiệp vụ trước đó. Component tests dùng Testing Library/user-event/jsdom: lỗi server vẫn giữ bản nháp và gửi lại đúng payload; checklist nháp không mất khi refetch; keyboard/focus của modal.

Playwright dùng Chromium, 1440×900 và 1280×720; không có project mobile. Kiểm auth validation/return URL/đổi tài khoản, deadline/checklist/status/duplicate/deep links, bộ lọc/calendar/statistics/export/theme, đổi mật khẩu và CSRF mới. Report/ảnh/trace nằm trong `playwright-report`, `test-results`; trace giữ khi lỗi.

```powershell
npm.cmd ci
npm.cmd run db:local
npm.cmd run test:e2e:install
npm.cmd run verify
# Xem report:
npx.cmd playwright show-report
```

Trên Linux cài browser cùng hệ điều hành bằng `npx playwright install --with-deps chromium`. Mỗi worker tạo/migrate/xóa DB `uniplan_test_<random>` qua role test có CREATEDB; `TEST_DATABASE_URL` phải khác DB ứng dụng. E2E tự khởi động API dist ở cổng ngẫu nhiên, phục vụ web dist; không cần giữ server dev/demo chạy. Fixture tự đăng ký tài khoản giả, không cần mật khẩu thật. Các file test API/helper cũ vẫn là `.mjs`; source ứng dụng và script vận hành API vẫn TS strict. `allowJs` chỉ bật trong config kiểm fixture E2E để đọc helper JS, không bật cho ứng dụng.

## Luồng CI

`.github/workflows/ci.yml` chạy push, pull_request và workflow_dispatch, quyền `contents: read`, action khóa SHA. Hai job độc lập:

```mermaid
flowchart LR
  G[Push hoặc pull request] --> A[npm ci + build + kiểm kiểu]
  A --> B[Vitest nguồn + dist + audit runtime]
  B --> C[Chromium desktop E2E]
  C --> R[Report và trace, giữ 7 ngày]
  G --> D[Build Docker images]
  D --> E[DB healthy → migrate → API healthy → Caddy]
  E --> F[Ghi dữ liệu → restart → backup → restore DB tạm]
  F --> H[HTTPS local + Secure cookie + CSRF]
  H --> X[Dọn stack CI riêng]
```

Job checks dùng PostgreSQL service với credential chỉ dành cho CI và database ứng dụng giả không được sử dụng. Docker job tự sinh password ngẫu nhiên, dùng Compose project theo run ID; cleanup `down -v` chỉ trong runner CI dùng một lần. Không upload `.env`, dump hoặc DB người dùng. CI chưa có ESLint/Prettier; quality gate hiện là strict typecheck, test, build và runtime audit.

## Chạy Docker trên máy cá nhân

Yêu cầu Docker Desktop/Engine đang chạy, Linux containers; không cần PostgreSQL hay Node trong image host ngoài Node dùng cho scripts kiểm thử.

```powershell
npm.cmd ci
npm.cmd run docker:init
npm.cmd run docker:up
npm.cmd run docker:verify
```

Mở **http://127.0.0.1:8080**. Đăng ký tài khoản thử mới, vào Hồ sơ & cài đặt để nạp dữ liệu mẫu. DB trong volume Docker độc lập với demo PG tại 55432/ứng dụng 3101. Không tự sao chép dữ liệu cũ sang Docker.

`docker:init` chỉ tạo `.env.docker.local` khi chưa có, sinh hai password ngẫu nhiên và cổng 8080/8443. Không commit file này. `HTTP_PORT` / `HTTPS_PORT` đổi được trước khi up; thay password trong file không tự đổi password role của volume đã khởi tạo.

| Service | Trách nhiệm |
| --- | --- |
| db | PostgreSQL 17, volume `postgres_data`; init admin/app role riêng, app không có SUPERUSER/CREATEDB/CREATEROLE |
| migrate | API image chạy `dist/commands/migrate.js` một lần, xong mới cho API chạy |
| api | Node 24.14, dependency runtime, user node, root filesystem chỉ đọc, tmpfs /tmp, shutdown signal |
| web | Caddy phục vụ Vite dist và proxy giữ `/api`, cùng origin |

Chỉ web mở cổng loopback. API/DB nằm trong mạng Compose. Assets hash cache một năm; index no-cache; asset/API thiếu trả 404, deep link frontend trả SPA. Khi update chạy lại `docker:up` để build và migrate. Migration thay đổi dữ liệu cần backup/review SQL trước khi update; không tự quay image cũ nếu schema không tương thích.

```powershell
docker compose --env-file .env.docker.local ps -a
docker compose --env-file .env.docker.local logs --tail 50 api migrate
npm.cmd run docker:down
```

`docker:down` giữ volume. Không dùng `down -v` để xử lý lỗi trên máy có dữ liệu cần giữ. Không xóa `.env.docker.local` khi còn dùng volume cũ. Base images được khóa digest; khi cập nhật image cần đổi digest có review và chạy lại kiểm chứng.

## Backup và thử phục hồi

```powershell
npm.cmd run docker:backup
```

Script dump custom format vào `data/backups`, copy ra ngoài volume chính, tạo DB phục hồi tên ngẫu nhiên trong chính service db, restore dưới role app và so count/hash nội dung của toàn bộ bảng/view public + Drizzle journal. Cuối cùng xóa đúng DB tạm và file dump tạm trong container; giữ dump ở host và `data/docker-restore-report.json`. Không restore đè DB đang chạy. `docker:verify` cũng làm bước này sau kiểm restart và tạo dữ liệu giả riêng.

Để so hash chính xác, chạy lúc không có người dùng ghi dữ liệu giữa phép lấy fingerprint và pg_dump. Backup chứa dữ liệu và hash mật khẩu: lưu ở nơi riêng có kiểm soát truy cập; bản sao trên cùng ổ chỉ dùng cho kiểm chứng local. Chưa có lịch backup, lưu trữ ngoài máy, mã hóa hoặc chính sách retention tự động. Khi phục hồi sự cố thật, dựng đích riêng, kiểm dữ liệu/sequence/login rồi mới đổi cấu hình; không thay DB nguồn trước khi xác minh.

## HTTPS cục bộ

```powershell
npm.cmd run docker:tls:up
npm.cmd run docker:tls:verify
```

Mở https://localhost:8443. Caddy dùng CA nội bộ nên trình duyệt chưa trust sẽ hiện cảnh báo; kiểm tự động chỉ bỏ kiểm certificate cho HTTPS local. Không tắt kiểm TLS toàn máy. API bật cookie Secure và chỉ tin origin HTTPS này. TLS overlay dùng cho diễn tập local, chưa phải cấu hình domain public.

Trả về HTTP bằng `docker compose --env-file .env.docker.local -f compose.yaml up -d --wait`. `docker:up` cũng dùng cấu hình HTTP mặc định và build lại. Dữ liệu/volume giữ nguyên.

## Tự test giao diện

1. Mở HTTP 8080, đăng ký tài khoản mới; nạp mẫu trong Hồ sơ & cài đặt.
2. Xem 7 trang, đổi sáng/tối; chữ vẫn Open Sans, bố cục desktop giữ chuẩn.
3. Tạo deadline và checklist hai bước, hoàn thành một bước → 50%, hoàn thành → 100%, mở lại → 0%.
4. Mở modal, thử Tab/Shift+Tab/Escape, kiểm focus về nút mở; reload URL chi tiết vẫn mở đúng modal.
5. Đăng xuất/đổi tài khoản: không thấy dữ liệu của tài khoản trước. Restart bằng Compose rồi đăng nhập lại và kiểm dữ liệu còn nguyên.

Sau khi hạ tầng ổn định, tiếp tục bổ sung nghiệp vụ với tests tương ứng. Online DB/Vercel/domain, email nhắc việc, reset password, phân trang và nhiều replica cần thiết kế riêng; CI/Docker không đồng nghĩa mọi tính năng sản phẩm đã hoàn thiện.
