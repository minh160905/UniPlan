# 04 — Dữ liệu và nghiệp vụ

ERD dưới đây phản ánh mô hình đã chuyển sang PostgreSQL. Nguồn schema hiện tại là [schema.ts](../apps/api/src/db/schema.ts) và [SQL migrations](../apps/api/drizzle). Schema SQLite trong database/ được giữ cho nguồn mẫu và fixture chuyển dữ liệu. Mapping đã triển khai ở [13](13-BACKEND-POSTGRESQL.md).

```mermaid
erDiagram
  STUDENTS ||--o{ SEMESTERS : owns
  STUDENTS ||--o| CREDENTIALS : authenticates
  STUDENTS ||--o{ SESSIONS : has
  STUDENTS ||--o| GOOGLE_IDENTITIES : links
  SEMESTERS ||--o{ SUBJECTS : contains
  SUBJECTS ||--o{ CLASS_SLOTS : schedules
  SUBJECTS ||--o{ DEADLINES : assigns
  SUBJECTS ||--o{ CALENDAR_EVENTS : schedules
  DEADLINES ||--o{ CHECKLIST_ITEMS : contains
  STUDENTS ||--o{ NOTIFICATION_READS : reads
  DEADLINES ||--o{ NOTIFICATION_READS : tracks
  STUDENTS ||--o{ IMPORTS : records
  STUDENTS {
    integer id PK
    text email UK
    text name
    text theme
  }
  SEMESTERS {
    integer id PK
    integer student_id FK
    date start_date
    date end_date
    text state
  }
  SUBJECTS {
    text id PK
    integer student_id FK
    integer semester_id FK
    text code
  }
  DEADLINES {
    integer id PK
    integer student_id FK
    integer semester_id FK
    text subject_id FK
    timestamp due_at
    integer progress
    timestamp completed_at
  }
  CHECKLIST_ITEMS {
    integer deadline_id PK,FK
    integer position PK
    text title
    boolean done
  }
```

Một số bảng có quan hệ trực tiếp với student qua khóa ngoại ghép dù sơ đồ chỉ vẽ đường cha/con để dễ đọc. Bản ghi mẫu SQLite có thể chưa có credentials; tài khoản được đăng ký qua API có credentials.

Sau bổ sung Google, chỉ đăng ký bằng mật khẩu mới có credentials; Google-only có google_identities và session tham chiếu trực tiếp students. google_challenges lưu hash nonce tạm, không phải dữ liệu học tập. Migration/luồng liên kết ở [18](18-DANG-NHAP-GOOGLE-VA-API.md).

## Ràng buộc phải bảo toàn

NV-01/NV-02 bổ sung kiểm progress/checklist/completedAt khi nhập frontend cũ và revision cho bốn bảng học kỳ/môn/deadline/sự kiện. Migration 0002, header sửa/xóa và quy tắc giữ lịch sử ở [19](19-NV01-NV02-TOAN-VEN-VA-XUNG-DOT.md).

| Nhóm | Quy tắc |
| --- | --- |
| Tài khoản | Email trim/lowercase, duy nhất không phân biệt hoa thường; không trả password/session hash qua API |
| Học kỳ | end >= start; tên duy nhất theo sinh viên; tối đa một học kỳ current theo sinh viên |
| Môn học | Mã môn uppercase và duy nhất trong học kỳ; không chuyển môn sang học kỳ khác sau khi tạo |
| Quyền dữ liệu | Foreign key ghép bảo đảm student/semester/subject cùng phạm vi; API vẫn kiểm owner |
| Lịch tuần | weekday 1–7, thứ Hai là 1; end > start; tối đa 20 slot/môn; không trùng giờ trong cùng môn |
| Deadline | title không rỗng; progress nguyên 0–100; estimatedHours 0.25–500; reminderDays thuộc 1,3,7 |
| Hoàn thành | progress = 100 khi và chỉ khi completedAt khác null |
| Checklist | Tối đa 50 bước, thứ tự dương; thao tác thay danh sách và tiến độ nằm trong cùng transaction |
| Sự kiện | endAt > startAt; cùng owner/semester/subject |
| Xóa | Xóa môn/học kỳ kéo theo dữ liệu liên quan; UI xác nhận trước khi gọi API |
| Nhập | Demo/browser mỗi nguồn một lần/tài khoản; nhập thất bại rollback toàn bộ |

Không tự thêm quy tắc cấm deadline ngoài ngày học kỳ hoặc cấm trùng lịch giữa các môn: hiện chưa có quy tắc đó. archived hiện là nhãn học kỳ và được loại khỏi nhắc việc, chưa phải cơ chế khóa toàn bộ thao tác ghi.

## Tiến độ và trạng thái

```mermaid
flowchart TD
  A[Đọc deadline] --> B{completedAt có giá trị?}
  B -->|Có| C[completed]
  B -->|Không| D{dueAt trước hiện tại?}
  D -->|Có| E[overdue]
  D -->|Không| F{progress lớn hơn 0?}
  F -->|Có| G[in_progress]
  F -->|Không| H[pending]
```

