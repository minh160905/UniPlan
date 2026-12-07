# 05 — Hợp đồng API

## Nguyên tắc chuyển đổi

Giữ các đường dẫn `/api`, phương thức chính, status và shape response hiện tại trong giai đoạn port. Express là thay đổi triển khai, không phải lý do đổi giao thức. Tham chiếu đầy đủ hiện tại ở [apps/api/README.md](../apps/api/README.md) và [app.ts](../apps/api/src/app.ts).

Zod schemas request hiện nằm trong `packages/contracts`. Schemas và contract tests phải khớp tài liệu này. Type suy ra từ schema thay vì định nghĩa request bằng tay ở nhiều nơi. Database schema và public DTO là hai lớp riêng.

## Danh mục endpoint hiện có

Tất cả đường dẫn bên dưới có tiền tố `/api`.

| Nhóm | Method/path | Quyền và kết quả chính |
| --- | --- | --- |
| Health | GET /health | Public, 200 |
| Readiness | GET /ready | Public, thử truy vấn students; 200 hoặc 503 |
| CSRF | GET /auth/csrf | Có phiên, 200 `{token}`, no-store |
| Auth | POST /auth/register, /auth/login | Public, 201 / 200, đặt cookie |
| Google config | GET /auth/google/config | Public, enabled/clientId/nonce khi được cấu hình; cookie challenge HttpOnly |
| Google login | POST /auth/google | Public, JSON credential/remember; kiểm ID token + nonce, 200 Profile/cookie |
| Auth methods | GET /users/me/auth-methods | Có phiên, 200 `{password,google}` |
| Google link | POST /users/me/google | Có phiên + CSRF + Google challenge/token; 200 Profile |
| Logout | POST /auth/logout | Thu hồi cookie hiện tại, 204 |
| Profile | GET/PATCH/PUT /users/me | Có phiên, 200 |
| Password | PUT /users/me/password | Có phiên, 200, thu hồi phiên cũ và tạo phiên mới |
| CRUD | /semesters, /subjects, /deadlines, /events | GET list, POST create; /:id có GET/PATCH/PUT/DELETE |
| Status | PATCH /deadlines/:id/status | 200, status đầu vào pending/in_progress/completed |
| Checklist | PUT /deadlines/:id/checklist | 200, trả deadline sau tính tiến độ |
| Duplicate | POST /deadlines/:id/duplicate | 201 |
| Calendar | GET /calendar | from/to bắt buộc, tối đa 100 ngày; semesterId tùy chọn |
| Statistics | GET /statistics/overview | semesterId/from/to; quy tắc ngày ở tài liệu 04 |
| Notifications | GET /notifications | 200, unread và items |
| Read | POST /notifications/read, /notifications/:id/read | 200 |
| Imports | GET /imports | 200, nguồn đã nhập |
| Import | POST /imports/demo, /imports/browser | 201; trùng nguồn trả 409 |
| Exports | GET /exports/json, /exports/csv, /exports/ics | 200, file và Content-Disposition |

CRUD tạo trả 201; đọc/sửa trả 200; xóa trả 204. PUT hiện có hành vi cập nhật từng trường tương tự PATCH; giữ tương thích khi port, chưa tự chuyển sang semantics thay thế toàn bộ.

**Sau NV-02:** DTO học kỳ/môn/deadline/sự kiện có `version`. PATCH/PUT/DELETE bốn tài nguyên và status/checklist deadline bắt buộc header `X-Record-Version` bằng phiên bản đã xem; thiếu trả 428 VERSION_REQUIRED, sai định dạng 400 VERSION_INVALID, bản cũ 409 RECORD_CONFLICT và không ghi. POST tạo mới/duplicate không cần header. Chi tiết contract và UX giữ bản nháp ở [19](19-NV01-NV02-TOAN-VEN-VA-XUNG-DOT.md). Không lấy version mới để tự retry bản nháp cũ.

**Sau NV-01:** import frontend cũ từ chối progress/checklist hoặc completedAt bất nhất, báo số thứ tự deadline và fieldErrors; toàn bộ thao tác rollback. Deadline 100% phải có thời điểm hoàn thành gốc. Không tự sửa dữ liệu hoặc dùng thời điểm nhập làm lịch sử hoàn thành.

