# 14 — M4: Router, Query và form

Cập nhật 2026-12-03. M4 chuyển điều hướng, dữ liệu frontend và các form sang stack đã thống nhất. Giữ giao diện desktop, Open Sans, CSS và icon hiện có; Tailwind/Lucide thuộc M5.

## Stack và nơi đặt mã

| Công nghệ | Phiên bản khóa | Nơi sử dụng |
| --- | --- | --- |
| React Router | 8.5.3 | BrowserRouter, Routes/Route, Outlet, URL và lịch sử trình duyệt |
| TanStack Query | 5.108.4 | QueryClient, query có AbortSignal, mutation và invalidation |
| React Hook Form | 7.92.0 | Auth, hồ sơ/mật khẩu, học kỳ/môn/deadline/sự kiện và checklist |
| Hook Form resolvers | 7.0.10 | zodResolver nối schema với form |
| Zod | 4.6.7 | Dùng lại request schemas trong contracts, bổ sung kiểm form và thông báo tiếng Việt |

```text
apps/web/src/
├── main.tsx                     QueryClientProvider + BrowserRouter
├── app/
│   ├── router.tsx                Route, auth boundary, 404 và deadline modal
│   ├── session.tsx               Bootstrap profile, user context và xử lý 401
│   └── Workspace.tsx             Layout, Outlet, học kỳ trên URL, các hành động chung
├── features/
│   ├── auth/AuthScreen.tsx        Form đăng nhập/đăng ký
│   └── profile/ProfilePage.tsx    Cài đặt, import/export
├── lib/
│   ├── query-cache.ts            Query keys, cache/session guards và ma trận invalidation
│   ├── queries.ts                Hook query/mutation cho user hiện tại
│   ├── forms.ts                  Schema form, payload và lỗi server theo trường
│   └── routes.ts                 Link hash cũ và đường quay lại sau login
├── Pages.tsx                    Các trang học tập, lịch, thống kê và chi tiết/checklist
├── Editors.tsx                  Form bản ghi, lịch tuần và hồ sơ/mật khẩu
└── client.ts                    HTTP/CSRF, DTO boundary và helper hiển thị
```

Đã bỏ router hash tự viết, useResource và biến version tải lại toàn cục. App.tsx cũ được tách vào layout/auth/profile. Các trang học tập và editor dùng chung vẫn nhóm trong Pages/Editors; chưa tạo đầy đủ mọi thư mục feature trong cây kiến trúc đích.

## Điều hướng

URL chuẩn: `/dashboard`, `/calendar`, `/deadlines`, `/deadlines/:id`, `/subjects`, `/semesters`, `/statistics`, `/profile`; auth là `/login` và `/register`.

- Link `/#/deadlines/...` cũ được chuyển một lần sang URL chuẩn trước khi BrowserRouter khởi tạo. Link chia sẻ trước M4 vẫn dùng được.
- Chưa có phiên thì chuyển về login, giữ đường đang mở trong navigation state. Login thành công trở lại đường đó; chỉ nhận đường nội bộ hợp lệ, không nhận URL ngoài hoặc đường login/register lặp.
- Layout dùng Outlet. Router không chạy loader tải trùng với Query.
- Mở deadline tạo URL `/deadlines/:id`; navigation state giữ trang nền. Đóng modal hoặc Back trở lại trang/bộ lọc cũ, Forward mở lại; mở link chi tiết trực tiếp vẫn tải được dữ liệu.
- Route không tồn tại hiển thị trang 404 của ứng dụng. Đây là SPA, HTTP tải index.html vẫn có thể là 200; API và file không tồn tại giữ HTTP 404 riêng.
- Express đã có SPA fallback; nếu triển khai web bằng proxy/static server khác phải cấu hình fallback tương ứng. Không dùng Vite dev/preview làm server production.

| Màn hình | Query string được giữ |
| --- | --- |
| Toàn workspace | semesterId |
| Deadline | search, subjectId, type, status, priority, from, to, period, sort |
| Lịch | view=month/week/list, date=YYYY-MM-DD |
| Thống kê | range=semester/recent |

