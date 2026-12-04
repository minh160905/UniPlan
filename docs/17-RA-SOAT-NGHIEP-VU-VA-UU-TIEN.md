# 17 — Rà soát nghiệp vụ và thứ tự hoàn thiện

Cập nhật 2026-12-04, giờ Việt Nam. Đối chiếu code tại `main` / merge commit `2836f93` với README sản phẩm, tài liệu 04–06 và tests hiện có. Đây là kết quả rà soát, chưa triển khai các đề xuất bên dưới.

**Cập nhật sau rà soát:** NV-01/NV-02 đã sửa và merge PR #3 (`ebb7aa8`); xem [19](19-NV01-NV02-TOAN-VEN-VA-XUNG-DOT.md). Google đã merge PR #2 và người dùng test local thành công. NV-03 đã merge PR #4 (`6dacc98`), chế độ thêm vào tài khoản đã có dữ liệu, preview/xác nhận/chống trùng; xem [20](20-NV03-PHUC-HOI-JSON.md). M7.4 bổ sung kiểm thử nhắc việc, cascade và biên lịch/xuất trên nhánh `codex/business-regression-coverage`; xem [21](21-M74-KIEM-THU-NGHIEP-VU.md) và trạng thái kiểm chứng ở [10](10-TIEN-DO-VA-BAN-GIAO.md). Các phát hiện/bảng kiểm bên dưới lưu baseline trước sửa.

## Kết luận

UniPlan đã có các luồng chính cho một ứng dụng quản lý học tập cá nhân: đăng nhập → học kỳ → môn/lịch tuần → deadline/checklist/sự kiện → lịch/tổng quan/thống kê. Các luồng này đã có API, lưu PostgreSQL và UI, không chỉ là demo giao diện.

M1–M6 hoàn tất là hoàn tất chuyển stack và hạ tầng kiểm thử local/CI/Docker. Chưa thể đồng nhất với sản phẩm đã đầy đủ mọi chức năng hoặc sẵn sàng vận hành public. Ưu tiên tiếp theo là tính nhất quán dữ liệu, bảo vệ chỉnh sửa nhiều tab, rồi khả năng phục hồi dữ liệu của từng tài khoản.

## Phạm vi và cách kiểm

- Đọc README, hợp đồng API, schema, services, forms, 7 trang giao diện và các test hiện có. Chỉ xét desktop.
- Chạy các tình huống bổ sung qua HTTP API source trên PostgreSQL tạm riêng, tài khoản giả và cổng ngẫu nhiên; fixture đóng server/pool và dọn DB của mình. Không nhập/sửa dữ liệu demo hoặc Docker của người dùng.
- Đối chiếu việc nhập checklist cũ, sửa từ hai phiên và bộ mẫu. Script/báo cáo local: `data/audit-business.mjs`, `data/business-audit-report.json`, được gitignore. Bằng chứng và bước tái hiện dưới đây đủ để viết regression test sau này; script local không phải test CI đã commit.
- Chạy lại Vitest: 22 frontend đạt. Lượt đầu nhóm API có 10/11 đạt, một bài lỗi cleanup `DROP DATABASE ... WITH (FORCE)` với `permission denied to terminate process`; chạy riêng bài đó đạt, chạy lại toàn bộ API đạt 11/11. Chưa xác định nguyên nhân lỗi cleanup, không khẳng định đã sửa.
- Không chạy lại toàn bộ E2E/Docker trong lượt rà này; bằng chứng mốc trước ở tài liệu 16/10. Không có benchmark tải lớn hoặc diễn tập gửi email/push.

## Ma trận chức năng