- Có checklist: `progress = round(100 × số bước done / tổng bước)`. Chỉnh trường tiến độ không ghi đè checklist; frontend khóa ô nhập và giải thích.
- Không có checklist: nhập tiến độ thủ công. Xóa hết checklist giữ tiến độ hiện tại cho tới lần người dùng cập nhật.
- Đánh dấu hoàn thành: chọn toàn bộ bước và ghi thời điểm hoàn thành. Giữ completedAt nếu bản ghi đã hoàn thành.
- Mở lại deadline đã hoàn thành: xóa completedAt, bỏ chọn toàn bộ bước; nếu có checklist thì tiến độ về 0. Không có checklist thì mở lại in_progress dùng tiến độ hợp lệ 1–99.
- overdue được suy ra khi đọc, không lưu cứng hay chạy cron để đổi trạng thái.
- Nhân bản tạo ID mới, không giữ completedAt, tiến độ và các bước done được đặt lại.

Nguồn hành vi là [planner.ts](../apps/api/src/planner.ts); các sửa checklist gần nhất đã có test hồi quy nhưng vẫn đang ở working tree tại thời điểm viết tài liệu.

## Ngày giờ và thống kê

- Thời điểm tuyệt đối lưu UTC; giao diện/ngày nghiệp vụ theo Asia/Ho_Chi_Minh (UTC+7).
- Ngày học kỳ là ngày lịch, không phải instant; lịch lặp gồm weekday và giờ địa phương.
- Trong đợt chuyển stack giữ API hiện tại: `dueAt/startAt/endAt` là ISO có offset/UTC; trường `due/start/end` phục vụ hiển thị giờ Việt Nam khi endpoint đang có các trường này.
- API hiện chấp nhận datetime thiếu offset theo UTC+7. Không được vô tình diễn giải theo timezone máy chủ sau khi chuyển driver.
- Khoảng ngày bao gồm cả from và to; truy vấn timestamp dùng đầu ngày from tới trước đầu ngày sau to theo UTC+7.
- Danh sách deadline lọc from/to theo **hạn nộp**. Thống kê lọc bài đã xong theo **ngày hoàn thành**, bài chưa xong theo **hạn nộp**. Đây là hai mục đích khác nhau.
- Thống kê tuần dùng cùng quy tắc với thống kê khoảng ngày. onTime là completedAt <= dueAt; late là số completed trừ onTime.
- Activity là số lần hoàn thành theo ngày, hiển thị 35 ngày và cắt theo khoảng đã chọn. Streak tính toàn lịch sử hoàn thành của học kỳ đang xem; bắt đầu hôm nay nếu có hoàn thành, nếu không bắt đầu hôm qua.
- Bộ lọc thống kê cũng giới hạn tập dữ liệu dùng tính KPI trong báo cáo. Ví dụ chọn kết thúc hôm nay thì KPI 7 ngày tới không đại diện toàn bộ deadline tương lai; không thay nghĩa chỉ số âm thầm trong quá trình port.

## Điểm ưu tiên

Giữ công thức trong code, không chỉ công thức rút gọn của README sản phẩm:

```text
round(priorityWeight * 3 + urgency * 2 + (100-progress)/20
      + min(3, estimatedHours * (100-progress)/400))
priorityWeight: low=1, medium=2, high=3
urgency: hours<=0 -> 10; hours<24 -> 8; hours<72 -> 5; còn lại -> 2
```

Dashboard gợi ý top 3 deadline chưa hoàn thành; upcoming lấy tối đa 5 deadline chưa hoàn thành/chưa quá hạn. Đây là thuật toán quy tắc, không có mô hình AI.

## Chuyển kiểu dữ liệu sang PostgreSQL — đã triển khai

| SQLite | PostgreSQL hiện tại | Điểm phải kiểm |
| --- | --- | --- |
| ID INTEGER | integer identity | Giữ ID cũ; đặt lại sequence sau khi nhập; không đổi DTO sang bigint |
| Subject ID TEXT | text | Giữ nguyên cả UUID lẫn ID nguồn cũ; không ép tất cả sang uuid |
| Instant TEXT UTC | timestamptz | Không đổi instant; serialize ISO, tránh so chuỗi theo timezone |
| Ngày TEXT | date | Serialize YYYY-MM-DD; kiểm cách driver parse date |
| Giờ lặp TEXT | time without time zone | Giữ HH:mm địa phương |
| Cờ 0/1 | boolean | Ánh xạ rõ ràng khi đọc dữ liệu cũ |
| REAL giờ dự kiến | double precision | Giữ phạm vi và bước nhập hiện có |

Thay SQLite COLLATE NOCASE bằng email chuẩn hóa + unique index lower(email); giữ partial unique index học kỳ current và composite foreign key. View trạng thái cần SQL PostgreSQL tương đương, không sao chép julianday/strftime/GLOB. Kiểm tra ranh giới thời gian bằng test; không tạo index dựa trên trạng thái thay đổi theo now.

**Dữ liệu cũ cần đối chiếu:** seed/legacy import hiện có thể chèn checklist trực tiếp sau khi ghi progress. Công cụ chuyển dữ liệu phải báo mọi mismatch, không âm thầm sửa tiến độ hoặc completedAt rồi làm thay đổi lịch sử học tập. Chính sách xử lý các bản ghi sai cụ thể được ghi vào báo cáo migration trước khi cutover.