**Đã triển khai:** GET /auth/csrf và header X-CSRF-Token cho request ghi có phiên (trừ login/register và Google login dùng challenge nonce riêng). Client tự bootstrap token và xóa khi đổi phiên; xem [13](13-BACKEND-POSTGRESQL.md). Google login/linking, lỗi trùng email, cấu hình Client ID và sơ đồ ở [18](18-DANG-NHAP-GOOGLE-VA-API.md); chưa có Client ID thật nên tính năng mặc định tắt.

## Ví dụ request/response

Ví dụ rút gọn đúng các trường liên quan, không phải danh sách đầy đủ DTO:

```http
POST /api/deadlines
Content-Type: application/json
Cookie: uniplan_session=<browser-managed>
X-CSRF-Token: <token-from-auth-csrf>

{
  "subjectId": "subject-example",
  "title": "Báo cáo môn Web",
  "dueAt": "2026-12-10T23:59:00+07:00",
  "priority": "high",
  "type": "project",
  "estimatedHours": 4,
  "checklist": [
    { "text": "Viết nội dung", "done": true },
    { "text": "Kiểm tra báo cáo", "done": false }
  ]
}
```

Request ghi có phiên gửi header `X-CSRF-Token`. Cookie do trình duyệt quản lý; frontend không đọc token session để tự đặt Cookie header.

```json
{
  "id": 123,
  "semesterId": 1,
  "subjectId": "subject-example",
  "title": "Báo cáo môn Web",
  "dueAt": "2026-12-10T16:59:00.000Z",
  "due": "2026-12-10T23:59",
  "progress": 50,
  "completedAt": null,
  "status": "in_progress",
  "onTime": null,
  "checklist": [
    { "text": "Viết nội dung", "done": true },
    { "text": "Kiểm tra báo cáo", "done": false }
  ]
}
```

Response status của ví dụ giả định thời điểm đọc trước hạn. Date-based status thay đổi theo thời gian, không hardcode ví dụ làm expected result cho mọi ngày.

## Query và validation

- Deadline hiện có semesterId, subjectId, search, type, status, priority, from, to, period=today|next7, sort=due|priority|progress|smart. status=open nghĩa chưa hoàn thành.
- Không thêm pagination làm đổi mảng response trong lúc port. Nếu bổ sung sau, cập nhật contracts, UI, test và tài liệu trong cùng thay đổi.
- Zod kiểm params/query/body ở backend; string query cần parse sang số/boolean tường minh. Không dùng truthiness để biến chuỗi `false` thành true.
- Client validation chỉ giúp nhập liệu; không thay owner check, unique check, thời gian và transaction ở service/DB.
- Giới hạn body: mặc định 96 KiB; legacy import 1 MiB. Snapshot JSON tối đa 5 MiB; body hai endpoint snapshot thêm 1024 byte cho wrapper/token. Express phân biệt 400 JSON lỗi, 413 quá lớn và 415 sai Content-Type.

### Thùng rác và tài khoản email

Thao tác xóa deadline, sự kiện, môn và học kỳ ghi vào thùng rác trước khi dọn bản đang dùng. Khôi phục có bước xem trước và cập nhật theo phiên bản. API email có các luồng gửi lại xác minh, xác nhận đổi địa chỉ và đặt lại mật khẩu bằng mã một lần. Xem [24](24-THUNG-RAC-TAI-KHOAN-VA-BAT-DAU.md) cho endpoint, điều kiện và biến cấu hình.

### Deadline hàng loạt và lặp hằng tuần

Batch gửi phiên bản cho từng deadline trong body để kiểm tra toàn bộ trước khi ghi. Luồng lặp hằng tuần nhận bản mẫu và ngày kết thúc để xem trước, rồi xác nhận bằng danh sách hạn nộp và mã yêu cầu chống tạo trùng. Xem [23](23-DEADLINE-HANG-LOAT-VA-LAP-TUAN.md) cho contract và các giới hạn.

### Đổi lịch từng buổi

