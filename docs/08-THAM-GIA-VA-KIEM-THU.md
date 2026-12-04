# 08 — Hướng dẫn tham gia và kiểm thử

## Bắt đầu với mã hiện tại

M6 đã có `npm.cmd run verify`, `test:e2e` và Docker. Xem [16](16-M6-KIEM-THU-CI-VA-DOCKER.md) để chạy toàn bộ kiểm thử hoặc mở stack mới tại HTTP 8080. Hướng dẫn PostgreSQL local bên dưới tiếp tục dùng cho demo 3101; hai DB độc lập.

Đọc [mục lục](README.md), [tiến độ](10-TIEN-DO-VA-BAN-GIAO.md), kiểm `git status` trước khi sửa. Các thay đổi chưa commit có thể là công việc đang diễn ra; không reset hoặc ghi đè để làm sạch repo.

Từ thư mục UniPlan, dùng Node.js nhánh 24, từ 24.14 trở lên (khớp engines trong package.json). Trong PowerShell dùng npm.cmd nếu npm.ps1 bị chặn:

```powershell
npm.cmd ci
npm.cmd run db:local
npm.cmd run db:migrate
npm.cmd test
npm.cmd run build
npm.cmd start
```

Mở http://127.0.0.1:3101 với cấu hình local được sinh. Yêu cầu PostgreSQL 17 binary trên Windows; db:local tạo cluster riêng ở 55432. PostgreSQL bên ngoài dùng .env.local theo .env.example; xem [13](13-BACKEND-POSTGRESQL.md). Đăng ký tài khoản giả, nạp mẫu trong Hồ sơ & cài đặt nếu cần. Không có tài khoản mẫu kèm mật khẩu được cung cấp để đăng nhập.

Dev hiện tại chạy hai terminal:

```powershell
npm.cmd run dev:api
```

```powershell
npm.cmd run dev
```

Mở http://127.0.0.1:5173; Vite proxy /api theo UNIPLAN_PORT. Hai process đọc .env.local ở gốc; DB vận hành là PostgreSQL. Không xóa data/postgres hoặc SQLite nguồn để sửa lỗi UI.

## Lệnh đã có ở M1.1

`dev:web`, `dev:api`, `typecheck`, `typecheck:web`, `typecheck:api`, `test`, `build`, `build:web`, `build:api`, `preview:web` và `start` đã có. Sau build có thêm `test:build` để chạy cùng test trên backend đã biên dịch và kiểm HTML/JS/CSS. `dev`/`preview` giữ làm alias để tương thích hướng dẫn cũ.

Sau M1.3–M3, TypeScript strict kiểm web/contracts/toàn bộ API cùng script/config TS. Backend không còn allowJs. Đã có db:local, db:generate, db:migrate, db:transfer; xem [13](13-BACKEND-POSTGRESQL.md).

## Lệnh đích sau các mốc tiếp theo

Các script sau chưa có; bổ sung khi tới mốc triển khai tương ứng.

| Script dự kiến | Công dụng |
| --- | --- |
| lint / format:check | Kiểm quy tắc code và định dạng |
| test:integration | Chưa có alias riêng; npm test đã chạy Vitest với PostgreSQL tạm |
| db:seed | Nạp dữ liệu giả vào đúng DB được chỉ định |

Không thêm script giả hoặc ghi nhận test đã tồn tại chỉ vì tên nằm trong bảng. Runner hiện tại là Vitest; Playwright desktop đã có và được mô tả trong tài liệu 16.

## Quy trình làm một tính năng

1. Xác định hành vi và quyền; đọc quy tắc ở tài liệu 04–06. Nếu đổi API/schema, cập nhật thiết kế trước phần code phụ thuộc.
2. Viết/chỉnh Zod contract, service và repository; đảm bảo owner và transaction.
3. Frontend gọi API qua fetch wrapper có CSRF. Query/RHF đã triển khai ở M4 với Query key theo tài khoản/bộ lọc và lỗi form theo trường; xem [14](14-M4-ROUTER-QUERY-VA-FORM.md).
4. Hiển thị đủ loading, empty, error, success; lỗi submit giữ nội dung nhập, ngăn submit lặp khi đang xử lý.
5. Viết test hành vi và các nhánh có rủi ro, chạy kiểm tra phù hợp.
6. Đổi UI thì mở đúng trang desktop để kiểm tra, đối chiếu sáng/tối và modal. Không làm kiểm tra mobile trong phạm vi hiện tại.
7. Cập nhật tài liệu liên quan, ghi bằng chứng và việc còn lại vào 10; review diff, loại file sinh ra/bí mật khỏi thay đổi.

