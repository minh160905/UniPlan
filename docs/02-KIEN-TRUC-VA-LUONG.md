# 02 — Kiến trúc và luồng phối hợp

## Hiện tại

```mermaid
flowchart LR
  U[Trình duyệt desktop] --> R[React TSX strict và React Router]
  R --> H[TanStack Query và fetch/CSRF]
  H --> N[Express / Origin / Session / CSRF / Zod]
  N --> A[auth / planner / reports / imports]
  A --> D[Drizzle và pg pool]
  D --> S[(PostgreSQL)]
```

Express cũng phục vụ apps/web/dist sau khi build. Router/Query/RHF đã triển khai ở [14](14-M4-ROUTER-QUERY-VA-FORM.md); Tailwind/Lucide/Caddy trong sơ đồ tổng vẫn thuộc M5/M6. Luồng hiện tại chi tiết ở [13](13-BACKEND-POSTGRESQL.md). Khi dev, Vite proxy /api sang Node.

## Kiến trúc đích

```mermaid
flowchart TB
  U[Người dùng desktop] --> C[Caddy cùng origin]
  C -->|Trang và assets| W[React + React Router]
  W --> UI[Tailwind + Lucide]
  W --> F[React Hook Form + Zod]
  W --> Q[TanStack Query]
  F -->|Submit hợp lệ| Q
  Q --> H[fetch wrapper]
  H -->|HTTPS /api + cookie + CSRF khi ghi| C
  C -->|Proxy /api| E[Express middleware và routes]
  E --> V[Zod kiểm request]
  V --> B[Service nghiệp vụ]
  B --> D[Repository + Drizzle]
  D --> P[pg connection pool]
  P --> DB[(PostgreSQL)]
  K[Drizzle Kit và migration SQL] --> DB
  T[packages/contracts] -.-> F
  T -.-> V
  T -.-> H
```

Mũi tên contracts là phụ thuộc mã nguồn, không phải gọi mạng. Sơ đồ mô tả các thành phần; trình tự xử lý request xem sơ đồ tuần tự bên dưới. Zod kiểm định dạng, service kiểm quy tắc và quyền, database bảo vệ tính toàn vẹn.

## Đọc danh sách deadline — đã triển khai M4

```mermaid
sequenceDiagram
  actor U as Người dùng
  participant R as React Router / Page
  participant Q as TanStack Query
  participant H as fetch wrapper
  participant E as Express
  participant S as Service
  participant D as Drizzle / PostgreSQL
  U->>R: Mở trang, chọn học kỳ và bộ lọc
  R->>Q: Query key gồm userId, semesterId, filters
  Q->>H: GET /api/deadlines?... và AbortSignal
  H->>E: Gửi cookie cùng origin
  E->>E: Xác thực session, Zod kiểm query
  E->>S: actorId và query hợp lệ
  S->>D: Truy vấn có điều kiện student_id
  D-->>S: Bản ghi
  S-->>E: DTO công khai, trạng thái suy ra
  E-->>H: 200 JSON
  H-->>Q: Dữ liệu hoặc lỗi chuẩn hóa
  Q-->>R: Cache và trạng thái tải/lỗi
  R-->>U: Danh sách hoặc empty/error state
```

Router quản lý URL, không tải lại cùng dữ liệu bằng loader song song với Query. Bộ lọc lưu trên URL khi cần chia sẻ/reload; Query key dùng giá trị đã chuẩn hóa. Hủy request cũ khi đổi bộ lọc, debounce ô tìm kiếm và không hiển thị response cũ như kết quả mới.

## Ghi checklist — đã triển khai M4

```mermaid
sequenceDiagram
  actor U as Người dùng
  participant F as Form React Hook Form
  participant Z as Zod contracts
  participant Q as Query mutation / fetch
  participant E as Express
  participant S as Deadline service
  participant D as Transaction PostgreSQL
  U->>F: Sửa các bước và bấm lưu
  F->>Z: Kiểm dữ liệu nhập
  alt Form không hợp lệ
    Z-->>F: Lỗi theo trường
    F-->>U: Giữ dữ liệu và hiển thị lỗi
  else Form hợp lệ
    F->>Q: PUT /api/deadlines/:id/checklist
    Q->>E: JSON + cookie + X-CSRF-Token
    E->>E: Origin, session, CSRF, Zod
    E->>S: actorId, id, checklist
    S->>D: BEGIN, khóa dòng student của actor
    D-->>S: Deadline hiện tại
    S->>D: Thay checklist, tính progress và completedAt
    S->>D: COMMIT
    S-->>Q: DTO sau khi lưu
    Q->>Q: Cập nhật detail, invalidate các query liên quan
    Q-->>U: Hiển thị kết quả, thông báo thành công
  end
```

Nếu lỗi giữa transaction, rollback cả checklist và deadline. Mốc đầu đợi server xác nhận; chưa làm optimistic update để không cần phục hồi nhiều cache khi thất bại.

## Ma trận cập nhật cache — đã triển khai M4

| Mutation | Cache cần cập nhật hoặc invalidate |
| --- | --- |
| Deadline/checklist/status/duplicate | Detail, deadline lists, calendar, statistics, notifications, số lượng học kỳ |
| Môn học/lịch tuần | Subject lists/details, calendar; deadline/statistics nếu tên/màu đổi; thêm các query liên quan khi xóa cascade |
| Học kỳ/chuyển hiện tại/xóa | Semester lists/details và các query của học kỳ bị ảnh hưởng |
| Sự kiện | Event lists/details, calendar |
| Nhập dữ liệu | Toàn bộ dữ liệu học tập của tài khoản |
| Hồ sơ/cài đặt | Profile, theme, notifications nếu đổi tùy chọn |
| Logout/401/đổi tài khoản | Hủy request đang chạy và xóa cache riêng tư của tài khoản cũ |

Query chỉ thay dữ liệu server. Trạng thái đóng/mở modal, menu và nội dung form chưa gửi nằm trong React/React Hook Form. Không để refetch định kỳ ghi đè form đang sửa.

## Ranh giới trách nhiệm

- Route/controller nhận HTTP và trả status/DTO; không viết SQL trong JSX hoặc controller.
- Service quyết định quyền, tiến độ, trạng thái, ngày giờ và ranh giới transaction.
- Repository nhận actorId/transaction rõ ràng; mọi truy vấn riêng tư có phạm vi người sở hữu.
- Pool được khởi tạo một lần trong process API. Các lệnh trong một transaction dùng cùng connection; không tạo pool theo request.
- Contracts không import Express, Drizzle, pg, env hoặc mã server. Web không được import schema database hay bí mật.
