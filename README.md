# 🎓 UniPlan — Quản Lý Học Tập & Deadline Dành Cho Sinh Viên

<div align="center">

[![React](https://img.shields.io/badge/React-18+-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-Latest-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vitejs.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg?style=for-the-badge)](LICENSE)

**UniPlan** là giải pháp web hiện đại giúp sinh viên tổ chức kỳ học thông minh, quản lý môn học, theo dõi bài tập, lịch thi và nhận cảnh báo deadline kịp thời — tối ưu hóa thời gian và nâng cao hiệu suất học tập.

[Xem Demo](#-hướng-dẫn-cài-đặt--chạy-dự-án) • [Tính Năng](#-các-chức-năng-cốt-lõi) • [Thuật Toán Ưu Tiên](#-tính-năng-nổi-bật--tạo-điểm-nhấn) • [Công Nghệ](#-công-nghệ-sử-dụng)

</div>

---

## Tài liệu cho thành viên dự án

Bắt đầu tại **[docs/README.md](docs/README.md)** để xem stack đã thống nhất, kiến trúc và các sơ đồ phối hợp, cấu trúc thư mục đích, dữ liệu/nghiệp vụ, hợp đồng API, xác thực, kế hoạch chuyển đổi và hướng dẫn tham gia dự án.

**M1–M6 hoàn thành, CI xanh:** web/API TypeScript strict, Express/Zod/session/CSRF, PostgreSQL/Drizzle, Router/Query/RHF, Tailwind/Lucide và Open Sans. Đã kiểm chứng Vitest, Testing Library, Playwright desktop và Docker/Compose/Caddy; link run/commit CI xem [tiến độ](docs/10-TIEN-DO-VA-BAN-GIAO.md). Giữ giao diện desktop demo làm chuẩn, không dùng shadcn/ui. Xem [M5](docs/15-M5-TAILWIND-VA-LUCIDE.md) và [hướng dẫn test/CI/Docker](docs/16-M6-KIEM-THU-CI-VA-DOCKER.md).

Chạy nhanh Docker: `npm.cmd ci` → `npm.cmd run docker:init` → `npm.cmd run docker:up`, mở http://127.0.0.1:8080 và đăng ký tài khoản thử. Kiểm thử: `npm.cmd run docker:verify`. DB Docker độc lập với demo local 3101; `docker:down` giữ volume dữ liệu.

[Mở UniPlan online](https://uniplan-vercel-demo.vercel.app/). Bản demo dùng Vercel Hobby, Render Free và Neon Free. Xem [tài liệu triển khai](docs/25-TRIEN-KHAI-DEMO-MIEN-PHI.md).

Đã bổ sung code **đăng nhập và liên kết Google**, dùng chung phiên UniPlan; cần chủ dự án tạo/cấu hình Google Web Client ID để bật đăng nhập thật. Hướng dẫn cơ chế API, migration và Google Cloud ở [tài liệu 18](docs/18-DANG-NHAP-GOOGLE-VA-API.md).

---

## 📖 1. Giới Thiệu Sản Phẩm

Trong mỗi học kỳ, sinh viên thường xuyên phải đối mặt với hàng chục bài tập, thuyết trình, bài kiểm tra và lịch thi dồn dập từ nhiều môn học khác nhau. **UniPlan** ra đời nhằm giải quyết vấn đề phân bổ thời gian và giảm thiểu rủi ro quên deadline.

### 🔄 Luồng sử dụng chính:
```mermaid
flowchart LR
    A["🔐 Đăng ký / Đăng nhập"] --> B["📅 Tạo học kỳ & Môn học"]
    B --> C["📝 Thêm bài tập / Deadline / Lịch thi"]
    C --> D["📊 Theo dõi qua Dashboard & Calendar"]
    D --> E["✅ Cập nhật tiến độ & Checklist"]
    E --> F["📈 Thống kê & Đánh giá kết quả"]
```

1. **Sinh viên đăng ký / đăng nhập** tài khoản cá nhân.
2. **Khởi tạo học kỳ** và danh sách các môn đang học cùng mã môn, màu đại diện.
3. **Thêm bài tập, lịch thi hoặc sự kiện** với mức ưu tiên và thời hạn cụ thể.
4. **Theo dõi trực quan** trên lịch (tháng, tuần, danh sách) và Dashboard tổng quan.
5. **Cập nhật trạng thái hoàn thành** và chia nhỏ đầu việc qua checklist.
6. **Nhận cảnh báo thông minh** về deadline gần nhất và xem thống kê tiến độ học tập.

---

## ✨ 2. Các Chức Năng Cốt Lõi

### A. 🔐 Đăng ký, Đăng nhập & Tài khoản
- Đăng ký tài khoản nhanh chóng với Họ tên, Email, Mật khẩu.
- Đăng nhập/Đăng xuất bảo mật.
- Xem và chỉnh sửa thông tin hồ sơ cá nhân, đổi mật khẩu.
- Bảo mật dữ liệu: Mỗi sinh viên chỉ có quyền truy cập và quản lý dữ liệu học tập của chính mình.

### B. 📅 Quản lý Học Kỳ
- Tạo học kỳ linh hoạt (ví dụ: *“Học kỳ 1 — 2026”*).
- Thiết lập mốc thời gian bắt đầu và kết thúc học kỳ.
- Thiết lập học kỳ hiện tại (Active Semester).
- Chỉnh sửa hoặc lưu trữ học kỳ cũ để tra cứu lại khi cần.
- Tổng hợp số môn học và deadline trong từng học kỳ.

### C. 📚 Quản lý Môn Học
Mỗi môn học được định danh với đầy đủ thông tin:
- **Tên & Mã môn học**
- **Giảng viên phụ trách**
- **Phòng học / Đường dẫn lớp trực tuyến (Google Meet, Zoom, MS Teams)**
- **Màu sắc đại diện** (giúp nhận diện môn học trực quan trên lịch)
- **Lịch học cố định trong tuần & Ghi chú**
- Thao tác: Thêm, sửa, xóa, tìm kiếm môn học nhanh chóng.

### D. ⏰ Quản lý Deadline & Bài Tập
Hệ thống quản lý deadline chuyên sâu với các thuộc tính chi tiết:

| Thuộc tính | Mô tả | Chi tiết hỗ trợ |
| :--- | :--- | :--- |
| **Tiêu đề** | Tên bài tập / công việc | Rõ ràng, kiểm tra không rỗng |
| **Môn học** | Môn học tương ứng | Liên kết theo bảng môn học |
| **Phân loại** | Loại công việc | `Bài tập`, `Kiểm tra`, `Thi`, `Thuyết trình` |
| **Hạn chót** | Ngày & giờ hết hạn | Cảnh báo khi sắp đến hạn |
| **Mức ưu tiên**| Độ quan trọng | `Thấp` 🟢, `Trung bình` 🟡, `Cao` 🔴 |
| **Trạng thái** | Tình trạng thực hiện | `Chưa làm`, `Đang làm`, `Hoàn thành`, `Quá hạn` |
| **Tiến độ** | Phần trăm hoàn thành | Slider điều chỉnh từ `0%` – `100%` |
| **Dự kiến** | Thời gian ước lượng | Số giờ cần để hoàn thành |
| **Mô tả & Tài liệu**| Ghi chú chi tiết | Đính kèm link tài liệu tham khảo |

**Các thao tác hỗ trợ:**
- Thêm, sửa, xem chi tiết và xóa deadline (có hộp thoại xác nhận).
- Đánh dấu hoàn thành nhanh với 1 cú click.
- Nhân bản (Duplicate) deadline lặp lại.
- Tự động kiểm tra tính hợp lệ của dữ liệu đầu vào.

### E. 🗓️ Lịch Học Tập Đa Năng
Hỗ trợ 3 góc nhìn linh hoạt phù hợp với mọi thiết bị:
- **Lịch tháng (Month View):** Toàn cảnh lịch nộp bài và các sự kiện trong cả tháng.
- **Lịch tuần (Week View):** Chi tiết thời khóa biểu học tập, lịch kiểm tra theo từng ngày.
- **Dạng danh sách (List View):** Tối ưu cho thiết bị di động, dễ dàng cuộn và tra cứu nhanh.
- Sự kiện được gắn màu đồng bộ với môn học; bấm vào sự kiện để xem chi tiết hoặc chỉnh sửa ngay.

### F. 📊 Dashboard Tổng Quan
Trung tâm điều khiển ngay sau khi đăng nhập:
- Lời chào cá nhân hóa theo thời gian trong ngày.
- **Thẻ tóm tắt nhanh (KPI Cards):** Deadline hôm nay, Deadline 7 ngày tới, Đã hoàn thành, Quá hạn.
- Danh sách **Top 5 deadline gấp nhất** cần ưu tiên xử lý.
- Thanh tiến độ học kỳ tổng quan.
- Biểu đồ phân bổ deadline theo từng môn học và biểu đồ tỷ lệ hoàn thành.

### G. 🔍 Tìm Kiếm, Lọc & Sắp Xếp Nâng Cao
- **Tìm kiếm tức thì:** Tìm theo từ khóa trong tiêu đề deadline, tên môn học.
- **Bộ lọc đa tiêu chí:** Lọc theo Môn học, Loại bài tập, Trạng thái, Mức ưu tiên, Khoảng ngày.
- **Sắp xếp linh hoạt:** Theo hạn chót gần nhất, mức độ ưu tiên hoặc phần trăm tiến độ.
- **Bộ lọc nhanh (Quick Filters):**
  - ⚡ *Hôm nay*
  - ⏳ *7 ngày tới*
  - 📌 *Chưa hoàn thành*
  - 🚨 *Đã quá hạn*
  - 🔥 *Ưu tiên cao*

### H. 🔔 Hệ Thống Nhắc Việc & Cảnh Báo
- Huy hiệu (Badge) đếm số lượng công việc đang chờ xử lý.
- Mã màu trực quan theo mức độ khẩn cấp:
  - 🟢 **Xanh lá:** Còn nhiều thời gian (> 3 ngày).
  - 🟡 **Vàng:** Sắp đến hạn (còn dưới 3 ngày).
  - 🔴 **Đỏ:** Báo động khẩn cấp (còn dưới 24 giờ).
  - ⚫ **Xám / Đỏ đậm:** Đã quá hạn nộp bài.
- Tùy chọn nhắc nhở trước 1 ngày, 3 ngày hoặc 7 ngày.

---

## 💡 3. Tính Năng Nổi Bật & Tạo Điểm Nhấn

### 🧠 1. Điểm Ưu Tiên Thông Minh (Smart Priority Score)
Không cần AI phức tạp, UniPlan áp dụng công thức trọng số tối ưu giúp hệ thống tự động trả lời câu hỏi: **"Bây giờ tôi nên làm gì trước?"**

$$\text{Điểm Ưu Tiên} = (\text{Mức Ưu Tiên} \times 3) + (\text{Độ Khẩn Cấp} \times 2) + \frac{100 - \text{Tiến Độ}}{20}$$

- Tự động gợi ý **Top 3 công việc quan trọng & khẩn cấp nhất** cần giải quyết ngay.

### 📝 2. Checklist Cho Từng Deadline
Cho phép chia nhỏ một deadline lớn (như Đồ án / Bài tập lớn) thành các nhiệm vụ con:
- [x] Chọn đề tài & lập dàn ý
- [x] Thu thập tài liệu nghiên cứu
- [/] Thiết kế giao diện (UI/UX)
- [ ] Lập trình chức năng
- [ ] Kiểm thử & sửa lỗi
- [ ] Hoàn thiện slide báo cáo
> 💡 *Tiến độ tổng thể của deadline có thể tự động đồng bộ theo số mục checklist đã hoàn thành.*

### 📈 3. Thống Kê & Phân Tích Thói Quen Học Tập
- Thống kê môn học có khối lượng bài tập lớn nhất trong kỳ.
- Tỷ lệ hoàn thành đúng hạn vs hoàn thành trễ hạn.
- Biểu đồ năng suất theo từng tuần học.
- Theo dõi **Chuỗi ngày hoàn thành công việc liên tiếp (Streak)** tạo động lực học tập.

---

## 🛠️ 4. Công Nghệ Sử Dụng

- **Frontend Core:** [React](https://react.dev/) (Functional Components, Hooks; phiên bản thực tế theo lockfile)
- **Build Tool:** [Vite](https://vitejs.dev/) (Tốc độ khởi động siêu nhanh, HMR tức thì)
- **Styling:** CSS3 hiện đại, CSS Variables, Flexbox, CSS Grid
- **Backend và lưu trữ:** REST API Express/TypeScript, Zod, PostgreSQL và Drizzle ORM. Các yêu cầu xác thực bằng phiên lưu trong cookie HttpOnly. Dữ liệu được lưu theo từng tài khoản.
- **Giao diện:** Hỗ trợ đầy đủ **Dark Mode** & **Light Mode**, thiết kế Responsive trên Desktop, Tablet, Mobile.

---

## 🚀 5. Cài đặt và chạy

Yêu cầu Node.js nhánh 24 từ 24.14 và PostgreSQL 17. Trên Windows đã có PostgreSQL binary, chạy từ gốc repo:

```powershell
npm.cmd ci
npm.cmd run db:local
npm.cmd run db:migrate
npm.cmd run build
npm.cmd start
```

Mở http://127.0.0.1:3101. db:local tạo cluster phát triển riêng ở cổng 55432 và sinh .env.local với credential ngẫu nhiên, được gitignore. Với PostgreSQL riêng, cấu hình theo [.env.example](.env.example) và [tài liệu 13](docs/13-BACKEND-POSTGRESQL.md). Không còn dùng UNIPLAN_DATABASE/SQLite để lưu dữ liệu vận hành.

Đăng ký tài khoản, vào **Hồ sơ & cài đặt → Dữ liệu mẫu → Nạp bộ mẫu** để chạy thử. Bộ mẫu SQLite được đọc ở chế độ read-only rồi nhập vào PostgreSQL của tài khoản hiện tại.

Dev chạy npm.cmd run dev:api và npm.cmd run dev ở hai terminal; mở http://127.0.0.1:5173. Hai process đọc cùng .env.local ở gốc. Kiểm tra bằng npm.cmd run typecheck, npm.cmd test, npm.cmd run build, rồi npm.cmd run test:build. Tests dùng DB PostgreSQL tạm qua TEST_DATABASE_URL, không dùng DB ứng dụng.

Chuyển SQLite cũ dùng `npm.cmd run db:transfer -- --source data/nguon.sqlite --dry-run`, sau đó bỏ --dry-run khi đã dừng ghi nguồn và đối chiếu. Đích phải rỗng; backup nguồn và báo cáo ở data/. Xem [quy trình chuyển dữ liệu](docs/13-BACKEND-POSTGRESQL.md).

Sao lưu từng tài khoản: vào **Hồ sơ & cài đặt → Tải JSON**. Phần **Phục hồi từ JSON UniPlan** cho xem trước rồi nhập thêm vào cả tài khoản đang có dữ liệu; tạo ID mới, giữ dữ liệu cũ và chặn nhập lặp cùng bản sao lưu. Cơ chế API, giới hạn và cách thử ở [NV-03](docs/20-NV03-PHUC-HOI-JSON.md).
