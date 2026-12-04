# 03 — Cấu trúc thư mục

## Hiện tại

```text
UniPlan/
├── apps/
│   ├── web/             Vite/TSX strict; Router, Query, RHF, Open Sans và tests
│   └── api/             Express, module TS strict, db/schema.ts, drizzle và Vitest
├── packages/
│   └── contracts/       DTO/enum TypeScript và Zod schemas, build JS/declaration
├── database/            Schema legacy, seed và dữ liệu mẫu SQLite chỉ đọc
├── data/                Cluster PG local, backup/report; được gitignore
├── docs/                Tài liệu kỹ thuật
├── tests/e2e/           Playwright desktop, fixture API/PG tạm
├── deploy/              Caddy HTTP/HTTPS local và init role PostgreSQL
├── scripts/             Local PG, Docker init/check/backup, visual review
├── .github/workflows/   CI checks và Docker
├── Dockerfile           Multi-stage API runtime và Caddy/web
├── compose.yaml         PostgreSQL → migrate → API → Caddy
├── compose.https.yaml   Overlay HTTPS local
├── playwright.config.ts
├── tsconfig.e2e.json
├── package.json
├── package-lock.json
└── tsconfig.base.json
```

Hiện có thêm `apps/api/scripts/{migrate,transfer}.ts`, `src/config.ts`, `src/sqlite-transfer.ts`, `scripts/local-postgres.mjs` và `.env.example`. Contracts exports trỏ bản build trong dist; predev/pretypecheck/pretest của hai app build contracts trước.

Bổ sung Google: `apps/api/src/google-auth.ts` xác minh ID token/challenge và liên kết tài khoản; migration 0001 thêm google_identities/google_challenges, đổi FK session; `apps/web/src/features/auth/GoogleSignIn.tsx` tải/render GIS. Cơ chế API/cấu hình ở [18](18-DANG-NHAP-GOOGLE-VA-API.md).

M4 đã tách main/providers, app/router.tsx, app/session.tsx, app/Workspace.tsx, features/auth, features/profile và lib/query-cache/queries/forms/routes. Pages.tsx và Editors.tsx tiếp tục nhóm các màn hình học tập/editor dùng chung; không coi toàn bộ cây feature bên dưới đã tồn tại. Xem [cấu trúc M4](14-M4-ROUTER-QUERY-VA-FORM.md).

## Đích sau chuyển đổi — các feature/module chi tiết còn chưa tách

```text
UniPlan/
├── apps/
│   ├── web/
│   │   ├── src/
│   │   │   ├── app/
│   │   │   │   ├── providers.tsx     QueryClient và các provider
│   │   │   │   ├── router.tsx        Route, auth boundary, 404
│   │   │   │   └── layouts/         AppLayout, AuthLayout
│   │   │   ├── features/
│   │   │   │   ├── auth/
│   │   │   │   ├── profile/
│   │   │   │   ├── semesters/
│   │   │   │   ├── subjects/
│   │   │   │   ├── deadlines/
│   │   │   │   ├── calendar/
│   │   │   │   ├── statistics/
│   │   │   │   ├── notifications/
│   │   │   │   └── transfers/       Nhập và xuất dữ liệu
│   │   │   ├── components/         Button, Modal, feedback dùng chung
│   │   │   ├── lib/                HTTP client, Query keys, date helpers
│   │   │   ├── styles/             Tailwind entry và design tokens
│   │   │   ├── test/               Setup component tests
│   │   │   └── main.tsx
│   │   ├── public/
│   │   ├── index.html
│   │   ├── vite.config.ts
│   │   ├── tsconfig.json
│   │   └── package.json
│   └── api/
│       ├── src/
│       │   ├── app.ts              Tạo Express app, không listen khi import
│       │   ├── server.ts           Listen và graceful shutdown
│       │   ├── config/             Parse/validate cấu hình lúc khởi động
│       │   ├── middleware/         Session, CSRF, limiter, error handler
│       │   ├── modules/            Auth/profile/semesters/subjects/deadlines/
│       │   │                       calendar/statistics/notifications/transfers
│       │   ├── db/
│       │   │   ├── client.ts       Một pg pool và Drizzle client
│       │   │   ├── schema/         Bảng, quan hệ và index
│       │   │   └── seed.ts         Dữ liệu giả, gọi tường minh
│       │   └── lib/               Date, password, session token, lỗi nghiệp vụ
│       ├── drizzle/               SQL migration và metadata được commit
│       ├── scripts/               Chuyển SQLite, đối chiếu, backup helpers
│       ├── tests/                 API/integration dùng PostgreSQL riêng
│       ├── drizzle.config.ts
│       ├── tsconfig.json
│       └── package.json
├── packages/
│   └── contracts/
│       ├── src/                   Schema request/response, enum, kiểu công khai
│       ├── tsconfig.json
│       └── package.json
├── tests/
│   └── e2e/                       Playwright desktop và fixture giả
├── deploy/                        Dockerfile, compose.yaml, Caddyfile
├── docs/
├── .github/workflows/             CI khi được triển khai
├── .env.example                   Tên biến, giá trị mẫu không bí mật
├── package.json                   npm workspaces và lệnh tổng
└── package-lock.json              Một lockfile ở gốc
```

