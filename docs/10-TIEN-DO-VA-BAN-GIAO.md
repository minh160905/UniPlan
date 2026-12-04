# 10 — Tiến độ và bàn giao

Cập nhật 2026-12-04, giờ Việt Nam. M1–M4 và font đã commit/push ở phiên trước. M5–M6 thực hiện trên nhánh `codex/m5-m6-tailwind-tests-docker`.

**M5–M6 hoàn thành, đã merge PR #1 vào main (`2836f93`).** [GitHub Actions run 47288822583](https://github.com/minh160905/UniPlan/actions/runs/47288822583) xanh cả `checks` và `docker` trên commit code `17a40d1`. Google cũng đã merge [PR #2](https://github.com/minh160905/UniPlan/pull/2) vào main (`aec7011`), [CI của PR](https://github.com/minh160905/UniPlan/actions/runs/47305212693) đạt cả hai job.

## Bổ sung NV-01/NV-02

NV-01/NV-02 đã merge [PR #3](https://github.com/minh160905/UniPlan/pull/3), main `ebb7aa8`; người dùng xác nhận CI xanh và thử thông báo xung đột thành công. Kiểm import frontend cũ trước ghi, giữ completedAt gốc và chống ghi đè bản cũ cho học kỳ/môn/deadline/sự kiện, status/checklist và delete. Migration 0002 thêm version/trigger; API bắt buộc X-Record-Version khi sửa/xóa, UI giữ nháp và chỉ tải bản mới sau xác nhận. Hướng dẫn/evidence tại [19](19-NV01-NV02-TOAN-VEN-VA-XUNG-DOT.md). Local: 27 frontend, tổng suite 25 API source/dist; 14 E2E desktop đạt.

## Bổ sung NV-03

Đã merge [PR #4](https://github.com/minh160905/UniPlan/pull/4) vào main (`6dacc98`) theo yêu cầu chủ dự án. [CI nhánh](https://github.com/minh160905/UniPlan/actions/runs/47316598647) và [CI PR](https://github.com/minh160905/UniPlan/actions/runs/47316607988) đều xanh cả checks và docker trước merge.

Nhánh `codex/json-snapshot-restore` bổ sung phục hồi JSON version 1 theo lựa chọn của chủ dự án: **nhập thêm vào cả tài khoản đã có dữ liệu**. Có xem trước số lượng, tên/kỳ current sẽ đổi, xác nhận, lịch sử nhập; tạo ID mới và giữ UTC/completedAt/checklist. Token xem trước gắn owner/nội dung/kế hoạch, hết hạn 10 phút; chặn nhập lặp và rollback toàn bộ khi lỗi. Không nhập profile/credentials/Google/session/settings. Migration 0003 chỉ thêm hai bảng preview/receipt. Hợp đồng, sơ đồ, giới hạn và cách test ở [20](20-NV03-PHUC-HOI-JSON.md).

Build/typecheck toàn workspace và E2E đạt; 30 frontend, 32 API source + 32 dist và HTTP smoke đạt. Kiểm thử phát hiện và đã sửa lỗi chọn lại cùng tệp sau phục hồi; đã chạy lại typecheck web, 30 frontend và toàn bộ 18 E2E desktop, đều đạt. Docker build/migrate healthy; phục hồi JSON qua Caddy HTTP/HTTPS, chống trùng, Secure cookie, restart và backup/restore khớp 17 bảng/view đạt. Runtime audit 0 lỗ hổng. Backup trước migration khớp 15 bảng/view, dump giữ trong data/backups (gitignore). Đã trả Docker về HTTP localhost:8080. CI/PR của thay đổi mới theo GitHub; CI cũ không thay cho kiểm chứng NV-03.

## Trạng thái thực tế

M7.4 thực hiện trên nhánh `codex/business-regression-coverage` từ main `6dacc98`: bổ sung 5 nhóm API và 6 E2E desktop cho nhắc việc, xóa dây chuyền và biên lịch/ICS. Tái hiện lỗi quyền khi dọn DB ở test-build: bỏ DROP FORCE không cần thiết, dispose idempotent và đóng pool trong finally; thêm 2 nhóm kiểm dọn DB/client còn hoạt động/nhiều pool. Tài liệu [21](21-M74-KIEM-THU-NGHIEP-VU.md) ghi quy tắc, cách chạy và giới hạn oracle ICS. Không có migration, dependency hay thay đổi hành vi sản phẩm trong mốc này.

Local `npm.cmd run verify` sau sửa fixture đạt toàn bộ: build/typecheck các workspace và E2E, 30 frontend, 39 API source + 39 API dist, HTTP smoke HTML/JS/CSS và 24 E2E desktop. Teardown hoàn tất không cần tăng quyền test/app. CI/PR của nhánh mới theo GitHub; không dùng kết quả CI NV-03 thay cho M7.4.

| Mốc | Kết quả |
| --- | --- |
| M0 | Đã phân tích baseline 85ef221, viết tài liệu/kiến trúc/ERD/API/lộ trình |
| M1.1 | Đã tách npm workspaces web/api/contracts, khóa dependency |
| M1.2 | Đã chuyển toàn bộ frontend TS/TSX strict, giữ CSS và giao diện demo |
| M1.3 | Đã chuyển source API cùng scripts/config sang TS strict; không allowJs |
| M2 | Đã dùng Express, Zod contracts, session CSRF và client bootstrap token |
| M3 | Đã dùng PostgreSQL/pg/Drizzle, SQL migrations, service async, transfer có backup/đối chiếu |
| M4 | Đã triển khai React Router, TanStack Query, React Hook Form/Zod resolver; URL/bộ lọc, cache theo tài khoản và form giữ bản nháp |
| M5 | Đã chuyển Tailwind/Lucide, giữ Open Sans/bố cục demo desktop; 32 trạng thái đối chiếu không lệch thuộc tính/layout |
| M6 | Vitest/Testing Library/Playwright, workflow CI và Docker/Compose/Caddy đã kiểm chứng local; GitHub Actions checks + docker đều xanh |

Giữ phạm vi desktop, không dùng shadcn/ui và không mang phân quyền nhóm TeamBoard sang UniPlan. Readiness/graceful shutdown đã làm trong M2/M3, trước khi triển khai hạ tầng M6.

## Bằng chứng M5–M6

- Cài sạch `npm ci` đạt; `npm run verify` đạt gồm typecheck/build, kiểm kiểu E2E, 22 test frontend, 11 nhóm API source, 11 nhóm API dist và HTTP smoke assets, 8 bài Playwright trên desktop 1440×900/1280×720.
- Baseline trước chuyển CSS so với bản sau chuyển: 32 trạng thái, 0 sai lệch vị trí/kích thước/thuộc tính CSS đã chọn. Có xem ảnh sáng/tối và modal; SVG Lucide thay có chủ đích. Bằng chứng local ở `data/m5-baseline`, `data/m5-compare`.
- Modal giữ focus qua Tab/Shift+Tab, Escape đóng/trả focus. Component/E2E kiểm form giữ nháp khi lỗi, checklist giữ nháp qua refetch, đổi tài khoản, đổi mật khẩu/CSRF mới.
- Docker Linux images build được, PostgreSQL → migrate → API → Caddy healthy. HTTP 8080 ghi dữ liệu, restart DB/API vẫn giữ session/deadline/checklist. Role app không có SUPERUSER/CREATEDB/CREATEROLE.
- Dump custom format ra host, restore sang DB tên ngẫu nhiên dưới role app: count/hash nội dung 13 bảng/view gồm migration journal khớp; xóa DB phục hồi, giữ dump/report trong `data/`.
- HTTPS local 8443 qua Caddy internal CA: cookie Secure/HttpOnly/SameSite, CSRF thiếu trả 403, đăng xuất/đăng nhập và deep link/asset/API 404 đúng. Đã trả cấu hình về HTTP cho người dùng test.
- Workflow GitHub Actions có job ứng dụng (PG test riêng, Vitest/build/desktop E2E/audit) và job Docker (restart/restore/TLS). Run 47288822583 đã hoàn tất success cả hai job trên Ubuntu; bước E2E, test:build, docker:verify và docker:tls:verify đều success. Runtime audit local và CI: 0 lỗ hổng; 4 moderate của dependency dev Drizzle Kit vẫn giữ như trước, không force upgrade.
- Hướng dẫn chi tiết: [15](15-M5-TAILWIND-VA-LUCIDE.md), [16](16-M6-KIEM-THU-CI-VA-DOCKER.md). Chưa có ESLint/Prettier, DB online/Vercel hay backup theo lịch ngoài máy.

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

## Ghi nhận lịch sử sau M6, trước NV-01/NV-02/NV-03

Theo yêu cầu bổ sung sau rà soát, nhánh `codex/google-sign-in` đã có Google Identity Services, xác minh ID token/nonce phía backend, tạo tài khoản Google-only và liên kết chủ động cho tài khoản local. Tài liệu API/cấu hình ở [18](18-DANG-NHAP-GOOGLE-VA-API.md). Local verify đạt 26 frontend, 18 API source + 18 dist, 10 E2E desktop; migration nâng cấp từ 0000 giữ credential/session đã có. Docker build/healthy, backup trước migration và verify sau migration đạt, phục hồi khớp 15 bảng/view; runtime audit 0. **Đã cấu hình Client ID local/Docker và chủ dự án xác nhận đăng nhập Google thật thành công trên localhost sau khi sửa origin**. Người dùng đã xác nhận thử tạo dữ liệu, đăng xuất/đăng nhập Google lại ổn trên localhost. Xác nhận live này tách biệt với provider giả lập trong test; chưa nghiệm thu domain online. Bản Google được bàn giao trên nhánh riêng; trạng thái commit/CI/PR được ghi ở mục bàn giao Google khi có kết quả thực tế. CI xanh của M5–M6 không thay cho CI của thay đổi Google. Các phát hiện NV-01/NV-02/NV-03 ở tài liệu 17 chưa được sửa trong mốc Google.

Đã rà soát nghiệp vụ trên main sau merge M5–M6 (2026-12-04): [17 — Rà soát và ưu tiên](17-RA-SOAT-NGHIEP-VU-VA-UU-TIEN.md). Đã tái hiện lệch checklist/progress khi import legacy và ghi đè trạng thái từ form cũ; JSON export hiện chưa có luồng import trở lại. Đây là kết quả rà, chưa triển khai M7.

Trước M4, theo yêu cầu mới đã thống nhất font toàn ứng dụng sang **Open Sans**, thay Be Vietnam Pro và font riêng Georgia. Font WOFF2 được lưu trong repo, phục vụ cùng web và có giấy phép OFL; đây là thay đổi CSS chủ đích sau mốc M3. Giữ nguyên phân cấp cỡ chữ/độ đậm. Build web và kiểm tra font/tiếng Việt trên các trang desktop đạt; trình duyệt được trả về kích thước cửa sổ bình thường.

1. Người dùng mở HTTP 8080 và test theo [16](16-M6-KIEM-THU-CI-VA-DOCKER.md); xem diff nhánh M5–M6 trước khi merge main.
2. Hoàn thiện nghiệp vụ còn thiếu theo ưu tiên sản phẩm, cập nhật contract/test cùng mỗi tính năng.
3. Khi chức năng ổn định mới chuyển DB online và thiết kế deploy Vercel/API; chưa thực hiện ở đợt này.

## Giới hạn cần nhớ

Bước tiếp theo hiện tại: hoàn tất kiểm chứng M7.4 theo tài liệu 21, rồi chốt danh sách chức năng phát hành với chủ dự án. DB online/Vercel vẫn để sau khi nghiệp vụ ổn định; chưa cần tạo dịch vụ ngoài trong mốc kiểm thử này.

Database chuyển lần này là DB demo đang phục vụ trước đó, không phải mọi SQLite trên máy. Bản ghi mới sau cutover chỉ nằm trong PostgreSQL; không quay lại SQLite cũ để sửa lỗi. Đã có version chống form cũ ghi đè và phục hồi JSON bổ sung; mỗi graph snapshot nhập tối đa một lần/tài khoản, chưa có ghi đè/hoàn tác/import chọn lọc. Chưa có limiter chia sẻ nhiều replica hoặc phân trang API. Domain, proxy production và lịch lưu backup sẽ chốt khi có môi trường thật.

Khi thay dependency/API/schema/cách chạy, cập nhật tài liệu liên quan và ghi bằng chứng kiểm tra. Không đánh dấu công nghệ đã triển khai chỉ vì có tên trong thiết kế.
