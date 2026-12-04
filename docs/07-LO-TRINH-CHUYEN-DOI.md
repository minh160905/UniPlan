# 07 — Lộ trình chuyển đổi và dữ liệu

Trạng thái: **M1–M5 hoàn thành; M6 đã triển khai và kiểm chứng local**. Xem [15](15-M5-TAILWIND-VA-LUCIDE.md) và [16](16-M6-KIEM-THU-CI-VA-DOCKER.md); điều kiện CI xanh theo dõi ở [10](10-TIEN-DO-VA-BAN-GIAO.md). Hướng tiếp theo đã thống nhất: ổn định CI/Docker → hoàn thiện nghiệp vụ → DB online/Vercel. Các mục production trong tài liệu này là thiết kế khi chưa có bằng chứng triển khai.

```mermaid
flowchart LR
  M0[M0: Baseline và tài liệu] --> M1[M1: Workspaces + TypeScript]
  M1 --> M2[M2: Express + Zod + contracts]
  M2 --> M3[M3: PostgreSQL + Drizzle + migration]
  M3 --> M4[M4: Router + Query + Forms]
  M4 --> M5[M5: Tailwind + Lucide desktop]
  M5 --> M6[M6: E2E + Docker + Caddy + CI]
```

Test và kiểm kiểu được thêm cùng từng mốc; M6 là hoàn thiện luồng tổng, không phải đợi tới cuối mới viết test.

## Mốc và điều kiện xong

| Mốc | Công việc | Bằng chứng cần có |
| --- | --- | --- |
| M0 | Kiểm baseline, chốt tài liệu, lưu ảnh desktop mẫu | npm test/build, danh sách thay đổi và bản sao dữ liệu khi chuẩn bị migration |
| M1 | npm workspaces, TS strict, tách contracts skeleton, tsx/tsc; chuyển dần JS | Cài sạch bằng ci, typecheck web/api/contracts, build, test hành vi giữ nguyên |
| M2 | Express routes/middleware/error handler; Zod contracts; CSRF session | Test API tương thích, body limits, session/owner/CSRF, login/logout/change password |
| M3 | Drizzle schema, SQL migrations, pg pool; chuyển service/repository sang async | PostgreSQL test riêng, migration từ rỗng và nâng cấp, báo cáo chuyển SQLite và test transaction |
| M4 | Router, Query, RHF/resolvers; tách feature | Deep links, query invalidation, form errors, đổi tài khoản không lộ cache |
| M5 | Tailwind và Lucide theo màn hình | Đối chiếu ảnh desktop, sáng/tối, modal/form, bàn phím, không đổi nghiệp vụ |
| M6 | Vitest/Testing Library/Playwright hoàn chỉnh; Compose/Caddy/CI | CI xanh, desktop E2E, HTTPS/session, restart persistence, restore vào DB riêng |

Trong M1/M2 có thể tiếp tục dùng SQLite sau lớp repository để giảm phạm vi lỗi. Không duy trì hai database ghi song song. Chưa xóa code, fixture và DB cũ trước khi đối chiếu đủ và có bản khôi phục.

## Quy trình chuyển SQLite sang PostgreSQL

Migration schema và chuyển dữ liệu là **hai công việc khác nhau**. Drizzle Kit tạo/chạy thay đổi schema; script chuyển dữ liệu phải xử lý mapping, kiểm tra và báo cáo riêng.

```mermaid
flowchart TD
  A[Kiểm kê DB nguồn và backup đã kiểm tra] --> B[Dry run trên bản sao SQLite]
  B --> C[Tạo PostgreSQL riêng và chạy schema migrations]
  C --> D[Nhập theo thứ tự khóa ngoại trong transaction]
  D --> E[Đặt lại sequence và đối chiếu dữ liệu]
  E --> F{Đạt mọi kiểm tra?}
  F -->|Không| G[Rollback đích thử nghiệm, báo sai lệch, giữ nguồn]
  F -->|Có| H[Kiểm thử API và desktop trên DB đích thử]
  H --> I[Cutover: dừng ghi nguồn, backup cuối, chuyển lại và đối chiếu]
  I --> J[Đổi cấu hình, buộc đăng nhập lại, smoke test]
  J --> K{Nghiệm thu đạt?}
  K -->|Có| L[Mở ghi PostgreSQL và theo dõi]
  K -->|Không| M[Quay lại nguồn trước khi mở ghi đích]
```

