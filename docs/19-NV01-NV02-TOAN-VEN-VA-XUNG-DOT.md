# 19 — NV-01/NV-02: Toàn vẹn import và xung đột nhiều tab

Cập nhật 2026-12-04, giờ Việt Nam. NV-01/NV-02 đã merge PR #3 (`ebb7aa8`), sau Google PR #2 (`aec7011`). Giữ giao diện desktop/Open Sans. Phần phục hồi JSON NV-03 được triển khai tiếp trên nhánh riêng; xem [20](20-NV03-PHUC-HOI-JSON.md) và [bàn giao](10-TIEN-DO-VA-BAN-GIAO.md).

## NV-01 — Nhập bản frontend cũ

`POST /api/imports/browser` kiểm trước các deadline của tệp:

- Checklist tối đa 50 bước, nội dung không rỗng và done phải là boolean.
- Khi có checklist, progress được cung cấp phải khớp tỷ lệ làm tròn số bước done. Nếu bỏ progress, suy ra từ checklist; không có checklist thì giữ tiến độ thủ công, mặc định 0.
- Progress 100 phải có completedAt gốc hợp lệ. Không dùng giờ hiện tại để thay lịch sử hoàn thành không được cung cấp.
- Progress dưới 100 không được có completedAt. Ngày giờ chuẩn hóa về cùng instant UTC, không diễn giải theo timezone máy chủ.

Tệp không nhất quán trả **400 / LEGACY_IMPORT_INVALID**, kèm thông báo số thứ tự deadline và fieldErrors như `deadlines.0.progress`. Không tự đổi progress/checklist hoặc sửa lịch sử để ép nhập thành công. Người dùng sửa tệp rồi thử lại; lần lỗi không đánh dấu nguồn đã nhập. Validation còn lại/quan hệ sai trong transaction cũng rollback toàn bộ kỳ/môn/deadline/checklist và marker import.

Import hợp lệ dùng cùng `planner.saveDeadline` và transaction checklist như thao tác thường. Nếu hoàn thành, khôi phục completedAt gốc đã kiểm trong cùng transaction. Sửa tên sau import không làm tiến độ hoặc ngày hoàn thành tự nhảy.

Không tự sửa dữ liệu đã nhập trước đây. Bộ mẫu demo và CLI chuyển SQLite giữ phạm vi/hành vi riêng; CLI vẫn báo mismatch thay vì tự sửa lịch sử. Tệp JSON export version 1 của ứng dụng hiện tại vẫn chưa có luồng import qua UI (NV-03).

## NV-02 — Phiên bản bản ghi

DTO **Semester, Subject, Deadline/DeadlineDetail, CalendarEvent** có thêm `version: number`:

```json
{"id":123,"title":"Báo cáo","progress":0,"completedAt":null,"version":1}
```

Sửa/xóa bản ghi và đổi status/checklist phải gửi **version của bản mà người dùng đã xem/bắt đầu sửa** qua header `X-Record-Version`:

```http
PATCH /api/deadlines/123
Content-Type: application/json
Cookie: uniplan_session=<browser-managed>
X-CSRF-Token: <session-csrf>
X-Record-Version: 1

{"title":"Báo cáo mới","progress":0}
```

| Endpoint | Yêu cầu version |
| --- | --- |
| PATCH/PUT /semesters/:id, /subjects/:id, /deadlines/:id, /events/:id | Bắt buộc |
| DELETE cùng bốn tài nguyên | Bắt buộc, qua header; không cần body |
| PATCH /deadlines/:id/status | Bắt buộc, version của deadline |
| PUT /deadlines/:id/checklist | Bắt buộc, version của deadline gắn với bản nháp checklist |
| POST tạo mới/import | Không cần; server tạo version |
| POST /deadlines/:id/duplicate | Không cần; đọc nguồn hiện tại và tạo ID/version mới, không sửa nguồn |
| Profile/password/Google/notifications | Giữ hợp đồng hiện có, không áp dụng version ở đợt này |

Header là số nguyên dương, không có dấu nháy. Không dùng version từ body để ghi đè cột DB. Đây là revision phục vụ chỉnh sửa, không phải ETag/cache validator: trạng thái quá hạn hoặc số đếm liên quan có thể thay đổi khi revision của các trường bản ghi không đổi.

Kiểm owner trước rồi kiểm version **bên trong transaction ghi đang khóa theo tài khoản**. Hai request cùng version tới cùng bản ghi chỉ có một request được ghi. Ghi hợp lệ tăng version; DB trigger bảo đảm cả SQL trực tiếp/cập nhật ngầm cũng tăng, bao gồm học kỳ cũ tự chuyển archived khi đặt kỳ khác current.

```mermaid
sequenceDiagram
  participant A as Tab A
  participant B as Tab B
  participant S as API và PostgreSQL
  A->>S: GET deadline, version 1
  B->>S: Hoàn thành, X-Record-Version 1
  S-->>B: 200, progress 100, version 2
  A->>S: Lưu bản nháp cũ, X-Record-Version 1
  S-->>A: 409 RECORD_CONFLICT, không ghi
  A->>A: Giữ bản nháp và hiển thị xung đột
  A->>S: Người dùng chọn tải bản mới
  S-->>A: Bản version 2
  A->>S: Sau kiểm tra, lưu với version 2
  S-->>A: 200, version 3
```

### HTTP/lỗi