Mỗi feature web có thể gồm `pages/`, `components/`, `api.ts`, `queries.ts`, `forms/`. Chỉ tạo file khi có hành vi thực tế. Mỗi module API có `routes.ts`, `service.ts`, `repository.ts` và mapper khi cần. Không tạo các tầng rỗng chỉ để khớp cây thư mục.

## Ánh xạ code cũ sang đích

| Đường dẫn trước M1.1 | Đích / cách tách tiếp theo |
| --- | --- |
| src/App.jsx | app/router, layouts, providers; auth/profile/notifications features |
| src/Pages.jsx | Các feature tương ứng; tách Dashboard và Statistics rõ ràng |
| src/Editors.jsx | Form theo feature; Modal/Field dùng chung trong components |
| src/client.js | lib/http, lib/date; contracts cho enum; Query thay useResource |
| src/icons.jsx | Chuyển dần sang lucide-react |
| src/styles.css | styles và Tailwind theo màn hình, giữ token sáng/tối |
| server/app.mjs | app.ts, routes từng module và middleware |
| server/auth.mjs | modules/auth, modules/profile, password/session helpers |
| server/planner.mjs | semesters, subjects, deadlines và calendar modules |
| server/reports.mjs | statistics, notifications và transfers modules |
| server/imports.mjs | transfers service; tách công cụ migration dữ liệu khỏi API |
| server/storage.mjs | db/client và transaction PostgreSQL; date helpers riêng |
| database/schema.sql + server/migration.sql | Drizzle schema + migration SQL được đối chiếu |
| server/*.test.mjs | Unit/API/integration tương ứng, giữ ca kiểm thử cũ |
| database/uniplan-demo.sqlite | Nguồn mẫu cũ để đối chiếu; seed PostgreSQL tạo riêng |

## Chiều phụ thuộc và quy ước

```mermaid
flowchart LR
  W[apps/web] --> C[packages/contracts]
  A[apps/api] --> C
  A --> DB[(PostgreSQL)]
  E[tests/e2e] -->|Qua HTTP và trình duyệt| W
  E -->|Qua HTTP| A
```

- Web/API không import source của nhau. Contracts không phụ thuộc ngược vào apps.
- Tên workspace đang dùng: `@uniplan/web`, `@uniplan/api`, `@uniplan/contracts`.
- DTO dùng camelCase; cột SQL dùng snake_case; mapper chuyển đổi ở backend.
- Test đơn vị/component đặt cạnh mã khi thuận tiện; test tích hợp DB và E2E có fixture/setup riêng.
- Không commit node_modules, dist, database chạy thật, .env hoặc báo cáo test chứa dữ liệu riêng tư.
- NV-03: schema snapshot chung ở `packages/contracts/src/snapshot.ts`; validation/plan/transaction import ở `apps/api/src/snapshot-import.ts`; UI ở `apps/web/src/features/profile/SnapshotRestore.tsx`; migration `0003` và tests API/component/E2E đi cùng tính năng. Xem [20](20-NV03-PHUC-HOI-JSON.md).
- M1.1 đã di chuyển src vào apps/web/src và server vào apps/api/src; test vào apps/api/tests. Bảng ánh xạ phía trên giữ tên cũ để giải thích nguồn gốc. Cây đích chi tiết còn là hướng triển khai; không coi mọi feature/module đã được tạo.