Ô tìm kiếm deadline debounce 250 ms, cập nhật URL bằng replace; các bộ lọc khác dùng lịch sử điều hướng bình thường. Học kỳ mặc định vẫn theo quy tắc current → học kỳ đầu nếu chưa chọn. Không giữ dữ liệu query cũ làm kết quả của bộ lọc mới khi request mới chưa xong.

## Query và cache

```mermaid
flowchart LR
  R[Router: URL và học kỳ/bộ lọc] --> Q[Query key theo user + path + params đã sắp xếp]
  Q --> F[fetch wrapper / cookie / AbortSignal]
  F --> E[Express + PostgreSQL]
  E --> Q
  Q --> P[Trang / loading / error / dữ liệu]
  M[Mutation] --> F
  M --> I[Hủy query liên quan đang chạy và invalidate]
  I --> Q
```

Session profile dùng key `['session','profile']`. Dữ liệu riêng tư dùng `['user', userId, pathname, sortedSearchParams]`, bao gồm detail và các phạm vi học kỳ/bộ lọc. Một QueryClient cho mỗi ứng dụng đang mở, không persist cache riêng tư xuống localStorage.

Mặc định dữ liệu stale sau 30 giây, cache không còn observer được giữ tối đa 5 phút; query đang mở refetch mỗi 120 giây. Không refetch chỉ vì cửa sổ nhận focus. Query lỗi tạm thời được retry một lần; 4xx và mutation không tự retry.

| Ghi thành công | Query cần làm mới |
| --- | --- |
| Deadline/checklist/status/duplicate | Deadline list/detail, semester counts, calendar, statistics, notifications |
| Subject/lịch tuần | Subjects, semesters, deadlines, calendar, statistics, notifications |
| Semester | Toàn bộ dữ liệu học tập liên quan tới học kỳ |
| Event | Events và calendar |
| Demo/browser import | Imports và toàn bộ dữ liệu học tập |
| Notifications/read | Notifications |
| Profile/password | Cập nhật session profile từ response, làm mới notifications |

Query không liên quan và tài khoản khác không bị invalidate. Ghi được tuần tự hóa theo user trong Query mutation scope; PostgreSQL vẫn giữ transaction/lock và constraint như M3. Chờ invalidation sau ghi trước khi báo hoàn tất, không tăng version để tải lại cả ứng dụng.

## Đổi phiên và thao tác muộn

- Logout hủy query đang chạy, xóa cache riêng tư/mutation cache và profile trước khi mở login. 401 riêng tư cũng ẩn nội dung và xóa cache ngay.
- Login/đăng ký xóa cache phiên cũ rồi đưa profile mới vào session cache. Nội dung workspace đọc từ user context, không lấy userId từ form/URL để nhận quyền.
- HTTP client kiểm revision của phiên trước và sau khi đọc JSON. Response thành công hoặc lỗi của phiên cũ không được dùng cho phiên mới.
- Mutation ghi nhận revision lúc người dùng gửi. Một thao tác đang đợi trong hàng ghi sẽ bị từ chối trước khi gọi HTTP nếu user/phiên đã đổi, kể cả đăng nhập lại cùng userId. Đổi mật khẩu là ngoại lệ rotate phiên có chủ đích.
- Hủy request phía client không đảm bảo server rollback một mutation đã nhận. Không tự gửi lại thao tác ghi vì đổi tài khoản hoặc lỗi mạng.
- M4 chưa đồng bộ cache đăng nhập giữa các tab bằng BroadcastChannel và chưa có version để phát hiện form cũ ghi đè giữa hai tab. Người dùng đổi tài khoản bên ngoài tab hiện tại cần reload tab đó; đây là giới hạn riêng, không coi cache key tự giải quyết mọi thay đổi cookie ngoài ứng dụng.

## Form và validation

