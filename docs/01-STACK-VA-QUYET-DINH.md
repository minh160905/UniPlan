# 01 — Stack và quyết định

Trạng thái: **M1–M6 hoàn thành, kiểm chứng local và CI xanh**, bằng chứng xem [tiến độ](10-TIEN-DO-VA-BAN-GIAO.md). Tailwind/Lucide ở [15](15-M5-TAILWIND-VA-LUCIDE.md); Vitest/Testing Library/Playwright/Compose/Caddy và CI ở [16](16-M6-KIEM-THU-CI-VA-DOCKER.md). Chưa deploy online.

## Danh sách công nghệ

| Phần | Đích chuyển đổi | Vai trò và tình trạng hiện tại |
| --- | --- | --- |
| Giao diện | React + TypeScript `strict` | M1.2 đã chuyển toàn bộ frontend TS/TSX, bỏ allowJs |
| Build | Vite + plugin React | Giữ Vite; chuyển cấu hình sang TypeScript |
| Điều hướng | React Router, Declarative | Đã dùng BrowserRouter, Routes/Outlet; chuyển tiếp link hash cũ |
| Dữ liệu frontend | TanStack Query + fetch wrapper | Đã thay useResource/version bằng query key theo user/phạm vi và invalidation |
| Form | React Hook Form + Zod + @hookform/resolvers | Đã dùng cho auth, editor, hồ sơ/mật khẩu và checklist |
| Styling | Tailwind CSS qua plugin Vite | Đã chuyển utility/recipe @apply, giữ CSS đặc thù và desktop sáng/tối; không dùng Preflight |
| Icon | Lucide React | Đã thay icon tự viết bằng static imports và adapter tên cũ |
| Backend | Node.js + Express + TypeScript | Đã dùng Express; dev bằng tsx, build bằng tsc |
| Database | PostgreSQL | Đã thay DB vận hành SQLite, chuyển dữ liệu demo có đối chiếu |
| Truy cập DB | Drizzle ORM + driver pg | Đã dùng một pool pg, typed schema/insert; SQL tham số hóa qua Drizzle |
| Migration | Drizzle Kit + SQL được review | Đã có SQL migration và CLI migrate/transfer; không tự đồng bộ schema |
| Contracts | Package TypeScript/Zod dùng chung | Đã có DTO/enum và Zod schemas request; API kiểm runtime, client kiểm CSRF response |
| Xác thực | Cookie session lưu DB, scrypt | Đã giữ session/scrypt và bổ sung CSRF token |
| Monorepo | npm workspaces | apps/web, apps/api, packages/contracts; một lockfile |
| Unit/integration | Vitest | Đã chuyển runner, giữ assertion; 22 frontend và 11 nhóm API |
| Component | Testing Library + user-event + jsdom | Đã kiểm modal, form và checklist qua refetch |
| E2E | Playwright | Đã có 8 bài desktop frontend → API → PostgreSQL tạm |
| Chất lượng | TypeScript strict + GitHub Actions | CI build/test/audit; ESLint và Prettier chưa triển khai |
| Triển khai | Docker + Docker Compose + Caddy | Đã kiểm local: proxy, TLS, volume, restart và restore; chưa deploy online |

PostgreSQL là database; `psql` chỉ là công cụ dòng lệnh để truy vấn/quản trị. Drizzle đã là ORM, không cài thêm một ORM khác. Driver `pg` là lựa chọn triển khai cho kết nối và pool, không phải database thứ hai.

Font giao diện đã thống nhất **Open Sans**, lưu WOFF2 trong `apps/web/src/assets/fonts` với giấy phép OFL, có bộ ký tự tiếng Việt và độ đậm 400–800. CSS dùng chung biến `--font-sans`; nút, input, select và textarea kế thừa. Khi chuyển Tailwind ở M5 vẫn giữ font này. Chi tiết nguồn font ở [README font](../apps/web/src/assets/fonts/README.md).

## Các quyết định cần giữ

| Mã | Quyết định | Lý do / đánh đổi |
| --- | --- | --- |
| ADR-01 | Một frontend và một backend chia module | Phù hợp quy mô; dễ theo dõi nghiệp vụ và triển khai |
| ADR-02 | PostgreSQL + Drizzle, constraint trong DB | TypeScript không thay thế unique, foreign key và transaction |
| ADR-03 | Session cookie, không chuyển sang JWT | Giữ khả năng thu hồi phiên và hành vi đăng nhập hiện có |
| ADR-04 | Query quản lý dữ liệu server; React state quản lý UI | Tránh trùng nguồn dữ liệu, loại cơ chế version toàn cục |
| ADR-05 | Zod kiểm dữ liệu lúc chạy, TypeScript kiểm kiểu lúc phát triển | Request HTTP không đáng tin chỉ vì frontend có type |
| ADR-06 | Caddy phục vụ web và proxy /api cùng origin | Giảm cấu hình cookie/CORS; Vite dùng proxy khi dev |
| ADR-07 | Chuyển theo từng mốc, giữ test và dữ liệu | Dễ tìm lỗi, so sánh hành vi và quay lại |
| ADR-08 | Desktop là phạm vi nghiệm thu UI | Kiểm theo yêu cầu dự án; không thêm công việc mobile |
| ADR-09 | Không dùng shadcn/ui | Component dùng React, Tailwind và Lucide; không thêm Radix/CVA chỉ vì TeamBoard có |

Chưa cần Redux, Redis, microservices, hàng đợi hoặc realtime trong đợt chuyển stack. Nhắc việc vẫn là thông báo trong ứng dụng, không tự mở rộng thành email/push chạy nền.

## Phiên bản và dependency

- Hiện tại yêu cầu Node.js từ 24.14; giữ Node 24 làm mốc ban đầu và kiểm tra tương thích dependency trước khi khóa phiên bản.
- Không sao chép nguyên phiên bản TeamBoard. Chọn một bộ phiên bản tương thích, ghi chính xác trong manifest và lockfile khi triển khai từng mốc.
- M1.1 đã bỏ `latest`, khóa React 19.3.1, Vite 8.3.6, plugin React 6.2.1, TypeScript 7.0.2, tsx 4.23.15 và các gói kiểu trong manifest/lockfile; dùng `npm.cmd ci` để tái lập môi trường. Plugin React vẫn chưa được bật trong cấu hình Vite ở bước giữ nguyên cách build JSX cũ.
- Công cụ build/test/lint nằm trong devDependencies; package cần khi chạy API nằm trong dependencies.
- `tsc --noEmit` là bước kiểm kiểu riêng. Vite build hoặc tsx chạy được không phải bằng chứng đã kiểm kiểu.

## Tài liệu chính thức để tra cứu khi triển khai

[React](https://react.dev/), [Vite](https://vite.dev/guide/), [TypeScript](https://www.typescriptlang.org/docs/), [React Router](https://reactrouter.com/start/declarative/installation), [TanStack Query](https://tanstack.com/query/latest/docs/framework/react/overview), [React Hook Form](https://react-hook-form.com/), [Zod](https://zod.dev/), [Tailwind](https://tailwindcss.com/docs/installation/using-vite), [Express](https://expressjs.com/), [PostgreSQL](https://www.postgresql.org/docs/), [Drizzle](https://orm.drizzle.team/docs/overview), [Vitest](https://vitest.dev/guide/), [Testing Library](https://testing-library.com/docs/react-testing-library/intro/), [Playwright](https://playwright.dev/docs/intro), [Caddy](https://caddyserver.com/docs/).