| Nhóm | Hiện có | Giới hạn / việc còn thiếu |
| --- | --- | --- |
| Tài khoản | Đăng ký, đăng nhập, remember, đăng xuất; session/CSRF và dữ liệu theo owner | Chưa có quên mật khẩu, xác minh email, trang quản lý các phiên |
| Hồ sơ/cài đặt | Sửa tên/email/ngành, đổi mật khẩu thu hồi phiên cũ; theme, bật/tắt nhắc việc, mốc mặc định | Đổi email chưa có bước xác minh email mới |
| Học kỳ | Tạo/sửa/xóa, ngày hợp lệ, đặt hiện tại/lưu trữ, đếm môn/deadline | Archived là nhãn và loại khỏi nhắc việc; chưa khóa ghi, phù hợp quy tắc hiện tại |
| Môn học | CRUD, mã môn duy nhất trong kỳ, giảng viên/màu/ghi chú/vị trí, tìm kiếm | Chưa cảnh báo trùng giờ giữa hai môn; không được coi là lỗi vì quy tắc hiện tại chỉ cấm trùng trong một môn |
| Lịch tuần | Nhiều slot theo thứ/giờ/hình thức/vị trí; ràng buộc ngày học kỳ khi sinh lịch | Chưa có ngoại lệ nghỉ/bù hoặc chỉnh một buổi của lịch lặp |
| Deadline | CRUD, loại/ưu tiên/hạn/giờ dự kiến/link, nhân bản, hoàn thành/mở lại | Chưa có deadline tự lặp, thao tác hàng loạt hoặc lịch sử thay đổi |
| Checklist | Thêm/sửa/xóa bước, tự tính tiến độ, hoàn thành/mở lại đồng bộ | Luồng nhập legacy có thể bỏ qua tính nhất quán; xem NV-01 |
| Tìm/lọc/sắp xếp | Từ khóa, môn/loại/trạng thái/ưu tiên/ngày, bộ lọc nhanh, URL lưu bộ lọc | Chưa phân trang API; truy vấn deadline còn tải toàn bộ tập lọc rồi tìm/sắp xếp một phần trong JS |
| Lịch/sự kiện | Tháng/tuần/danh sách, lịch tuần + deadline + sự kiện, tạo/sửa/xóa sự kiện, in lịch | Chưa kéo thả/dời lịch hoặc quản lý ngoại lệ lịch lặp; không bắt buộc cho bản cơ bản |
| Tổng quan/ưu tiên | KPI, top 3 theo điểm, tối đa 5 deadline sắp tới, tiến độ theo môn | Thuật toán quy tắc; không phải AI. Lời chào hiện chỉ ghép tên, chưa thay theo buổi như README mô tả |
| Thống kê | Theo kỳ/30 ngày, đúng/trễ hạn, tuần, hoạt động 35 ngày, streak, ngày UTC+7 | UI chưa chọn khoảng ngày tùy ý dù API có from/to; KPI cũng chịu khoảng lọc theo tài liệu 04 |
| Nhắc việc | Trong ứng dụng, mốc 1/3/7 ngày, quá hạn, đếm chưa đọc/đánh dấu đọc, bỏ kỳ archived | Chưa có email, Web Push hoặc tác vụ nền; khi đóng web không có kênh gửi chủ động |
| Nhập/xuất | Nạp demo, nhập frontend cũ một lần/tài khoản; tải JSON/CSV/ICS | JSON hiện tại không nhập lại được; xem NV-03. CSV/ICS là xuất, chưa có import |
| Xóa dữ liệu | Xác nhận trước xóa, cascade môn/kỳ sang dữ liệu liên quan | Chưa có thùng rác/undo; chưa có xóa tài khoản từ UI |

“Chưa có” là hiện trạng, không mặc định là yêu cầu phải xây. Quên mật khẩu, email/push, lịch lặp, thùng rác và phân trang cần chốt phạm vi sản phẩm trước khi đưa thành cam kết.

## Phát hiện cần ưu tiên

### NV-01 — Cao: nhập legacy có thể làm checklist và tiến độ bất nhất

**Đã tái hiện qua API.** Payload hợp lệ cho import legacy có `progress: 0` và hai bước checklist đều `done: true`. Kết quả nhập trả 201; đọc deadline thấy tiến độ 0 trong khi 2/2 bước đã xong. Chỉ PATCH tên sau đó làm tiến độ nhảy lên 100 và tạo completedAt ở thời điểm sửa tên. Điều này làm thay đổi thống kê hoàn thành dù người dùng chỉ đổi tên.

