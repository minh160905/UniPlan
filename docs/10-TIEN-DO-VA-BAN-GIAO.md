# 10 — Tiến độ và bàn giao

Cập nhật 2026-12-03, giờ Việt Nam. Các mốc M1–M3 và font đã được người dùng commit/push ở phiên trước; thay đổi M4 hiện chưa commit/push.

## Trạng thái thực tế

| Mốc | Kết quả |
| --- | --- |
| M0 | Đã phân tích baseline 85ef221, viết tài liệu/kiến trúc/ERD/API/lộ trình |
| M1.1 | Đã tách npm workspaces web/api/contracts, khóa dependency |
| M1.2 | Đã chuyển toàn bộ frontend TS/TSX strict, giữ CSS và giao diện demo |
| M1.3 | Đã chuyển source API cùng scripts/config sang TS strict; không allowJs |
| M2 | Đã dùng Express, Zod contracts, session CSRF và client bootstrap token |
| M3 | Đã dùng PostgreSQL/pg/Drizzle, SQL migrations, service async, transfer có backup/đối chiếu |
| M4 | Đã triển khai React Router, TanStack Query, React Hook Form/Zod resolver; URL/bộ lọc, cache theo tài khoản và form giữ bản nháp |
| M5 | Tailwind/Lucide chưa chuyển; giữ CSS và icon demo |
| M6 | Vitest/Testing Library/Playwright suite/CI/Docker/Compose/Caddy chưa triển khai |

Giữ phạm vi desktop, không dùng shadcn/ui và không mang phân quyền nhóm TeamBoard sang UniPlan. Readiness/graceful shutdown đã làm trong M2/M3 dù hạ tầng M6 chưa có.

## Bằng chứng M4

- npm ci cài sạch, typecheck/build toàn workspace đạt; lazy import tách auth/layout thành chunk. Bản build 3101 đã kiểm link hash cũ, deep link/reload, route 404 và chuyển lại tài khoản demo; dev thử đã dừng, giữ bản build cho người dùng test tại `/deadlines?search=M4`.
- Backend build 11/11 nhóm đạt, HTTP smoke assets/SPA/API đạt; audit runtime 0 lỗ hổng. Kết quả, giới hạn và dữ liệu thử được ghi đầy đủ trong [14](14-M4-ROUTER-QUERY-VA-FORM.md).

- Đã kiểm 19 test frontend và 11 nhóm backend trên PostgreSQL, toàn bộ đạt. Chi tiết cache/session guards và form resolver ở [14](14-M4-ROUTER-QUERY-VA-FORM.md).
- Browser desktop: login trở lại URL/bộ lọc, tạo/sửa deadline, checklist 50% → 100% → mở lại 0%, Back/Forward modal, giữ checklist nháp qua refetch.
- Đăng ký tài khoản thử riêng; tạo học kỳ/môn/lịch tuần/sự kiện, kiểm lỗi ngày/giờ/lịch trùng và giữ nội dung khi lỗi; cập nhật hồ sơ, đổi mật khẩu và lưu tùy chọn với CSRF mới. Dữ liệu của tài khoản demo trước không xuất hiện trong tài khoản mới.
- Giữ Open Sans và bố cục/CSS demo; chỉ thêm style nhỏ cho lỗi theo trường. CSS hash mới là hệ quả của phần này, không còn dùng hash CSS cũ làm tiêu chí bản build hiện tại.

## Bằng chứng M1–M3 (lịch sử)

- npm ci cài sạch; typecheck web/contracts/API/scripts/config đạt; build web/API đạt.
- npm test: 6 test client và 11 nhóm API/DB đạt. npm run test:build: 11 nhóm đạt trên API biên dịch, thêm HTTP smoke HTML/JS/CSS.
- Tests tạo/migrate/xóa PostgreSQL tạm qua role test có CREATEDB; không dùng DB ứng dụng. Có test hai tài khoản, CSRF/origin, body/Zod errors, concurrent writes, session revocation, imports rollback và legacy transfer.
- Đã dừng server SQLite demo, backup qua SQLite backup API rồi chuyển data/codex-review.sqlite sang DB uniplan_app tại 127.0.0.1:55432. So toàn bộ giá trị 10 bảng, tổng 527 bản ghi, verified=true; giữ hash mật khẩu, bỏ 2 session; 0 mismatch checklist. Nguồn SQLite và snapshot còn nguyên trong data/.
- Bản build đã mở ở http://127.0.0.1:3101, đọc/ghi PostgreSQL. Browser desktop 1440×900 đăng nhập bằng credential cũ, đọc dữ liệu chuyển, tạo deadline, checklist 50%, hoàn thành 100%. Process có thể hết khi đóng môi trường; chạy lại theo tài liệu 13.
- CSS nguồn giữ nguyên; hash CSS build index-DVed7e7z.css. Không thay bố cục trong mốc backend.
- Đã khởi động lại cluster PG riêng và API, reload vẫn có dữ liệu/phiên. pg_dump → pg_restore vào DB tạm đối chiếu khớp 11 bảng, 531 dòng sau kiểm UI, view 121 deadline và 1 migration; báo cáo trong data/postgres-restore-report.json. Vite dev/proxy 5173 đã smoke 200 và dừng.
- npm audit --omit=dev: 0 lỗ hổng runtime. Drizzle Kit còn 4 cảnh báo moderate trong dependency dev; không dùng audit fix --force.

Chi tiết công nghệ, lệnh, giới hạn và báo cáo: **[13 — Backend và PostgreSQL](13-BACKEND-POSTGRESQL.md)**. Tài liệu 11/12 lưu lịch sử M1.1/M1.2, không dùng cấu hình SQLite cũ để chạy bản hiện tại.

## Bước tiếp theo

Trước M4, theo yêu cầu mới đã thống nhất font toàn ứng dụng sang **Open Sans**, thay Be Vietnam Pro và font riêng Georgia. Font WOFF2 được lưu trong repo, phục vụ cùng web và có giấy phép OFL; đây là thay đổi CSS chủ đích sau mốc M3. Giữ nguyên phân cấp cỡ chữ/độ đậm. Build web và kiểm tra font/tiếng Việt trên các trang desktop đạt; trình duyệt được trả về kích thước cửa sổ bình thường.

1. Người dùng test M4 theo [14](14-M4-ROUTER-QUERY-VA-FORM.md): URL/bộ lọc, modal Back/Forward, validation, checklist, logout/login đổi tài khoản.
2. M5 chuyển Tailwind/Lucide từng màn hình sau khi có baseline desktop sáng/tối.
3. M6 hoàn thiện test UI/E2E, CI và hạ tầng triển khai/backup production.

## Giới hạn cần nhớ

Database chuyển lần này là DB demo đang phục vụ trước đó, không phải mọi SQLite trên máy. Bản ghi mới sau cutover chỉ nằm trong PostgreSQL; không quay lại SQLite cũ để sửa lỗi. Chưa có version chống form cũ ghi đè giữa hai tab, limiter chia sẻ nhiều replica, phân trang API hoặc nhập lại JSON backend. Domain, proxy production và lịch lưu backup sẽ chốt khi có môi trường thật.

Khi thay dependency/API/schema/cách chạy, cập nhật tài liệu liên quan và ghi bằng chứng kiểm tra. Không đánh dấu công nghệ đã triển khai chỉ vì có tên trong thiết kế.
