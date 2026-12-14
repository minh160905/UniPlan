# Tài liệu kỹ thuật UniPlan

Cập nhật: **2026-12-04**, giờ Việt Nam.

UniPlan giúp sinh viên quản lý học kỳ, môn học, lịch học, deadline, checklist và tiến độ. Tài liệu này là điểm bắt đầu cho thành viên mới và kế hoạch chuyển ứng dụng hiện tại sang stack đã thống nhất.

## Trạng thái cần hiểu trước

**M1–M6 đã hoàn thành và kiểm chứng; CI xanh cả checks và docker.** Web/API TypeScript strict, Express/Zod/CSRF, PostgreSQL/Drizzle, Router/Query/RHF, Tailwind/Lucide và Open Sans đã chạy. Vitest, Testing Library, Playwright desktop và Docker/Compose/Caddy đã kiểm chứng; link run/commit CI xem [10](10-TIEN-DO-VA-BAN-GIAO.md). Xem [13](13-BACKEND-POSTGRESQL.md) cho DB local cũ, [15](15-M5-TAILWIND-VA-LUCIDE.md) cho UI, [16](16-M6-KIEM-THU-CI-VA-DOCKER.md) cho test/CI/Docker và [25](25-TRIEN-KHAI-DEMO-MIEN-PHI.md) cho bản demo online.

Phạm vi kiểm tra giao diện của đợt chuyển đổi là **desktop**. Không mở rộng sang thiết kế hay kiểm thử mobile. Không sử dụng shadcn/ui. Không mang chức năng workspace/thành viên/phân quyền nhóm của TeamBoard sang UniPlan.

## Đọc theo thứ tự

| Tài liệu | Câu hỏi được giải đáp |
| --- | --- |
| [01 — Stack và quyết định](01-STACK-VA-QUYET-DINH.md) | Dùng công nghệ gì, vì sao, phần nào đang có? |
| [02 — Kiến trúc và luồng](02-KIEN-TRUC-VA-LUONG.md) | Các stack phối hợp ra sao trong một request? |
| [03 — Cấu trúc thư mục](03-CAU-TRUC-THU-MUC.md) | Đặt code ở đâu, chuyển file cũ sang đâu? |
| [04 — Dữ liệu và nghiệp vụ](04-DU-LIEU-VA-NGHIEP-VU.md) | Các bảng liên hệ thế nào, quy tắc nào phải giữ? |
| [05 — Hợp đồng API](05-HOP-DONG-API.md) | Frontend/backend trao đổi dữ liệu và lỗi ra sao? |
| [06 — Xác thực và quyền](06-XAC-THUC-VA-QUYEN.md) | Cookie, session, CSRF và quyền sở hữu hoạt động ra sao? |
| [07 — Lộ trình chuyển đổi](07-LO-TRINH-CHUYEN-DOI.md) | Làm bước nào trước, bảo toàn dữ liệu và quay lại thế nào? |
| [08 — Tham gia và kiểm thử](08-THAM-GIA-VA-KIEM-THU.md) | Chạy hiện tại thế nào, phát triển và review tính năng ra sao? |
| [09 — Triển khai và vận hành](09-TRIEN-KHAI-VA-VAN-HANH.md) | Cấu hình, Docker, Caddy, backup và xử lý sự cố ra sao? |
| [10 — Tiến độ và bàn giao](10-TIEN-DO-VA-BAN-GIAO.md) | Việc gì đã làm, việc tiếp theo và điểm còn phải kiểm chứng? |
| [11 — M1.1: Workspaces và TypeScript](11-M1-1-WORKSPACES-VA-TYPESCRIPT.md) | Bước đầu đã thay đổi gì, chạy và kiểm chứng ra sao? |
| [12 — M1.2: Frontend TypeScript](12-M1-2-FRONTEND-TYPESCRIPT.md) | Frontend đã kiểm kiểu đến đâu, cách tự test giao diện desktop? |
| [13 — Backend và PostgreSQL](13-BACKEND-POSTGRESQL.md) | Chạy DB, migration/transfer, CSRF và test desktop? |
| [14 — M4: Router, Query và form](14-M4-ROUTER-QUERY-VA-FORM.md) | URL, cache theo tài khoản, form và cách test M4? |
| [15 — M5: Tailwind và Lucide](15-M5-TAILWIND-VA-LUCIDE.md) | Cách viết CSS/icon và bằng chứng giữ giao diện desktop? |
| [16 — M6: Kiểm thử, CI và Docker](16-M6-KIEM-THU-CI-VA-DOCKER.md) | Chạy test/Compose, thử HTTPS, restart và backup/restore ra sao? |
| [17 — Rà soát nghiệp vụ và ưu tiên](17-RA-SOAT-NGHIEP-VU-VA-UU-TIEN.md) | Chức năng nào đã có, vấn đề nào đã tái hiện và nên hoàn thiện gì tiếp? |
| [18 — Đăng nhập Google và API](18-DANG-NHAP-GOOGLE-VA-API.md) | Cấu hình Client ID, đăng nhập/liên kết Google, nonce/session và migration ra sao? |
| [19 — NV-01/NV-02: Import và xung đột](19-NV01-NV02-TOAN-VEN-VA-XUNG-DOT.md) | Kiểm lịch sử import, header phiên bản, chống ghi đè nhiều tab và cách tự thử? |
| [20 — NV-03: Phục hồi JSON](20-NV03-PHUC-HOI-JSON.md) | Xem trước, nhập thêm vào tài khoản có dữ liệu, ánh xạ ID và chống nhập trùng ra sao? |
| [21 — M7.4: Kiểm thử nghiệp vụ](21-M74-KIEM-THU-NGHIEP-VU.md) | Ranh giới nhắc việc, hủy/xóa dây chuyền, ngày nhuận và ICS đã được kiểm thế nào? |
| [22 — Đổi lịch từng buổi](22-DOI-LICH-TUNG-BUOI.md) | Đánh dấu nghỉ, dời buổi, học bù và hoàn tác qua lịch, ICS và JSON ra sao? |
| [23 — Deadline hàng loạt và lặp tuần](23-DEADLINE-HANG-LOAT-VA-LAP-TUAN.md) | Chọn nhiều deadline, xem trước hạn của loạt tuần và xác nhận tạo ra sao? |
| [24 — Thùng rác, tài khoản email và bắt đầu sử dụng](24-THUNG-RAC-TAI-KHOAN-VA-BAT-DAU.md) | Khôi phục mục đã xóa, xác minh email, đặt lại mật khẩu và bắt đầu với bộ mẫu thế nào? |
| [25 — Triển khai demo miễn phí](25-TRIEN-KHAI-DEMO-MIEN-PHI.md) | Dựng Vercel, Render, Neon và kiểm tra bản online ra sao? |
| [26 — Đo tải API](26-DO-TAI-API.md) | Kịch bản k6, kết quả đo gốc và cách chạy lại trên môi trường riêng |

