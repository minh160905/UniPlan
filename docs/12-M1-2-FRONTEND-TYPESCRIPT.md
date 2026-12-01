# 12 — M1.2: Frontend TypeScript và test desktop

> Tài liệu lịch sử của mốc này. Backend/DB đã tiếp tục sang M1.3–M3; dùng [13](13-BACKEND-POSTGRESQL.md) cho lệnh chạy/cấu hình hiện tại. Các giới hạn MJS/SQLite ở dưới mô tả lúc hoàn thành mốc cũ.


Trạng thái: **đã chuyển toàn bộ source frontend sang TypeScript strict**. Backend vẫn dùng HTTP/SQLite hiện tại; chuyển module MJS backend là M1.3.

## Các phần đã thay đổi

- App, Pages, Editors, icons chuyển JSX → TSX; client.js → client.ts; main.tsx nhập component TSX.
- `apps/web/tsconfig.json` đặt allowJs=false, không còn checkJs=false. Các file TS/TSX đều được tsc kiểm strict; không thêm any hoặc ts-ignore/ts-nocheck để bỏ lỗi.
- `packages/contracts` có các type DTO thực tế: profile, semester, subject/slot, deadline/detail/checklist, lịch theo category, statistics, notifications và legacy snapshot.
- Lịch dùng discriminated union theo category để phân biệt deadline, sự kiện và buổi học. Môn có ID chuỗi; các tài nguyên khác có ID số; route có thể chứa ID chuỗi.
- Props/callback, form draft, trạng thái null, error và resource response được khai báo kiểu rõ ràng. ui-types.ts chỉ chứa kiểu riêng của giao diện, không đưa state modal vào contracts.
- HTTP client nhận response là unknown rồi đi qua một ranh giới type DTO có ghi chú. TypeScript chưa kiểm dữ liệu JSON lúc chạy; Zod decoding và request contracts sẽ hoàn thiện ở M2. Không coi type assertion là xác thực response.
- Kiểu contracts được giải quyết từ source TypeScript qua exports.types nên web typecheck không cần chờ dist contracts có sẵn. Runtime export vẫn là dist; web hiện chỉ import type từ package này.
- Form draft thể hiện trạng thái browser trước validation. Lưu record chỉ gửi các trường tương ứng loại form như trước; profile/password gửi payload riêng. RHF và Zod chưa được thêm ở bước này.
- Đọc JSON/localStorage xử lý unknown và kiểm cấu trúc danh sách trước khi sử dụng; backend vẫn kiểm nội dung từng bản ghi legacy.

Không đổi CSS, bố cục, màu sắc, font, icon hoặc cách điều hướng. Không thêm giao diện mobile, Tailwind, React Router hay TanStack Query trong bước chuyển kiểu.

## Kiểm tra tự động

Tại gốc UniPlan:

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run test:build
```

`npm test` hiện chạy **4 test frontend + 5 test backend**. Test frontend dùng node:test/tsx sẵn trong bộ công cụ, chưa chuyển sang Vitest. Các ca bảo vệ HTTP credentials, JSON, AbortSignal, response 204, lỗi HTTP/network/cancellation, query false/zero và ngày UTC+7 qua biên tháng/năm.

`test:build` vẫn chạy 5 test backend trên dist và kiểm phục vụ HTML/JS/CSS. Đây không phải 14 ca nghiệp vụ độc lập: bộ 5 test API được chạy trên hai đích source/build.

Kết quả tại mốc này: typecheck, build, 9 test source và 5 test API build đều đạt. CSS nguồn khớp byte với bản sao trước M1.2, tên file CSS build vẫn index-DVed7e7z.css.

## Đã smoke trên trình duyệt

Dùng tài khoản giả riêng, tách context với tab demo của người dùng:

- Đăng ký từ form; tạo học kỳ, môn học có lịch tuần, deadline có số giờ 2.5 và tiến độ 20%.
- Thêm hai bước checklist, chọn một và lưu → 50%; ô tiến độ bị khóa trong form sửa; lưu metadata vẫn 50%.
- Đánh dấu hoàn thành → 100%/mọi bước được chọn; mở lại → 0%/bỏ chọn các bước.
- Tạo sự kiện từ form; mở form sửa vẫn đúng giờ Việt Nam 09:00–10:00; xem lịch tháng/tuần/danh sách.
- Sửa hồ sơ, đổi sáng/tối, đổi mật khẩu, logout và login lại bằng mật khẩu mới kèm remember.
- Có kiểm ảnh giao diện desktop 1440×900. Đây là smoke tương tác thực tế, chưa phải suite Playwright hay kiểm đầy đủ mọi nhánh lỗi.

401 khi khởi động trong context chưa đăng nhập là phản hồi auth dự kiến; không coi nó là lỗi renderer. Không cần sửa auth để giấu phản hồi này.

## Hướng dẫn tự test — khoảng 5 đến 10 phút

Mở bản đã build tại **http://127.0.0.1:3101** nếu process phiên này còn chạy. Ở terminal mới có thể chạy npm start để dùng cổng mặc định 3000 sau khi build. Đăng ký tài khoản thử riêng; vào Hồ sơ & cài đặt → Nạp bộ mẫu nếu muốn có dữ liệu phong phú. Dữ liệu mẫu của từng tài khoản độc lập.

| Bước | Thao tác | Kết quả mong đợi |
| --- | --- | --- |
| 1 | Đi qua Tổng quan, Môn học, Học kỳ, Deadline, Lịch, Thống kê, Hồ sơ | Màn hình đúng bố cục demo, dữ liệu tải được, không trắng trang |
| 2 | Đổi sáng/tối rồi F5 | Giữ theme và phiên đăng nhập |
| 3 | Tạo deadline tên `TEST-M12`, giờ dự kiến 2.5, tiến độ 20 | Lưu được, số giờ/tiến độ hiện đúng; tìm theo tên thấy bản ghi |
| 4 | Mở chi tiết, thêm hai bước rồi Lưu checklist; chọn một bước rồi lưu | Sau lần lưu chọn một bước, tiến độ là 50% |
| 5 | Chỉnh sửa tiêu đề/mô tả và lưu | Ô tiến độ khóa khi có checklist; tiến độ vẫn 50% |
| 6 | Đánh dấu hoàn thành rồi Mở lại | Lần lượt 100% rồi 0%, các bước checklist đồng bộ |
| 7 | Tạo sự kiện có thời gian rõ ràng; mở form sửa | Hiện đúng giờ đã nhập, không dịch 7 giờ; chuyển Tháng/Tuần/Danh sách được |
| 8 | Đổi học kỳ đang xem; lọc deadline theo môn/trạng thái, tìm từ khóa không có | Danh sách đổi đúng; kết quả trống có thông báo, không trắng trang |
| 9 | Sửa ngành học trong hồ sơ rồi F5 | Dữ liệu lưu bền, không gửi nhầm trường mật khẩu |
| 10 | Đăng xuất rồi đăng nhập lại | Quay về form, đăng nhập xong thấy dữ liệu tài khoản mình |

Xóa bản ghi TEST-M12 khi không cần; hộp xác nhận xóa phải xuất hiện. Nếu muốn kiểm đổi mật khẩu, dùng tài khoản thử và ghi nhớ mật khẩu mới; không cần đổi mật khẩu tài khoản chính chỉ để test giao diện.

Khi báo lỗi, ghi màn hình, thao tác, kết quả mong đợi và thực tế; thêm tên bản ghi test nếu cần. Không gửi mật khẩu/cookie/token. Sau khi thu nhận lỗi desktop, bước kế tiếp là M1.3 chuyển backend sang TypeScript.
