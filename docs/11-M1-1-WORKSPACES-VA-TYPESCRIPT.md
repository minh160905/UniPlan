# 11 — M1.1: Workspaces và nền TypeScript

> Tài liệu lịch sử của mốc này. Backend/DB đã tiếp tục sang M1.3–M3; dùng [13](13-BACKEND-POSTGRESQL.md) cho lệnh chạy/cấu hình hiện tại. Các giới hạn MJS/SQLite ở dưới mô tả lúc hoàn thành mốc cũ.


Trạng thái: **đã triển khai bước đầu của M1**. M1 chưa hoàn tất chuyển toàn bộ ứng dụng sang TypeScript.

Đây là bản ghi tại mốc M1.1. **M1.2 đã chuyển xong frontend TS/TSX strict**; phạm vi kiểm kiểu và bước tiếp theo hiện tại xem [12](12-M1-2-FRONTEND-TYPESCRIPT.md) và [tiến độ](10-TIEN-DO-VA-BAN-GIAO.md).

## Mục đích và thay đổi

Tách nơi đặt frontend/backend/contracts trước khi thay router, ORM hay CSS. Bước này giữ giao diện demo desktop, nghiệp vụ, SQLite, cookie và các test đã có để dễ xác định lỗi do đường dẫn/build.

```text
UniPlan/
├── apps/web/
│   ├── src/                 main.tsx; các component JSX/client.js/CSS giữ lại
│   ├── index.html
│   ├── vite.config.ts
│   ├── tsconfig.json, tsconfig.node.json
│   └── package.json
├── apps/api/
│   ├── src/                 server.ts; HTTP/nghiệp vụ/storage hiện vẫn MJS
│   ├── tests/               app.test.mjs, planner.test.mjs, runtime.mjs
│   ├── scripts/             copy-assets.mjs, test-build.mjs
│   ├── tsconfig.json, tsconfig.build.json
│   ├── README.md
│   └── package.json
├── packages/contracts/
│   ├── src/index.ts         Kiểu lỗi API hiện có; chưa có Zod schema
│   ├── tsconfig.json
│   └── package.json
├── database/                Schema và bộ mẫu SQLite giữ tại gốc
├── data/                    Dữ liệu runtime giữ tại gốc, không commit
├── docs/
├── tsconfig.base.json
├── package.json
└── package-lock.json
```

Web build ra apps/web/dist. API build ra apps/api/dist; tsc phát sinh server.js và sao chép các module MJS chuyển tiếp. copy-assets.mjs bổ sung migration.sql vì tsc không copy SQL. Schema/bộ mẫu ở database vẫn là tài nguyên runtime của repo; bản build API hiện chưa phải gói triển khai độc lập có thể tách khỏi repo.

## TypeScript kiểm phần nào?

| Phần | Phạm vi thực tế |
| --- | --- |
| main.tsx | Strict, có kiểm root DOM trước createRoot |
| vite.config.ts | Strict với kiểu Node/Vite |
| server.ts | Strict cho entry chạy API và xử lý cấu hình/đường dẫn |
| contracts/src/index.ts | Strict, export kiểu ApiErrorBody; skeleton chưa áp lên toàn API |
| JSX/client.js và module MJS backend | Cho phép tồn tại qua allowJs=true; checkJs=false nên chưa strict-check nội dung |
| Test MJS, seed MJS | Vẫn chạy Node trực tiếp, chưa chuyển Vitest/TypeScript |

Typecheck xanh ở bước này chỉ xác nhận phạm vi TypeScript trên. Không dùng @ts-nocheck hoặc khai báo any hàng loạt để coi phần chưa chuyển là đã hoàn tất. M1.2/M1.3 sẽ thu hẹp rồi bỏ cấu hình chuyển tiếp.

## Phiên bản đã khóa

React/React DOM 19.3.1; Vite 8.3.6; plugin React 6.2.1 (chưa bật trong config, giữ cách transform JSX trước đó); TypeScript 7.0.2; tsx 4.23.15; @types/node 24.19.4; @types/react 19.3.3; @types/react-dom 19.3.0. Node trong engines là >=24.14.0 và <25. Nguồn cuối là các package.json và lockfile.

## Lệnh chạy thật ở gốc UniPlan

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run test:build
npm.cmd start
```

Mặc định mở http://127.0.0.1:3000. start chạy **bản đã build**, cần build lại sau khi sửa source. test:build cũng cần build trước; script chạy 5 ca hiện có trên module dist rồi kiểm API phục vụ HTML/JS/CSS.

Hai terminal khi phát triển:

```powershell
npm.cmd run dev:api
```

```powershell
npm.cmd run dev:web
```

Mặc định API 3000, web 5173. Vite strictPort báo lỗi nếu cổng bị dùng, không tự chuyển cổng. Nếu dùng cổng khác cho API, đặt UNIPLAN_PORT giống nhau ở cả hai terminal.

Muốn mở Vite cổng riêng khi ứng dụng khác dùng 5173:

```powershell
npm.cmd run dev --workspace=@uniplan/web -- --port 5174
```

Truyền tùy chọn trực tiếp vào workspace như ví dụ để tránh npm alias ở gốc nuốt tham số. Không dừng server dự án khác để chiếm cổng.

Ví dụ dùng database/cổng riêng cho bản kiểm tra, đường dẫn tương đối vẫn tính từ gốc repo:

```powershell
$env:UNIPLAN_PORT = '3101'
$env:UNIPLAN_DATABASE = 'data/codex-review.sqlite'
npm.cmd start
```

Không đặt ví dụ này làm cấu hình production; biến môi trường có hiệu lực trong terminal hiện tại. Muốn trở về mặc định, mở terminal mới hoặc bỏ hai biến.

## Kiểm chứng và phạm vi giữ nguyên

- Baseline trước di chuyển: 5/5 test và build đạt.
- Cài sạch từ lockfile, typecheck, build web/api/contracts đã chạy thành công.
- Test source và test build có cùng assertion nghiệp vụ; test build còn kiểm static assets và migration SQL chạy từ workspace cwd.
- API mặc định vẫn dùng data/uniplan.sqlite; database riêng tương đối đặt qua env cũng nằm data ở gốc, không vô tình tạo apps/api/data.
- Browser desktop 1440×900 đã tải trang thống kê cả bản build lẫn Vite proxy; giữ phiên và dữ liệu demo. API dev qua tsx cũng đã trả health thành công.
- CSS nguồn nguyên vẹn, tên file CSS build vẫn index-DVed7e7z.css. Các module UI giữ nguyên trừ import đường dẫn demo JSON trong App.jsx và guard DOM tại entry.
- Khi smoke Vite có một request favicon.ico 404 vì index hiện chưa khai báo favicon; không có alert lỗi API/nghiệp vụ. Đây chưa phải kiểm thử E2E đầy đủ mọi trang.

Bản sao nguồn trước bước di chuyển nằm data/m1-source-backup để đối chiếu cục bộ, không được commit. Không phải backup database và không dùng nó làm nguồn chạy thay cho apps.

## Bước tiếp theo

M1.2 chuyển DTO, client và frontend sang TS/TSX; giữ CSS/layout. M1.3 chuyển backend MJS sang TypeScript với SQLite. Chỉ sau nghiệm thu M1 mới sang Express/Zod ở M2. Không chuyển PostgreSQL hoặc Tailwind trong bước nền này.
