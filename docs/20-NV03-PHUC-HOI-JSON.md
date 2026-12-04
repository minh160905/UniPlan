# 20 — NV-03: Phục hồi JSON UniPlan

Cập nhật 2026-12-04, giờ Việt Nam. Nhánh `codex/json-snapshot-restore`, nền main đã merge NV-01/NV-02 ở `ebb7aa8`. Theo lựa chọn của chủ dự án, phục hồi **nhập thêm vào cả tài khoản đã có dữ liệu**, có xem trước và xác nhận. Không ghi đè hoặc tự gộp dữ liệu theo tên.

Đã merge [PR #4](https://github.com/minh160905/UniPlan/pull/4) vào main tại `6dacc98`; CI checks/docker của cả nhánh và PR đều xanh trước merge. Chi tiết bàn giao ở [10](10-TIEN-DO-VA-BAN-GIAO.md).

## Hành vi sản phẩm

Trong **Hồ sơ & cài đặt → Phục hồi từ JSON UniPlan**, chọn tệp tải bằng **Xuất dữ liệu → Tải JSON**, bấm **Xem trước phục hồi**, kiểm số lượng và tên/trạng thái học kỳ sau nhập, rồi **Xác nhận phục hồi**. Hủy hoặc chỉ xem trước không tạo dữ liệu học tập.

Phục hồi học kỳ, môn học, lịch tuần, deadline, checklist và sự kiện. Mỗi bản ghi được cấp ID mới thuộc tài khoản đang đăng nhập, ánh xạ quan hệ theo ID nguồn. Giữ nội dung, giờ UTC+7/instant UTC, tỷ lệ checklist, tiến độ, ngày hoàn thành gốc, liên kết tài liệu và loại sự kiện. Revision bản ghi do hệ thống đích tạo, không sao chép version chỉnh sửa từ tệp.

- Tài khoản, email, mật khẩu, liên kết Google, phiên và cài đặt hiện tại được giữ nguyên. Profile trong tệp chỉ là metadata, không phục hồi.
- Học kỳ trùng tên được đổi thành `Tên gốc (nhập 2)`, tăng số nếu vẫn trùng và giới hạn độ dài tên. Tên thực tế được hiển thị trong bước xem trước.
- Nếu đích đã có kỳ current, kỳ current của tệp được nhập thành **Sắp tới**, không tự lưu trữ kỳ đang dùng. Nếu đích chưa có current thì giữ trạng thái nguồn. Mỗi tệp chỉ được có tối đa một current.
- Các môn luôn nằm trong học kỳ mới được tạo; không nối vào môn/học kỳ cũ dựa trên tên hoặc mã. Xóa/sửa bản nhập không tác động bản nguồn ở tài khoản khác.
- Cùng một nội dung sao lưu chỉ nhập thành công **một lần/tài khoản**. Đổi định dạng JSON, thứ tự mảng, exportedAt, profile hoặc revision/status/score hiển thị không làm mất dấu đã nhập. Đích khác vẫn có thể nhập độc lập.

Phạm vi này chưa có chế độ ghi đè/đồng bộ, bỏ dấu đã nhập, phục hồi chọn lọc hoặc merge bản sao khác nhau. Dấu đã nhập vẫn được giữ nếu người dùng xóa dữ liệu học tập sau đó. Không coi đây là cơ chế undo hay thay thế backup DB trong tài liệu 16.

## API

Tất cả endpoint cần phiên UniPlan, cùng origin và X-CSRF-Token khi POST. Không nhận studentId đích từ client.

| Method/path | Request | Response |
| --- | --- | --- |
| POST /api/imports/snapshot/preview | `{snapshot}` | 200 SnapshotPreview: token, hạn, ngày xuất, counts, danh sách tên/trạng thái đích và warnings |
| POST /api/imports/snapshot | `{snapshot,previewToken}` | 201 SnapshotReceipt: id, importedAt, exportedAt, counts |
| GET /api/imports/snapshots | Không có body | 200, tối đa 20 receipt gần nhất của tài khoản, mới nhất trước |

`snapshot.version=1` là phiên bản định dạng tệp, khác `record.version` của NV-02. Định dạng nguồn giữ tương thích JSON đã xuất trước khi thêm revision: version trên từng bản ghi và các field hiển thị không bắt buộc, không được áp dụng vào đích.

```json
{
  "snapshot": {
    "version": 1,
    "exportedAt": "2026-12-04T10:00:00.000Z",
    "profile": {"name": "Metadata nguồn không được áp dụng"},
    "semesters": [
      {"id": 10, "name": "Học kỳ 1", "start": "2026-09-01", "end": "2027-01-31", "state": "current"}
    ],
    "subjects": [],
    "deadlines": [],
    "events": []
  }
}
```

Ví dụ trên là backup hợp lệ chỉ có học kỳ. Request xác nhận gửi lại cùng snapshot và previewToken nhận từ preview. Token ngẫu nhiên 32 byte, DB lưu SHA-256, hạn 10 phút; token gắn với user, hash nội dung chuẩn hóa và hash phương án tên/trạng thái đích. Không lưu tệp gốc trong DB.

```mermaid
sequenceDiagram
  participant U as Người dùng desktop
  participant W as Web
  participant A as API
  participant D as PostgreSQL
  U->>W: Chọn JSON và xem trước
  W->>A: POST preview, snapshot + CSRF
  A->>A: Kiểm schema, ID/quan hệ, lịch và lịch sử hoàn thành
  A->>D: Kiểm bản đã nhập, lập phương án và lưu hash token
  A-->>W: Counts + tên/trạng thái đích + cảnh báo
  U->>W: Xác nhận
  W->>A: POST restore, snapshot + token + CSRF
  A->>D: Transaction, khóa owner; kiểm lại token/hash/phương án
  A->>D: Tạo ID/quan hệ mới và giữ completedAt gốc
  A->>D: Ghi receipt, consume token; commit
  A-->>W: 201, kết quả nhập
  W->>A: Tải lại dữ liệu/cache và lịch sử phục hồi
```

Nếu tệp hoặc phương án tên/trạng thái đích thay đổi giữa hai bước thì trả 409, không ghi, yêu cầu xem trước lại. Chỉnh dữ liệu cũ không ảnh hưởng phương án nhập thêm thì không buộc hủy preview. Token tài khoản khác, giả hoặc hết hạn cũng không dùng được.

## Validation và nguyên tử

- Tệp tối đa **5 MiB**, tối đa 100 kỳ, 200 môn, 2.000 deadline, 2.000 sự kiện; tối đa 20 slot/môn, 50 bước/deadline. HTTP parser cho thêm 1 KiB để chứa wrapper/token.
- Kiểm version định dạng, trường dữ liệu/enum/số, ngày thật, thứ/giờ, khoảng bắt đầu/kết thúc, màu, liên kết HTTP/HTTPS không chứa credential, nội dung không rỗng.
- ID phải duy nhất trong từng nhóm; môn phải tham chiếu kỳ trong tệp; deadline/sự kiện phải tham chiếu đúng cả môn và kỳ. Không mượn ID có sẵn trong DB làm quan hệ của tệp.
- Mã môn sau chuẩn hóa không trùng trong cùng kỳ; slot cùng môn không trùng giờ. Không tự thêm quy tắc cấm trùng giữa hai môn hoặc deadline ngoài ngày học kỳ.
- Checklist và progress phải khớp tỷ lệ làm tròn. CompletedAt tồn tại khi và chỉ khi progress=100; giữ instant gốc, không dùng lúc nhập thay lịch sử.
- Một lỗi bất kỳ khi ghi sẽ rollback toàn bộ kỳ/môn/slot/deadline/checklist/sự kiện, receipt và consume token. Sau lỗi DB có thể thử lại nếu token còn hạn.
- Các POST được serialize theo owner trong transaction; unique `(student_id,snapshot_hash)` là lớp bảo vệ cuối chống nhập trùng. Hai xác nhận đồng thời không tạo hai bản sao.

Hash nội dung tính trên graph đã chuẩn hóa, sắp ID/slot và bỏ metadata không phục hồi; checklist giữ thứ tự. Khác ID nguồn hoặc nội dung thật có thể được coi là bản sao lưu khác. Không dùng cơ chế so gần giống để tự gộp dữ liệu.

JSON export cũng thu thập graph dưới transaction khóa owner, cùng cơ chế khóa của thao tác ghi, để tránh trộn dữ liệu từ những thời điểm khác nhau trong lúc người dùng đang sửa. Truy vấn chi tiết được chạy tuần tự trên connection transaction. CSV/ICS giữ hành vi trước.

### Lỗi

| HTTP/code | Ý nghĩa |
| --- | --- |
| 400 / VALIDATION_ERROR | Sai shape/schema/format version, fieldErrors theo đường dẫn dữ liệu |
| 400 / SNAPSHOT_INVALID | Sai quan hệ, ID trùng, lịch hoặc lịch sử/checklist bất nhất; có fieldErrors |
| 401 / 403 | Thiếu phiên hoặc Origin/CSRF không hợp lệ |
| 409 / SNAPSHOT_ALREADY_IMPORTED | Nội dung này đã nhập vào tài khoản |
| 409 / SNAPSHOT_PREVIEW_INVALID | Token sai/chủ sở hữu sai/hết hạn hoặc đã consume |
| 409 / SNAPSHOT_PREVIEW_STALE | Tệp hoặc phương án nhập đã thay đổi; xem trước lại |
| 413 | Tệp/body quá lớn |
| 500 | Lỗi ghi nội bộ; không commit dở, không trả SQL/token trong lỗi |

Không tự retry mutation. Nếu mất kết nối sau khi server đã commit, xem **Lịch sử phục hồi JSON** hoặc thử xem trước lại: receipt/dấu nhập trùng giúp xác định đã hoàn thành mà không nhân đôi dữ liệu.

## Migration và nguồn code

Migration [0003_lazy_thanos.sql](../apps/api/drizzle/0003_lazy_thanos.sql) thêm:

- `snapshot_previews`: hash token, owner, hash graph/phương án, expiresAt có index; cleanup token hết hạn khi tạo preview mới.
- `snapshot_imports`: receipt, owner, hash graph duy nhất theo tài khoản, ngày xuất/nhập và counts JSONB.

Cả hai bảng cascade theo students; không thay credentials/session/Google/version trigger. Chạy migrate trước API mới và backup trước nâng cấp. `GET /imports` vẫn chỉ phản ánh hai nguồn demo/browser, lịch sử snapshot có endpoint riêng. Chưa có API xóa receipt hoặc đổi ownership.

Nguồn chính: [contracts](../packages/contracts/src/snapshot.ts), [service](../apps/api/src/snapshot-import.ts), [routes](../apps/api/src/app.ts), [UI](../apps/web/src/features/profile/SnapshotRestore.tsx). User-facing timestamps hiển thị UTC+7, DB giữ UTC. UI xóa preview cũ khi đổi tệp/lỗi đọc tệp; response bất đồng bộ của tệp/phiên cũ không được dùng để xác nhận.

## Tự thử

1. Mở http://localhost:8080, vào Hồ sơ & cài đặt, **Tải JSON**. Nên dùng tài khoản thử nếu muốn quan sát nhập thêm mà không tạo bản sao trong dữ liệu đang dùng.
2. Chọn tệp ở **Phục hồi từ JSON UniPlan**, bấm Xem trước. Chưa xác nhận thì số dữ liệu học tập không đổi.
3. Nếu tài khoản đã có dữ liệu, kiểm tên mới như `(nhập 2)` và cảnh báo giữ kỳ hiện tại; có thể Hủy phục hồi.
4. Xác nhận nhập: xem receipt/lịch sử, chọn học kỳ vừa thêm ở thanh trên để kiểm môn/slot/deadline/checklist/sự kiện. Các bản ghi cũ vẫn còn nguyên.
5. Chọn cùng tệp lần nữa: phải báo đã nhập và không thêm dữ liệu. Đăng xuất/đăng nhập lại vẫn có dữ liệu mới.
6. Có thể dùng tệp đó ở một tài khoản khác; profile/email/Google của tài khoản đích giữ nguyên, các ID mới khác nguồn. Tệp frontend cũ tiếp tục dùng khu vực nhập cũ, không dùng nhầm hai định dạng.

## Kiểm chứng

Test tự động bao phủ vòng export → preview → restore ở tài khoản khác, đích có dữ liệu và tên trùng, giữ UTC/completedAt/checklist, owner/CSRF, giả/hết hạn/stale token, cùng snapshot nhập đồng thời, rollback lỗi ghi giữa chừng và migration từ schema trước có Google/session/revision. Component/E2E kiểm chọn tệp mới loại bỏ preview cũ, hủy/xác nhận, sửa dữ liệu trong lúc chờ cần xem trước lại, tải JSON thực tế rồi phục hồi và dấu nhập trùng.

Kiểm chứng local đạt: build/typecheck toàn workspace và E2E; 30 frontend, 32 API source + 32 API dist, HTTP smoke và 18 E2E desktop (1440×900 và 1280×720). Sau khi sửa lỗi chọn lại cùng tệp sau phục hồi, đã chạy lại typecheck web, toàn bộ frontend và 18 E2E, đều đạt. Runtime audit: 0 lỗ hổng. Docker HTTP và HTTPS/Secure cookie kiểm export/preview/restore/chống trùng qua Caddy; restart giữ phiên/dữ liệu, dump/restore khớp 17 bảng/view. Trả Docker về HTTP localhost:8080 cho chủ dự án thử. CI/PR theo tài liệu 10/GitHub; không dùng CI của mốc trước làm bằng chứng. Không có kiểm thử mobile, benchmark tải lớn, phục hồi credentials hoặc triển khai online trong mốc này.