`PUT /class-exceptions/:id` dùng ID môn, session/CSRF và `X-Record-Version` lấy từ `subjectVersion` của mục lịch. Gửi ngày và giờ bắt đầu của buổi gốc cùng thay đổi nghỉ, dời, học bù hoặc hoàn tác. Trùng giờ trả `409 CLASS_TIME_CONFLICT` và giao diện hỏi xác nhận trước khi gửi lại. Xem [22](22-DOI-LICH-TUNG-BUOI.md) cho schema, quy tắc lịch tuần và định dạng ICS/JSON.

### Phục hồi snapshot JSON (NV-03)

| Endpoint | Request / response |
| --- | --- |
| `POST /imports/snapshot/preview` | `{ snapshot }` → `200` token 10 phút, counts, kế hoạch tên/trạng thái học kỳ và warnings; chưa nhập dữ liệu học tập |
| `POST /imports/snapshot` | `{ snapshot, previewToken }` → `201` receipt `{ id, importedAt, exportedAt, counts }` |
| `GET /imports/snapshots` | `200` mảng tối đa 20 receipt mới nhất của tài khoản |

Cả ba cần phiên; POST cần Origin/CSRF. Luồng nhập bổ sung tạo ID mới và ánh xạ quan hệ; giữ dữ liệu, hồ sơ và đăng nhập đang có. Mỗi graph snapshot được nhập tối đa một lần cho mỗi tài khoản. Preview gắn với owner, nội dung và kế hoạch đích; dữ liệu đích đổi làm kế hoạch thay đổi phải xem trước lại. `409 SNAPSHOT_ALREADY_IMPORTED`, `SNAPSHOT_PREVIEW_INVALID`, `SNAPSHOT_PREVIEW_STALE`; file không hợp lệ trả `400 VALIDATION_ERROR` hoặc `SNAPSHOT_INVALID`. Khôi phục lỗi rollback toàn bộ. JSON export lấy graph nhất quán trong transaction cùng khóa owner với thao tác ghi. Chi tiết schema, giới hạn, quy tắc tên/kỳ current và sơ đồ: [20](20-NV03-PHUC-HOI-JSON.md).

## Lỗi và HTTP client

Lỗi JSON giữ message; lỗi Zod trả thêm code và fieldErrors. Lỗi nghiệp vụ có thể có code; lỗi DB/body parser dùng message chung. Không bọc mọi response thành cấu trúc mới.

```json
{
  "message": "Dữ liệu không hợp lệ.",
  "code": "VALIDATION_ERROR",
  "fieldErrors": { "title": ["Vui lòng nhập tiêu đề."] }
}
```

`code/fieldErrors` đã dùng cho lỗi Zod hiện tại. Không trả SQL, stack trace, password hash hoặc token trong thông báo lỗi.

| HTTP | Ý nghĩa / xử lý frontend |
| --- | --- |
| 400 | Dữ liệu/quy tắc không hợp lệ; giữ form, chỉ lỗi theo trường khi có |
| 401 | Phiên thiếu/hết hạn; hủy request, xóa cache riêng tư, về login |
| 403 | Origin/CSRF/quyền bị từ chối; không tự retry |
| 404 | Không có hoặc không thuộc người dùng; không tiết lộ owner |
| 409 | Trùng email/mã/tên/nguồn nhập hoặc xung đột; giữ form |
| 413/415 | File/body quá lớn hoặc không đúng kiểu |
| 429 | Bị giới hạn; giải thích cần thử lại sau |
| 428 | Thiếu phiên bản khi sửa/xóa; client cần tải lại/cập nhật |
| 500 | Lỗi nội bộ; thông báo chung, log phía server |

Fetch wrapper phải kiểm response.ok, bỏ parse JSON cho 204, hỗ trợ AbortSignal và phân biệt network error. Tải export dùng response file, không đưa qua hàm chỉ nhận JSON. Không retry mutation tự động; query chỉ retry lỗi tạm thời có giới hạn, không retry 400/401/403/404.

M4 đã nối fieldErrors vào React Hook Form, Query key tách theo tài khoản/phạm vi và invalidation sau ghi; xem [14](14-M4-ROUTER-QUERY-VA-FORM.md).

Logout/đổi mật khẩu làm token CSRF cũ mất hiệu lực; frontend lấy token mới cùng session mới trước mutation tiếp theo. CSRF token chỉ ở bộ nhớ phiên frontend, không dùng nó thay cho cookie xác thực.
