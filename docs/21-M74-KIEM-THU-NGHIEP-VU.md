# 21 — M7.4: Kiểm chứng nhắc việc, xóa và biên lịch

Cập nhật 2026-12-04, giờ Việt Nam. Nhánh `codex/business-regression-coverage`, nền main `6dacc98` sau merge NV-03. Mốc này bổ sung bằng chứng cho các chức năng hiện có theo tài liệu 17. Không cần migration hoặc dependency mới.

## Các quy tắc đã đưa vào regression test

| Luồng | Hành vi được kiểm |
| --- | --- |
| Mốc nhắc | Deadline còn đúng 1/3/7 ngày xuất hiện theo reminderDays; vượt mốc 1 ms chưa xuất hiện. Đây là thời lượng thực, không làm tròn theo ngày lịch |
| Mức khẩn | Quá hạn khi dueAt nhỏ hơn now; đúng hạn hoặc còn tối đa 24 giờ là urgent; trên 24 giờ là soon khi đã vào cửa sổ nhắc |
| Đã đọc | Đọc một hoặc tất cả không tạo dấu trùng; dấu gắn với deadline và dueAt. Đổi hạn tạo trạng thái chưa đọc cho hạn mới; không cho tài khoản khác đọc hộ |
| Tùy chọn | Tắt nhắc trả danh sách rỗng; bật lại giữ lịch sử đã đọc. Đổi mốc mặc định áp dụng cho deadline mới, không sửa deadline cũ |
| Trạng thái | Kỳ lưu trữ và deadline hoàn thành không hiện nhắc; mở lại hiển thị theo hạn và lịch sử đã đọc |
| Xóa | Hủy không gửi DELETE; xác nhận xóa môn/kỳ dọn lịch tuần, deadline, checklist, sự kiện và dấu đã đọc. Giữ dữ liệu kỳ khác và tài khoản khác |
| Ngày và lịch | from/to bao gồm ngày đầu/cuối theo UTC+7; deadline ở 00:00 và 23:59:59.999 thuộc ngày đó. Sự kiện chạm mép nhưng không giao khoảng không xuất hiện |
| Lặp tuần | Lịch học chỉ xuất hiện trong hai ngày biên của học kỳ và các ngày ở giữa, gồm ngày nhuận; khoảng truy vấn tối đa 100 ngày tính cả đầu/cuối |
| ICS | Giữ chữ Việt/emoji, escape dấu phân cách và xuống dòng; nội dung chứa BEGIN:VEVENT không tạo sự kiện giả. UID ổn định; lịch lặp khớp calendar, không sinh buổi sau kết thúc kỳ |

Ngày kiểm thử cố định ở tháng 2/3 năm nhuận 2028 giúp kiểm đồng thời đầu tuần, cuối tuần, 29/2 và đầu tháng. Ranh giới nhắc việc dùng spy riêng cho Date.now, giữ timer/I/O thực và trả clock sau test; không dùng chờ thật nhiều ngày. Các tài khoản và database đều do fixture tạo riêng.

## Vị trí và lệnh

- [API business.test.mjs](../apps/api/tests/business.test.mjs): 5 nhóm integration qua Express/PostgreSQL, gồm kiểm quan hệ đã xóa trực tiếp ở DB. Chạy trên cả mã nguồn và bản biên dịch theo runtime fixture hiện có.
- [Desktop business.spec.ts](../tests/e2e/business.spec.ts): 3 luồng ở mỗi viewport 1440×900 và 1280×720, tổng 6 E2E. Kiểm dialog hủy/đồng ý, request DELETE, dữ liệu liên quan, màn hình sau refresh, popover thông báo và tùy chọn đã lưu.
- [database-cleanup.test.mjs](../apps/api/tests/database-cleanup.test.mjs): 2 nhóm kiểm dọn DB khi client đang hoàn tất công việc, nhiều pool ngắn hạn và giữ nguyên DB lân cận.

```powershell
npm.cmd run db:local
npm.cmd run test --workspace=@uniplan/api -- tests/business.test.mjs
npm.cmd run build
npm.cmd run typecheck:e2e
npm.cmd run test:e2e -- tests/e2e/business.spec.ts
npm.cmd run verify
```

Tests cần TEST_DATABASE_URL riêng theo tài liệu 08, không dùng DB ứng dụng hoặc tài khoản Google của chủ dự án. E2E dùng bản web/API đã build, nên build trước khi chạy riêng nếu source thay đổi. Tùy chọn hồ sơ lấy trạng thái đã lưu từ server; test click rồi chờ trạng thái checkbox và danh sách phản ánh response, không giả định thay đổi đồng bộ ngay trong click.

## Kiểm tra ICS và giới hạn bằng chứng