```mermaid
sequenceDiagram
  actor U as Người dùng
  participant H as React Hook Form
  participant Z as Zod / contracts
  participant M as Query mutation
  participant A as API
  U->>H: Nhập và lưu
  H->>Z: Kiểm dữ liệu
  alt Không hợp lệ
    Z-->>H: Lỗi theo trường
    H-->>U: Giữ nội dung, focus trường lỗi
  else Hợp lệ
    H->>M: Payload đúng tài nguyên
    M->>A: Cookie, JSON, CSRF
    alt Server từ chối
      A-->>H: message và fieldErrors nếu có
      H-->>U: Giữ form, hiển thị lỗi
    else Đã lưu
      A-->>M: DTO
      M->>M: Cập nhật profile hoặc invalidate dữ liệu liên quan
      M-->>H: Hoàn tất
      H-->>U: Đóng editor hoặc reset checklist đã lưu
    end
  end
```

- Request schemas trong contracts vẫn là nguồn dùng chung. Các schema form bổ sung trường bắt buộc khi tạo, ngày lịch có thật, ngày/giờ kết thúc, URL HTTP(S), số hợp lệ và lịch tuần không chồng giờ. API vẫn kiểm toàn bộ request/quyền/nghiệp vụ; frontend validation không thay server.
- UI draft là dữ liệu trường nhập. Payload chỉ lấy các trường của tài nguyên đang sửa, không gửi toàn bộ draft hoặc metadata DB.
- Form mặc định chỉ khởi tạo khi mở editor, không reset theo một response query nền. Lỗi submit giữ dữ liệu và có aria-invalid/lỗi theo trường. Nút lưu bị khóa khi đang gửi; không optimistic update nhiều cache trong mốc này.
- Lịch tuần/checklist dùng useFieldArray và ID ổn định, không dùng vị trí làm React key cho các trường có thể xóa.
- Checklist chỉ nhận dữ liệu nền vào form khi không dirty và không đang lưu. Thay đổi chưa lưu được giữ khi refetch; sau khi lưu/hoàn thành/mở lại thì reset theo response server. Đổi trạng thái khi checklist đang dirty cần xác nhận bỏ bản nháp.
- Ô progress của deadline có checklist vẫn khóa như trước. Mở lại deadline hoàn thành và cách tính tiến độ/ngày hoàn thành vẫn do backend quyết định.

## Chạy và kiểm thử

Lệnh cấu hình PostgreSQL theo [13](13-BACKEND-POSTGRESQL.md) không đổi. Dev chạy `npm.cmd run dev:api` và `npm.cmd run dev`; mở http://127.0.0.1:5173. Bản build dùng `npm.cmd run build`, `npm.cmd start` và http://127.0.0.1:3101 theo .env.local.

Kiểm tự động: `npm.cmd test` hiện có 19 test frontend và 11 nhóm backend. Frontend gồm client/session race, Zod/RHF resolver, ma trận invalidation với QueryClient thật, refetch observer, cancel/clear cache, queued mutation guards và đường chuyển tiếp. Chưa chuyển sang Vitest hoặc thêm Playwright suite ở M4; kiểm browser trực tiếp được ghi riêng trong bàn giao.

### Bằng chứng nghiệm thu ngày 2026-12-03