Người làm frontend ưu tiên 01–03, 05, 08. Người làm backend/database đọc thêm 04, 06, 07, 09. Mọi thành viên đọc 10 trước khi bắt đầu công việc.

## Nguồn sự thật và cách cập nhật

- `package.json` và lockfile xác định dependency thực tế; tài liệu stack mô tả đích chuyển đổi.
- Mã nguồn, schema/migration và test xác định hành vi đã triển khai. Nếu khác tài liệu, ghi nhận sai lệch và sửa cùng thay đổi liên quan.
- API hiện tại tham chiếu [API README](../apps/api/README.md) và [app.ts](../apps/api/src/app.ts). Schema PostgreSQL hiện tại ở [schema.ts](../apps/api/src/db/schema.ts) và [migrations](../apps/api/drizzle). Schema SQLite trong database/ chỉ dành cho nguồn/mẫu.
- Sơ đồ Mermaid hiển thị trên trình đọc Markdown có hỗ trợ Mermaid, gồm GitHub. Sơ đồ có nhãn **hiện tại** hoặc **đích** để phân biệt.
- Khi đổi dependency, API, nghiệp vụ, database hoặc cách chạy, cập nhật tài liệu tương ứng và nhật ký bàn giao trong cùng nhóm thay đổi.
- Mỗi mốc phải ghi rõ: **thiết kế / đã triển khai / đã kiểm chứng**. Không đánh dấu hoàn thành chỉ vì đã có tài liệu hoặc đã cài package.

## Thuật ngữ

| Từ | Nghĩa trong UniPlan |
| --- | --- |
| Contract / DTO | Dữ liệu công khai trong request/response; không phải bản ghi database nguyên trạng |
| Query / mutation | Đọc dữ liệu / thay đổi dữ liệu |
| Invalidate | Đánh dấu cache cần tải lại sau thay đổi |
| Migration | Thay đổi cấu trúc database có phiên bản |
| Chuyển dữ liệu | Đọc dữ liệu SQLite cũ, kiểm tra và ghi vào PostgreSQL |
| Service / repository | Nghiệp vụ / truy cập dữ liệu |
| Actor / owner | Người dùng đang đăng nhập / người sở hữu bản ghi |