| HTTP/code | Ý nghĩa |
| --- | --- |
| 428 / VERSION_REQUIRED | Thiếu header; client cũ cần tải lại hoặc được cập nhật |
| 400 / VERSION_INVALID | Header không phải số nguyên dương an toàn |
| 409 / RECORD_CONFLICT | Version không còn hiện tại; không ghi/xóa dữ liệu |
| 404 | Không có hoặc không thuộc người dùng, không tiết lộ version của tài khoản khác |

POST và shape response mảng cũ giữ nguyên ngoài trường version bổ sung. Đây là thay đổi bắt buộc đối với client ghi: cập nhật frontend và API cùng release. Không tự GET version mới rồi gắn vào **bản nháp cũ** để né 409; cách đó sẽ tái tạo lỗi ghi đè. Các helper test cũ có thể tự GET version cho trường hợp không thử stale write; test concurrency mới luôn truyền version đã chụp tường minh.

## Giao diện xử lý xung đột

- RecordEditor giữ snapshot item/version từ lúc mở. Sau 409, nội dung người dùng nhập vẫn còn và có nút **Tải bản mới**.
- Tải bản mới cần xác nhận thay bản nháp. Hủy xác nhận giữ nguyên nội dung/version cũ; đồng ý mới tải/reset fields, checklist metadata và revision. Không tự merge hoặc tự retry mutation với version mới.
- Checklist giữ cả nháp và revision gốc khi refetch nền. Nếu bản server thay đổi, bấm lưu nháp cũ vẫn trả 409 dù UI đã tải dữ liệu mới ở nền. Chỉ tăng baseline khi form sạch hoặc sau lưu/tải bản mới có chủ đích.
- Quick status/delete/đặt kỳ current gửi revision của item đang hiển thị. Khi conflict, Query tải lại dữ liệu liên quan cho đúng tài khoản để danh sách có thể hiển thị trạng thái mới; việc này không tự reset bản nháp editor/checklist.
- Các dialog lỗi unique thông thường vẫn giữ form như trước; chỉ RECORD_CONFLICT mới hiện lựa chọn tải bản mới.

## Migration và vận hành

Migration [0002_moaning_blazing_skull.sql](../apps/api/drizzle/0002_moaning_blazing_skull.sql) thêm version default 1 cho bốn bảng, hàm/trigger tăng revision và bổ sung version vào `deadline_overview`. View giữ thứ tự các cột cũ, thêm version ở cuối. Không rewrite progress/completedAt, xóa session hay thay Google identity. Không sửa migration 0000/0001 đã chạy.

Đã backup/restore DB Docker trước nâng cấp. Chạy `npm.cmd run docker:up` để build/migrate và phục vụ đồng bộ API/web. Node ngoài Docker chạy build → db:migrate → restart API theo tài liệu 13. Sau đổi bản nên reload tab cũ; header version thiếu trả 428 thay vì ghi mù.

## Kiểm chứng

- Typecheck/build đạt. Frontend 27 test; API 25 nhóm cho source và dist (bao gồm test migration bổ sung); 14 E2E desktop cho 1440×900 / 1280×720.
- API import: mismatch, completedAt thiếu/sai trạng thái, checklist quá giới hạn, quan hệ sai rollback, sửa tệp thử lại, bảo toàn ngày hoàn thành khi đổi tên.
- API concurrency: stale edit/status/checklist/delete bị từ chối; header thiếu/sai; owner khác 404; hai ghi cùng revision cho đúng một 200 và một 409; kỳ/môn/sự kiện cũng bảo vệ, implicit archive tăng revision.
- Migration: nâng từ schema trước NV-02 có sẵn kỳ/môn/deadline/checklist/sự kiện, password, Google identity và session; dữ liệu còn nguyên, version bắt đầu 1; SQL cố gán version 999 vẫn được trigger tăng từ bản cũ; migrate lại không reset revision.
- E2E: giữ nháp và dữ liệu server sau conflict; hủy/đồng ý tải bản mới; tiến độ chuyển sang chế độ checklist sau reload; checklist nháp qua refetch vẫn gửi version cũ; file legacy lỗi rồi sửa nhập lại, đổi tên giữ lịch sử.
- Lượt verify đầu chạy 24 nhóm API/source và 24 dist; sau bổ sung migration test chạy riêng thêm 1 nhóm trên mỗi runtime. Không khẳng định 25 nhóm đã chạy trong cùng lượt verify đó; CI của nhánh sẽ chạy toàn bộ.
- Docker cuối build/healthy; restart giữ session/checklist, pg_dump/restore so khớp 15 bảng/view sau migration version. Runtime audit 0 lỗ hổng. Client ID Google và volume cũ được giữ nguyên.

## Tự thử desktop

1. Mở http://localhost:8080, reload để nhận bản mới. Mở cùng một deadline **không checklist** trong hai tab.
2. Tab A mở Chỉnh sửa và đổi tên, chưa lưu. Tab B đánh dấu hoàn thành.
3. Tab A bấm Lưu: phải báo bản ghi đã thay đổi, giữ tên vừa gõ; tiến độ phía server vẫn 100%.
4. Tab A chọn Tải bản mới → Hủy: nháp vẫn còn. Chọn lại → Đồng ý: nhận tên/tiến độ mới; sửa và lưu lại bình thường.
5. Thử checklist tương tự: hai tab sửa cùng danh sách; tab lưu sau phải báo conflict, không ghi đè danh sách tab lưu trước.

Phiên bản kiểm các thay đổi của bản ghi/các thao tác phụ thuộc ghi vào nó, không phải lịch sử chỉnh sửa/undo hay cơ chế merge cộng tác. NV-03, quên mật khẩu, phân trang và các tính năng mở rộng tiếp tục theo tài liệu 17.