Nguồn: [imports.ts](../apps/api/src/imports.ts), hàm `importBrowser`, gọi `planner.saveDeadline` trước rồi chèn checklist trực tiếp ở đoạn `const steps = v.records(row.checklist...)`. `saveDeadline` trong [planner.ts](../apps/api/src/planner.ts) tính lại tỷ lệ từ checklist có sẵn khi sửa.

Bộ mẫu demo hiện tại đã kiểm: 119 deadline, không có mismatch tỷ lệ checklist. Không suy rộng lỗi này thành dữ liệu mẫu đang hỏng hoặc DB người dùng đã hỏng; trường hợp lệch được tạo từ payload thử riêng.

Đề xuất an toàn: kiểm toàn bộ payload trước khi ghi, báo rõ dòng/deadline nào có tiến độ lệch checklist và từ chối import bằng lỗi 400, rollback toàn bộ. Nếu muốn chuẩn hóa dữ liệu cũ thay vì từ chối, phải có preview/chính sách giữ completedAt và xác nhận cách xử lý lịch sử; không tự sửa âm thầm. Thêm regression cho mismatch, completedAt, rollback, nhập hợp lệ và sửa tên không đổi tiến độ ngoài ý muốn.

### NV-02 — Cao: form cũ có thể ghi đè trạng thái mới từ tab khác

**Đã tái hiện qua hai phiên cùng tài khoản.** Tab A đọc deadline không checklist, tiến độ 0. Tab B đánh dấu hoàn thành → 100. Tab A chỉ đổi tên nhưng gửi payload đầy đủ như RecordEditor đang làm → API trả 200, tiến độ về 0 và completedAt bị xóa.

Nguồn: [forms.ts](../apps/web/src/lib/forms.ts), `recordFields` / `recordPayload` gửi cả progress và các trường cũ; [app.ts](../apps/api/src/app.ts) CRUD đọc bản hiện tại nhưng vẫn nhận giá trị cũ từ body. Schema/DTO chưa có version hoặc điều kiện If-Match. Lock theo owner và transaction hiện có bảo đảm ghi tuần tự/nhất quán nội bộ, không phát hiện bản nháp đã lỗi thời.

Đây là khoảng trống đã được ghi ở giới hạn tài liệu 10, nay có tình huống tái hiện. Đề xuất thêm version và kiểm version trong cùng transaction cho cập nhật/xóa; bản cũ trả 409 và UI giữ nháp, cho người dùng tải bản mới/đối chiếu. Gửi riêng trường thay đổi giúp giảm ghi đè ngoài ý muốn nhưng không thay thế hoàn toàn kiểm xung đột, đặc biệt với checklist.

Điều kiện đạt: hai tab sửa cùng deadline không làm mất cập nhật âm thầm; xung đột giữ nháp; checklist/status cũng kiểm version; thông báo lỗi đủ rõ. Xem xét cùng nguyên tắc cho môn, học kỳ và sự kiện.

### NV-03 — Vừa: chưa có vòng xuất JSON → phục hồi tài khoản

**Khoảng trống chức năng, không phải endpoint đang làm sai hợp đồng.** [reports.ts](../apps/api/src/reports.ts) xuất JSON có `version: 1`, profile, semesters, subjects, deadlines và events. Trình chọn file ở [ProfilePage.tsx](../apps/web/src/features/profile/ProfilePage.tsx) chỉ nhận snapshot frontend cũ, chủ động từ chối file có `version`. API cũng chỉ có import demo/browser, chưa có import snapshot hiện tại.

Vì vậy “Tải JSON” hiện là xuất/tra cứu, chưa phải nút sao lưu có thể phục hồi qua UI. Backup pg_dump của tài liệu 16 phục hồi DB ở cấp vận hành, là một luồng khác với nhập dữ liệu cho một tài khoản.

