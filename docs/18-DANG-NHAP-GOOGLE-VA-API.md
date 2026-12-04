# 18 — Đăng nhập Google và cơ chế API

Cập nhật 2026-12-04, giờ Việt Nam. Đã triển khai code, migration và kiểm thử local. Chủ dự án đã tạo Client ID, cấu hình origin trong Google Cloud và **xác nhận đăng nhập thành công bằng Google thật trên localhost**. Client ID đã cấu hình trong env local/Docker; không cần Client Secret cho luồng này. Chưa triển khai hoặc nghiệm thu domain online.

## Kiến trúc

Google Identity Services (GIS) hiển thị nút chính thức trên trang đăng nhập/đăng ký. Người dùng chủ động chọn tài khoản; không bật One Tap hoặc tự đăng nhập. Google trả ID token cho JavaScript callback. Frontend chuyển token qua HTTPS/cùng origin đến Express; backend dùng `google-auth-library` kiểm chữ ký/chứng thư Google, issuer, audience và hạn token, rồi kiểm nonce và email_verified.

Token Google dùng để chứng minh danh tính một lần, không thay cho session UniPlan. Backend vẫn cấp cookie `uniplan_session`, frontend vẫn bootstrap CSRF của session trước các thao tác ghi khác. Không lưu Google ID token/access token/refresh token hoặc mật khẩu Google trong DB/localStorage. Chỉ dùng thông tin đăng nhập; chưa xin quyền Google Calendar/Drive/Gmail.

```mermaid
sequenceDiagram
  participant B as Browser desktop
  participant A as Express API
  participant G as Google Identity Services
  participant D as PostgreSQL
  B->>A: GET /api/auth/google/config
  A->>D: Tạo/reuse challenge, TTL 10 phút
  A-->>B: clientId + nonce, cookie nonce HttpOnly
  B->>G: Nút GIS, client_id + nonce
  G-->>B: credential (ID token đã ký)
  B->>A: POST /api/auth/google, JSON credential
  A->>G: Lấy/cache chứng thư công khai để xác minh
  A->>A: Kiểm issuer/aud/expiry/email_verified/nonce
  A->>D: Transaction: consume nonce, tìm sub hoặc tạo tài khoản
  A-->>B: Profile + cookie phiên UniPlan
  B->>A: GET /api/auth/csrf trước mutation tiếp theo
  A-->>B: CSRF gắn phiên UniPlan mới
```

Các source chính: [google-auth.ts](../apps/api/src/google-auth.ts), [app.ts](../apps/api/src/app.ts), [GoogleSignIn.tsx](../apps/web/src/features/auth/GoogleSignIn.tsx), [AuthScreen.tsx](../apps/web/src/features/auth/AuthScreen.tsx).

## API

Các endpoint cùng origin, tiền tố `/api`; response đều `Cache-Control: no-store`. POST dùng `application/json`. Kiểm Origin/APP_ORIGINS và Sec-Fetch-Site hiện có vẫn áp dụng.

| Method/path | Quyền | Request / response |
| --- | --- | --- |
| GET /auth/google/config | Public | Chưa cấu hình: 200 `{enabled:false}`. Đã cấu hình: 200 `{enabled:true,clientId,nonce}` + cookie challenge |
| POST /auth/google | Public, chưa đăng nhập UniPlan | `{credential,remember?:boolean}` → 200 Profile + cookie session; tự đăng ký nếu Google identity/email chưa tồn tại |
| GET /users/me/auth-methods | Có phiên UniPlan | 200 `{password:boolean,google:boolean}` |
| POST /users/me/google | Có phiên + X-CSRF-Token + challenge Google | `{credential}` → 200 Profile; liên kết Google vào đúng user của session |

`credential` là chuỗi ID token do GIS trả, tối đa 16.000 ký tự. Không nhận `studentId`, `email`, `name` hoặc `sub` từ body để quyết định owner; các trường đó phải đến từ token đã kiểm hoặc session của endpoint liên kết. Response Profile giữ shape cũ, không trả token/challenge DB/provider subject.

```http
POST /api/auth/google
Content-Type: application/json
Origin: http://localhost:8080
Cookie: uniplan_google=<browser-managed-challenge>

{"credential":"<ID-token-from-GIS>","remember":false}
```

