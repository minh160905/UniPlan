# Database mẫu UniPlan

`uniplan-demo.sqlite` là database SQLite đã nạp dữ liệu. Có thể mở trực tiếp bằng trình đọc SQLite. `schema.sql` định nghĩa 7 bảng và view `deadline_overview`. View suy ra trạng thái quá hạn theo thời điểm truy vấn và phân biệt bài nộp đúng hạn với bài nộp trễ.

Database có 14 sinh viên, 37 học kỳ, 186 môn học, 290 buổi học lặp theo tuần, 1.238 deadline, 3.095 mục checklist và 530 sự kiện. Tài khoản mẫu dùng miền `example.edu`. Dữ liệu bao phủ bốn nhóm ngành, ba trạng thái học kỳ, năm loại deadline, ba mức ưu tiên, ba mốc nhắc việc và các trường hợp trống.

## Dữ liệu trong giao diện

Sau khi đăng nhập, vào **Hồ sơ & cài đặt → Dữ liệu mẫu → Nạp bộ mẫu**. Backend sao chép 3 học kỳ, 15 môn, 119 deadline và 43 sự kiện của Nguyễn Minh vào tài khoản hiện tại. Các mốc thời gian dịch theo ngày nạp để có deadline hôm nay, sắp tới và quá hạn.

Dữ liệu ứng dụng hiện được lưu trong PostgreSQL theo DATABASE_URL. Schema hiện tại ở apps/api/src/db/schema.ts và apps/api/drizzle. schema.sql và legacy-auth-schema.sql tại đây chỉ dành cho seed/fixture nguồn SQLite cũ. Tệp mẫu luôn được mở ở chế độ chỉ đọc. `demo.json` cung cấp thông tin môn học để chuyển các deadline đã lưu bằng `localStorage` từ phiên bản frontend cũ. Xem thêm [hướng dẫn backend](../apps/api/README.md).

## Tạo bộ mẫu mới

Dùng Node.js 24. Chạy lệnh sau từ thư mục dự án. Chọn thư mục đầu ra mới để giữ bộ mẫu đã có, và chọn ngày tham chiếu theo nhu cầu demo.

```powershell
node database/seed.mjs 2026-11-22 database/demo-moi
```

Lệnh xuất lại tệp SQLite và bản JSON của học kỳ mẫu. Các thời điểm trong SQLite dùng UTC. Ngày học kỳ, giờ học lặp và ngày giờ trong JSON theo giờ Việt Nam.

## Truy vấn ví dụ

```sql
SELECT status, COUNT(*) AS total
FROM deadline_overview
WHERE student_id = 1
GROUP BY status;

SELECT s.code, d.title, d.due_at, d.progress, d.status
FROM deadline_overview AS d
JOIN subjects AS s ON s.id = d.subject_id
JOIN semesters AS h ON h.id = d.semester_id
WHERE d.student_id = 1 AND h.state = 'current'
ORDER BY d.due_at;
```