Đề xuất: thêm schema snapshot có version, preview số lượng/lỗi/quan hệ, giới hạn kích thước, ánh xạ ID mới theo tài khoản đăng nhập, giữ UTC/completedAt, transaction và kiểm chống nhập trùng. Ban đầu chọn import vào tài khoản rỗng hoặc chế độ thêm mới rõ ràng; không tự ghi đè/xóa dữ liệu đang có. Không nhập credentials/session từ file JSON.

Điều kiện đạt: export A → import vào tài khoản B mới → nội dung kỳ/môn/slot/deadline/checklist/sự kiện và lịch sử hoàn thành khớp; owner là B, A giữ nguyên; file sai rollback toàn bộ; import lặp có hành vi xác định.

## Kiểm thử cần bổ sung

| Phạm vi | Hiện có | Cần thêm |
| --- | --- | --- |
| Import | API: nạp mẫu, nhập cũ, quan hệ sai rollback, restart giữ dữ liệu | Checklist mismatch/completedAt, file lỗi/preview trên UI, JSON round trip khi xây NV-03 |
| Nhiều phiên | API: ghi đồng thời giữ một kỳ current, checklist/status nguyên tử; frontend giữ nháp qua refetch | Form cũ lưu sau tab khác, sửa checklist từ hai tab, conflict UX |
| Nhắc việc | API có kiểm unread và đọc một thông báo | Tắt/bật, từng mốc nhắc, archived, đổi hạn sau đọc, đọc tất cả, ranh giới 24 giờ |
| Xóa | API kiểm cascade môn sang deadline/sự kiện và owner | E2E hủy/xác nhận xóa môn/kỳ và kiểm toàn bộ phần liên quan |
| Xuất | API kiểm CSV formula, ICS cơ bản và JSON theo owner; E2E tải JSON | Unicode/fold dòng ICS, lịch lặp đúng biên kỳ; parse bằng consumer khi chuẩn bị cam kết tương thích công cụ ngoài |
| Test DB | Tạo/migrate/dọn DB tạm riêng | Điều tra lỗi cleanup thoáng qua đã gặp; không cấp superuser cho role app để làm test xanh |

Số test hiện có không chứng minh mọi nhánh nghiệp vụ đều được bao phủ. Các probe trong lượt rà này không đổi expected result của tests và không sửa source để che lỗi.

## Thứ tự đề xuất

1. **M7.1 — Toàn vẹn dữ liệu:** NV-01 + regression import; điều tra cleanup test riêng nếu lỗi lặp lại. Chốt chính sách xử lý dữ liệu legacy bất nhất trước khi cho người dùng nhập thật.
2. **M7.2 — Chỉnh sửa nhiều tab:** NV-02, contract version, migration, API và UI conflict. Tiếp tục giữ bố cục desktop hiện tại.
3. **M7.3 — Phục hồi theo tài khoản:** NV-03, preview/import JSON và E2E round trip.
4. **M7.4 — Bổ sung test nghiệp vụ:** các nhánh nhắc việc, cascade và biên lịch/xuất ở bảng trên; sửa vấn đề thực tế nếu test phát hiện.
5. **Chốt phạm vi phát hành:** đối chiếu đề bài chính thức nếu có. Với người dùng public, ưu tiên quên mật khẩu/xác minh email và vận hành backup; với demo học phần, không tự yêu cầu mọi tính năng mở rộng.
6. **Sau đó mới DB online/Vercel:** chọn nơi chạy Express, kết nối DB, cookie/origin/HTTPS và backup theo topology thực tế. Chưa thực hiện chuyển dữ liệu hoặc deploy trong lượt rà này.

Tạm để sau: kéo thả lịch, email/push, ngoại lệ nghỉ/bù, deadline lặp, hàng loạt, thùng rác, phân trang/tối ưu tải lớn. Chưa có kết quả benchmark để đặt ngưỡng bắt buộc; không đưa Redis/microservices chỉ để lấp danh sách stack.