Đây là JavaScript callback flow với challenge nonce riêng của UniPlan. `/auth/google` không dùng CSRF token của session chưa tồn tại. Nonce phải đồng thời khớp cookie HttpOnly, claim trong ID token đã ký và challenge còn hạn trong PostgreSQL. Consume challenge trong cùng transaction tạo/liên kết/session; request thành công không dùng lại được. Đây không phải endpoint nhận POST form tự động từ GIS có trường `g_csrf_token`.

Trong HTTPS, cookie challenge tên `__Host-uniplan_google`, `Path=/; HttpOnly; SameSite=Strict; Secure`; HTTP local dùng tên `uniplan_google` và không Secure. TTL 600 giây, DB chỉ giữ SHA-256 của nonce; cookie được xóa khi thành công. GET config dùng lại challenge còn hạn để giảm xung đột giữa tab. Nếu challenge hết hạn hoặc đã được tab khác dùng, UI lấy challenge mới khi thử lại.

`remember` dùng quy tắc phiên hiện có: 12 giờ, cookie phiên trình duyệt nếu false; 30 ngày + Max-Age nếu true. Client xóa CSRF cũ và cache riêng tư khi đăng nhập thành công; quay về URL nội bộ đã định trước. Logout thu hồi phiên UniPlan hiện tại, không đăng xuất tài khoản Google khỏi toàn bộ trình duyệt.

### Các tình huống tài khoản

1. **Google sub đã liên kết:** đăng nhập đúng user đã lưu, kể cả email Google thay đổi. Không đổi tên/email hồ sơ UniPlan mỗi lần đăng nhập.
2. **Google sub mới, email chưa có:** tạo student + google_identity + session trong một transaction. Lấy tên/email đã kiểm; không tạo mật khẩu giả hoặc credential rỗng.
3. **Google sub mới, email đã có trong UniPlan:** trả 409 `GOOGLE_LINK_REQUIRED`. Người dùng đăng nhập bằng mật khẩu trước, vào Hồ sơ & cài đặt rồi chủ động liên kết. Không tự gộp dựa vào email trùng, kể cả email_verified=true.
4. **Đang đăng nhập rồi gọi endpoint login Google:** trả 409; dùng endpoint liên kết hoặc đăng xuất trước khi đổi tài khoản.
5. **Google đã thuộc user khác / user đã có Google khác:** trả 409 `GOOGLE_ALREADY_LINKED`. Mỗi user tối đa một Google identity trong phiên bản này; chưa có unlink/đổi identity qua UI.
6. **Chỉ dùng Google:** Hồ sơ hiển thị phương thức Google và ẩn đổi mật khẩu. Chưa có đặt mật khẩu lần đầu; PUT password trả 409 rõ nghĩa. Tài khoản local sau liên kết vẫn dùng được cả mật khẩu và Google.

Liên kết cần session hiện có, CSRF phiên và xác thực Google có nonce; không chỉ cần biết email. Không tự đổi email UniPlan sang email của identity khi liên kết. Email được lưu trong google_identities là metadata tại lần liên kết, không dùng làm khóa đăng nhập. Khóa ổn định là `sub`.

### Lỗi

| HTTP / code | Ý nghĩa |
| --- | --- |
| 400 / VALIDATION_ERROR | Body không đúng schema, credential thiếu/quá dài |
| 401 / GOOGLE_TOKEN_INVALID | Không kiểm được token/chữ ký, issuer/aud/azp/expiry/nonce sai hoặc email chưa xác minh |
| 403 / GOOGLE_CHALLENGE_INVALID | Cookie/challenge thiếu, hết hạn hoặc đã consume |
| 403 | Origin/cross-site bị từ chối hoặc CSRF session sai khi liên kết |
| 409 / GOOGLE_LINK_REQUIRED | Email đã có; cần đăng nhập rồi liên kết chủ động |
| 409 / GOOGLE_ALREADY_LINKED | Xung đột identity giữa tài khoản |
| 409 | Đang có phiên khi gọi login, hoặc Google-only gọi đổi mật khẩu |
| 429 | Challenge vượt 60 request/phút/IP hoặc xác thực Google lỗi quá 20 lần/15 phút/IP, trong một API process |
| 503 / GOOGLE_DISABLED | Chưa cấu hình Client ID |