- npm ci cài sạch đạt; typecheck cả web/API/contracts và build đạt. Auth/layout được tải bằng lazy import; entry JS khoảng 395 kB trước gzip, các chunk Workspace/Editors được tách riêng. Rolldown còn cảnh báo directive `use client` trong Router/Query; ứng dụng này chạy hoàn toàn trên client, không dùng React Server Components.
- 19 test frontend + 11 nhóm backend đạt sau cài sạch. 11 nhóm backend chạy lại trên bản API biên dịch đạt, kèm HTTP smoke HTML/JS/CSS. Audit runtime (`--omit=dev`) không phát hiện lỗ hổng; 4 cảnh báo moderate của dependency dev Drizzle Kit từ M3 vẫn còn.
- Browser bản dev và bản build đã login, chuyển tài khoản demo → tài khoản thử riêng → demo; học kỳ và theme của tài khoản trước không xuất hiện ở tài khoản sau. Đã cập nhật hồ sơ, thử mật khẩu hiện tại sai (giữ bản nháp), đổi đúng mật khẩu rồi lưu theme qua CSRF mới và login lại bằng mật khẩu mới.
- Đã tạo/sửa deadline 122, lưu hai bước checklist 50% → hoàn thành 100% → mở lại 0%; sửa deadline với ô progress khóa vẫn lưu được. Danh sách nền cập nhật cùng kết quả. Bản nháp có hai bước/một dấu chọn vẫn giữ nguyên khi query detail refetch (đã quan sát request detail mới).
- Đã tạo học kỳ, môn học/lịch tuần và sự kiện trên tài khoản thử; kiểm lỗi ngày kết thúc sớm, buổi học trùng giờ, sự kiện kết thúc sớm. Lỗi giữ tên/mã/nội dung và việc sửa hợp lệ được lưu, lịch cập nhật ngay.
- Bản build 3101: link hash cũ chuyển sang URL chuẩn; detail trực tiếp/reload hoạt động; mở detail từ Tổng quan giữ trang nền, Back/Forward hoạt động, Back khi editor mở đóng editor. Route lạ có trang 404; API/file lạ vẫn HTTP 404, `/api/ready` trả 200.
- Đã xem giao diện tối trên desktop và kiểm Open Sans/tràn ngang tại cửa sổ 1693×762; không bật giả lập mobile hoặc giữ viewport cố định. Console không có lỗi JavaScript ứng dụng ở lần kiểm cuối; favicon.ico vẫn 404 như trước M4.
- Giữ bản ghi `Kiểm thử M4 - Router và form` (ID 122) với hai bước checklist trên tài khoản demo để người dùng thử. Tài khoản thử M4 và dữ liệu học tập thử được giữ riêng; không thay mật khẩu tài khoản demo. Nguồn dự phòng trước M4 nằm `data/m4-source-backup`, bị gitignore.

Bản build đang được mở tại http://127.0.0.1:3101/deadlines?search=M4 và đã đăng nhập tài khoản demo. Process dev thử đã dừng. Khi môi trường đóng, khởi động lại theo tài liệu 13; không coi thông tin process là bảo đảm máy chủ luôn chạy.

## Người dùng tự thử trên desktop

1. Mở deadline và đặt học kỳ/bộ lọc; copy URL, F5 hoặc mở tab mới. Bộ lọc và dữ liệu phải khớp URL.
2. Mở một deadline từ Tổng quan; URL có ID và modal vẫn nằm trên Tổng quan. Back/Forward và nút Đóng phải trở về đúng trang nền.
3. Tạo học kỳ với ngày kết thúc trước ngày bắt đầu; phải có lỗi ngay dưới trường, không mất tên đã nhập. Sửa lại và lưu.
4. Tạo môn có hai buổi trùng giờ; sửa giờ rồi thử lưu. Tạo deadline, quan sát danh sách/count/statistics được cập nhật.
5. Thêm hai bước checklist, chọn một bước và lưu → 50%; hoàn thành → 100%; mở lại → 0%. Thử sửa tiến độ trực tiếp khi có checklist, ô phải khóa và lưu vẫn hoạt động.
6. Nhập nháp form/checklist và để query nền cập nhật; bản nháp phải còn. Lưu lỗi server phải giữ nội dung.
7. Đăng xuất, đăng nhập tài khoản khác; không hiển thị dữ liệu/tùy chọn học kỳ của tài khoản trước. Đăng nhập lại tài khoản cũ phải có dữ liệu riêng của tài khoản đó.
8. Thử link hash cũ, link chi tiết trực tiếp và đường không tồn tại. Kiểm font Open Sans, sáng/tối và cửa sổ desktop bình thường.