## Chiến lược test đích

```mermaid
flowchart TB
  U[Vitest unit: nghiệp vụ và date helpers] --> I[Vitest integration: Express và PostgreSQL test]
  C[Testing Library: form và trạng thái UI] --> E[Playwright desktop: luồng người dùng thật]
  I --> E
  S[Typecheck + ESLint + format] --> B[Build web và API]
  E --> G[CI gate]
  B --> G
```

Đây là các lớp kiểm chứng bổ trợ, không phải mọi test phải gọi nhau. jsdom không thay browser thật để kiểm cookie/CSRF. SQLite không thay PostgreSQL trong integration khi đã port vì transaction, SQL và constraint khác nhau.

| Phần | Các ca quan trọng |
| --- | --- |
| Auth | Đăng ký/login sai/đúng, remember, reload, hết hạn, logout, đổi mật khẩu thu hồi phiên |
| Phân tách tài khoản | Người B không đọc/sửa/xóa/duplicate/import/export dữ liệu A |
| Dữ liệu | CRUD, duplicate, cascade, chuyển current; unique/foreign key; rollback khi lỗi |
| Checklist | Sửa progress không lệch checklist; lưu lại không nhảy tiến độ; hoàn thành/mở lại/xóa bước cuối |
| Thời gian | UTC+7 đầu/cuối ngày, tháng/năm, overdue và datetime có/thiếu offset |
| Thống kê | Bài nộp trễ hoàn thành hôm nay; bộ lọc ngày/học kỳ; weekly/activity/streak |
| Cache | CRUD cập nhật dashboard/calendar; đổi filter không hiện response cũ; logout xóa cache |
| Form | Lỗi trường, lỗi server, giữ dữ liệu, disable submit; modal bàn phím/focus |
| Xuất/nhập | JSON/CSV/ICS đúng; CSV formula; rollback import; không nhầm DB mẫu và DB thật |
| Vận hành | Restart giữ dữ liệu, migration từ rỗng/nâng cấp, restore DB riêng, proxy HTTPS và CSRF |

Sau Google, NV-01/NV-02/NV-03 và M7.4, suite có 30 test frontend, 39 nhóm backend và 24 bài Playwright desktop; bằng chứng chạy thực tế theo [10](10-TIEN-DO-VA-BAN-GIAO.md), phạm vi mới theo [21](21-M74-KIEM-THU-NGHIEP-VU.md). Fixture tạo/migrate/xóa DB PostgreSQL tạm qua TEST_DATABASE_URL, tên DB nền bắt đầu uniplan_test và khác DB ứng dụng; role test cần CREATEDB. Đóng pool trước dispose; fixture DROP không FORCE và đóng pool quản trị kể cả khi lỗi, không cần tăng quyền role app. SQLite chỉ dùng ở seed/fixture chuyển dữ liệu. Assertion nghiệp vụ trước khi chuyển runner được giữ. Không đổi expected chỉ để test xanh khi chưa xác định đó là thay đổi hành vi chủ đích.

## Desktop và review

- Mốc tham chiếu ban đầu: viewport 1440×900; kiểm thêm 1280×720 cho các trang/bảng/modal bị ảnh hưởng. Đây là tiêu chí thiết kế cần áp dụng ở các mốc sau, không phải tuyên bố mọi màn hình hiện đã đạt.
- Kiểm giao diện sáng/tối, overflow, chữ tiếng Việt, cuộn trang, modal không vượt vùng nhìn, thao tác keyboard/focus và thông báo lỗi.
- Không tự thiết kế lại bố cục chỉ vì chuyển CSS sang Tailwind; chụp baseline trước từng màn hình.
- Ưu tiên thay đổi theo một luồng hoàn chỉnh. PR mô tả vấn đề, hành vi sau sửa, kiểm tra đã chạy và giới hạn; không chỉ liệt kê package.
- Thay migration cần người review hiểu mất dữ liệu/cascade/unique; migration đã áp dụng không sửa lại lịch sử, tạo migration tiếp theo.
- Trước merge cần typecheck, lint, test và build phù hợp với mốc đã có script. Ghi rõ bước chưa có/chưa chạy, không suy diễn build thành công là toàn bộ nghiệp vụ đạt.