Lỗi giữ JSON `{message,code?,fieldErrors?}` theo hợp đồng chung, không trả nguyên lỗi thư viện có thể chứa token. Lỗi tải SDK hiển thị trong UI và có nút thử lại. Backend không có đường HTTP/env để bật verifier giả.

## Database và migration

Migration [0001_nasty_scarecrow.sql](../apps/api/drizzle/0001_nasty_scarecrow.sql):

- `google_identities(subject PK, student_id UNIQUE FK students, email, created_at)`: ánh xạ Google sub sang user UniPlan. Xóa user cascade identity.
- `google_challenges(nonce_hash PK, expires_at)`, index expiry: challenge tạm, được dọn khi tạo challenge mới.
- Chuyển FK `sessions.student_id` từ credentials sang students để user Google-only có session hợp lệ. Không xóa/copy/rewrite credentials hoặc sessions cũ.

```mermaid
erDiagram
  STUDENTS ||--o| CREDENTIALS : password_optional
  STUDENTS ||--o| GOOGLE_IDENTITIES : google_optional
  STUDENTS ||--o{ SESSIONS : authenticates
  GOOGLE_CHALLENGES {
    text nonce_hash PK
    timestamptz expires_at
  }
```

Không sửa migration 0000 đã chạy. Backup trước nâng cấp; migration 0001 đã có test nâng cấp từ đúng schema 0000 và giữ credential/session. `db:migrate` phải chạy trước API mới; rollback image cũ không tự drop bảng/FK mới hoặc xóa dữ liệu Google.

## Tạo Google Client ID — phần chủ dự án thực hiện

Theo [hướng dẫn thiết lập chính thức](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid):