Đối chiếu định dạng truyền theo [RFC 5545 §3.1](https://www.rfc-editor.org/rfc/rfc5545.html#section-3.1), [TEXT §3.3.11](https://www.rfc-editor.org/rfc/rfc5545.html#section-3.3.11) và [RRULE §3.3.10](https://www.rfc-editor.org/rfc/rfc5545.html#section-3.3.10): dòng CRLF, fold tối đa 75 octet, không cắt giữa ký tự UTF-8; unfold/giải mã TEXT và mở rộng lịch tuần để so với lịch API.

Oracle trong test chỉ đọc tập con mà UniPlan xuất. Chưa phải thư viện consumer iCalendar tổng quát, chưa cam kết import thực tế trên Google Calendar/Outlook hoặc đầy đủ timezone/DST/ngoại lệ lịch. Không thêm dependency parser chỉ để kiểm đúng định dạng giới hạn này. Việt Nam dùng UTC+7 trong contract hiện tại.

Sau sửa fixture, `npm.cmd run verify` đạt: build/typecheck toàn workspace và E2E, 30 frontend, 39 API source + 39 API dist, HTTP smoke và 24 E2E desktop; teardown hoàn tất. Chưa phát hiện lỗi nghiệp vụ sản phẩm mới trong phạm vi đã kiểm. CI theo [10](10-TIEN-DO-VA-BAN-GIAO.md)/PR trên GitHub; CI mốc trước không thay cho thay đổi mới. Không suy ra mọi nghiệp vụ đã được bao phủ chỉ từ số bài kiểm thử.

## Sửa việc dọn database tạm

Lượt verify đầu có 37 API source và 37 dist đạt, HTTP smoke đạt, nhưng teardown cuối test-build thất bại với `42501 permission denied to terminate process` tại `DROP DATABASE ... WITH (FORCE)`, trùng hiện tượng từng ghi trong tài liệu 17. Log xác định lỗi từ yêu cầu cưỡng bức kết nối; không lưu đủ thông tin để kết luận backend cụ thể nào đang thoát khi lỗi xảy ra.

[Fixture database.mjs](../apps/api/tests/database.mjs) nay dùng DROP bình thường sau khi test đóng pool. Không cưỡng bức ngắt client còn hoạt động; kết nối rò rỉ thật vẫn phải báo lỗi thay vì bị che đi. Dispose dùng chung một promise khi gọi lặp; đóng pool quản trị trong finally cả khi DROP lỗi, và đóng nếu CREATE DB thất bại. Chỉ nhắm tên DB ngẫu nhiên do fixture sinh, không dọn hàng loạt các DB khác.

Thử local bằng role uniplan_test có CREATEDB nhưng không SUPERUSER. Không cấp pg_signal_backend hoặc tăng quyền role ứng dụng. Test có truy vấn đang chạy để kiểm client không bị hủy giữa chừng; thử 8 vòng tạo/đóng nhiều pool, kiểm DB đã xóa và DB lân cận còn dùng được. DB tạm của lượt lỗi đã được dọn riêng bằng role sở hữu; không xóa DB tạm cũ không thuộc lượt này.

Theo [PostgreSQL 17 DROP DATABASE](https://www.postgresql.org/docs/17/sql-dropdatabase.html), FORCE yêu cầu quyền kết thúc các kết nối còn lại; việc bỏ FORCE phù hợp với fixture vốn phải đóng kết nối của chính nó trước teardown. Chưa tuyên bố xác định mọi nguyên nhân của lỗi thoáng qua từ những lượt cũ.

## Tự thử trên giao diện

1. Dùng tài khoản thử, tạo hai deadline đã quá hạn. Bấm chuông: mở một thông báo, đóng chi tiết và đánh dấu tất cả đã đọc; số chưa đọc phải giảm đúng và giữ sau reload.
2. Trong Hồ sơ & cài đặt, tắt Nhắc việc trong ứng dụng: chuông không còn danh sách. Bật lại: có lại các mục, dấu đã đọc vẫn giữ.
3. Tạo riêng một môn có lịch tuần, deadline/checklist và sự kiện. Bấm Xóa môn rồi Hủy: mọi dữ liệu còn. Xác nhận xóa: các dữ liệu gắn với môn biến mất, môn ở học kỳ khác vẫn còn.
4. Thử tương tự với một học kỳ thử có nhiều dữ liệu; chỉ xác nhận xóa khi muốn xóa toàn bộ kỳ đó. Reload lịch/deadline để kiểm kết quả.

Sau mốc này, chốt danh sách chức năng phát hành với chủ dự án trước khi triển khai DB online/Vercel; các mở rộng như quên mật khẩu, kéo thả lịch hoặc email/push cần phạm vi và cơ chế riêng.