CLI db:migrate và db:transfer đã có. Đã dừng bản SQLite, backup cuối, dry-run/transfer đối chiếu và mở demo PostgreSQL. Hạ tầng M6 đã kiểm local; production/domain chưa triển khai.

### Kiểm kê và bảo toàn nguồn

- Chọn rõ database tài khoản thật, database test và bộ mẫu; không trỏ nhầm vào `database/uniplan-demo.sqlite`.
- Sao lưu SQLite đúng WAL: dừng process trước khi copy hoặc dùng cơ chế backup SQLite hỗ trợ WAL. Không chỉ copy file chính khi đang có ghi.
- Dry run đọc bản sao ở chế độ read-only, ghi vào PostgreSQL rỗng riêng. Script từ chối nguồn/đích không rõ hoặc đích đã có dữ liệu nếu không có chế độ xử lý được thiết kế rõ.
- Không ghi bí mật hoặc dữ liệu người dùng nguyên bản vào Git/báo cáo; báo cáo dùng count, ID tham chiếu cần thiết và sai lệch đã ẩn thông tin.

### Thứ tự và quy tắc chuyển

1. students → credentials → semesters → subjects → class_slots.
2. deadlines → checklist_items → calendar_events → notification_reads → imports.
3. Sessions không chuyển; người dùng đăng nhập lại. Giữ password_hash hiện có và test xác thực hash cũ bằng fixture giả.
4. Giữ ID, owner, timestamp, tiến độ, completedAt, trạng thái học kỳ và dấu đã nhập/đã đọc. Đặt lại identity sequence vượt ID lớn nhất.
5. Phát hiện duplicate email sau normalize, checklist/progress mismatch và khóa ngoại sai trước cutover. Không tự làm mất hoặc sửa lịch sử để vượt constraint.
6. Seed PostgreSQL là luồng dữ liệu giả riêng, không tự chạy khi production khởi động và không ghi đè dữ liệu đã chuyển.

### Báo cáo đối chiếu bắt buộc

| Kiểm tra | Kết quả cần đạt |
| --- | --- |
| Số dòng | Khớp theo bảng và tài khoản; sessions là ngoại lệ được ghi rõ |
| Khóa ngoại/owner | Không orphan; không ghép khác sinh viên/học kỳ/môn |
| Giá trị | So sánh bản ghi theo ID với mapping kiểu đã quy định, không chỉ đếm dòng |
| Ngày giờ | Instant UTC, ngày học kỳ và giờ lặp không bị dịch |
| Nghiệp vụ | current semester, progress/checklist, completedAt, onTime và thống kê khớp quy tắc |
| Lưu bền | Restart API/DB vẫn có dữ liệu |
| Chạy lại | Không nhập trùng; script báo đích không phù hợp thay vì nối dữ liệu lặp |

### Cutover và quay lại

- Lên cửa sổ chuyển đổi ngắn; dừng ghi SQLite, lấy backup cuối, chạy lại transfer và kiểm tra trên bản cuối.
- Khi chưa mở ghi PostgreSQL, có thể đổi cấu hình trở lại bản SQLite cùng code cũ đã lưu.
- Khi đã có dữ liệu ghi mới vào PostgreSQL, không trỏ lại SQLite cũ vì sẽ mất thay đổi mới. Cần tạm dừng ghi và có kế hoạch đối soát/khôi phục riêng.
- Giữ backup nguồn đến khi xác nhận vận hành và restore thành công; thời hạn lưu phụ thuộc môi trường triển khai thực tế, chưa đặt mặc định trong repo.

## Những cải tiến không gộp âm thầm vào migration

Khôi phục JSON backend, phân trang API, phát hiện xung đột hai tab, nhắc email/push và thay đổi công thức ưu tiên là các công việc riêng. Việc chốt stack không đồng nghĩa các tính năng này đã được triển khai hoặc phải hoàn thành trước khi chuyển stack.