1. Mở [Google Cloud Console](https://console.cloud.google.com/), tạo/chọn project **UniPlan**.
2. Vào **Google Auth Platform → Branding**, nhập tên ứng dụng và email hỗ trợ/liên hệ. Nếu hiện bước khởi tạo nền tảng, hoàn tất trước khi tạo client.
3. Trong **Audience**, chọn đối tượng phù hợp; để thử bằng Gmail cá nhân thường dùng External. Nếu project ở Testing và giao diện yêu cầu test users, thêm email Google sẽ dùng thử.
4. Vào **Clients → Create client → Web application**; đặt tên `UniPlan local`.
5. Trong **Authorized JavaScript origins**, thêm origin dùng thực tế. Với Docker nên dùng `http://localhost` và `http://localhost:8080`. Với dev/API local thêm `http://localhost:5173` / `http://localhost:3101` khi cần. Không thêm `/login` hoặc đường dẫn vào trường origin.
6. Luồng popup/callback JS này không cần Authorized redirect URI cho API. Không tự thêm `/api/auth/google/callback`: dự án không triển khai endpoint callback redirect đó.
7. Sao chép **Client ID** dạng `123…abc.apps.googleusercontent.com`. Không gửi Client Secret hoặc mật khẩu Google; luồng hiện tại không dùng chúng. Chỉ xin thông tin định danh cơ bản; không thêm scope nhạy cảm cho Calendar/Drive/Gmail.

Nên thử trên **http://localhost:8080/login** sau khi đăng ký origin localhost tương ứng. Nếu dùng 127.0.0.1 hay domain khác, origin trong Google Console và APP_ORIGINS cũng phải khớp, không coi localhost/127.0.0.1 là cùng origin.

### Bật trong Docker

Thêm một dòng vào **`.env.docker.local`** đang có; giữ nguyên password và cổng của file:

```dotenv
GOOGLE_CLIENT_ID=YOUR_WEB_CLIENT_ID.apps.googleusercontent.com
```

Sau đó:

```powershell
docker compose --env-file .env.docker.local up -d --wait
```

Compose truyền Client ID cho API; frontend lấy cấu hình runtime qua GET config nên đổi Client ID không cần rebuild Vite. Cần rebuild image khi lần đầu nhận code Google mới bằng `npm.cmd run docker:up`. Không xóa `.env.docker.local`/volume để thay Client ID.

### Bật khi chạy Node/Vite ngoài Docker

Thêm `GOOGLE_CLIENT_ID=...` vào `.env.local`. Nếu mở bằng localhost, thêm origin localhost đúng cổng vào APP_ORIGINS; tham khảo `.env.example`. Sau khi cập nhật code, chạy build/migrate rồi restart API:

```powershell
npm.cmd run build
npm.cmd run db:migrate
npm.cmd start
```

Dev dùng hai terminal `dev:api` và `dev:web` như trước. Client ID là mã công khai; `.env.local` vẫn bị gitignore vì còn chứa credential DB. Production dùng HTTPS thật, origin/domain đã đăng ký và `UNIPLAN_SECURE_COOKIE=1`; HTTPS local dùng CA tự ký chưa thay cho domain production.

## Tự thử với Google thật sau khi có Client ID

1. Mở localhost đúng cổng, trang login hiện nút chính thức Google. Nếu vẫn báo chưa sẵn sàng, kiểm GET `/api/auth/google/config`: enabled phải true.
2. Dùng Google email chưa có trong UniPlan: đăng nhập, tạo kỳ/môn/deadline, logout rồi Google login lại; dữ liệu phải còn và ID UniPlan không đổi.
3. Dùng email đã đăng ký mật khẩu: Google login phải giải thích cần liên kết; đăng nhập mật khẩu → Hồ sơ → liên kết Google → logout → Google login phải vào tài khoản cũ.
4. Hủy popup/chọn tài khoản sai không làm đăng nhập thành công. Thử reload, URL đang chờ, ghi dữ liệu với CSRF mới và remember.
5. Chỉ Google: không hiện nút đổi mật khẩu; local đã liên kết: vẫn đổi mật khẩu/đăng nhập mật khẩu được.

Nếu `origin_mismatch`, kiểm đúng origin và Web client ID. Popup trắng/bị chặn: cho phép popup, kiểm COOP/header, extension chặn Google và chứng chỉ. API/Caddy dùng `same-origin-allow-popups`, referrer policy tương thích tải GIS; script Google có referrer policy cho local. SDK chỉ tải từ Google khi đã cấu hình; không tự host bản sao.

## Bằng chứng kiểm thử và giới hạn

- `npm run verify`: typecheck/build, **26 frontend**, **18 API source**, **18 API dist** và **10 E2E desktop** đạt.
- API test dùng RSA-signed JWT và thay duy nhất biên tải chứng thư Google để chạy verifier thật; kiểm signature sai, audience sai và token hợp lệ. Test khác kiểm claims/nonce/cookie, challenge hết hạn/replay/race, stable sub, trùng email/liên kết/owner, passwordless, session/CSRF và migration giữ phiên cũ.
- Component/E2E mô phỏng GIS để kiểm luồng callback, tạo tài khoản, quay URL, linking và login lại. Verifier/SDK giả chỉ có trong test fixture riêng, không có flag public để bypass xác thực.
- Docker đã build/healthy, migration 0001 áp dụng sau backup đã thử phục hồi. `docker:verify` đạt restart/session/checklist và dump/restore khớp **15 bảng/view**, bao gồm hai bảng Google mới. Runtime audit: 0 lỗ hổng. Đã mở trang login localhost:8080, kiểm bố cục desktop và trạng thái Google chưa cấu hình; viewport trả về cửa sổ bình thường.
- Sau khi nhận Client ID, đã kiểm API config 200/enabled=true và script GIS 200. Lỗi origin ban đầu đã được chủ dự án sửa trong Google Console; **người dùng xác nhận đăng nhập Google thật thành công trên localhost**. Đây là xác nhận đăng nhập live từ người dùng, tách biệt với provider giả lập trong tests. Sau hướng dẫn tạo dữ liệu rồi logout/login Google lại, người dùng xác nhận test ổn trên localhost. Luồng liên kết email trùng đã có test tự động nhưng chưa có xác nhận thử tay bằng tài khoản Google thật. Chưa nghiệm thu domain online.
- Mốc CI M5–M6 trước không tự chứng minh code Google mới đã chạy trên GitHub. Theo dõi trạng thái mới nhất trong tài liệu 10.

Nguồn tra cứu: [GIS button](https://developers.google.com/identity/gsi/web/guides/display-button), [JavaScript API/nonce](https://developers.google.com/identity/gsi/web/reference/js-reference), [xác minh ID token](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token). Không dùng tokeninfo làm verifier production.
