# Triển khai demo miễn phí

| Thành phần | Gói | Vai trò |
| --- | --- | --- |
| Vercel | Hobby | Build Vite, phục vụ React và chuyển tiếp `/api/*` đến Render |
| Render | Free Web Service | Chạy API Express bằng Docker và chạy migration trước khi mở cổng |
| Neon | Free | PostgreSQL riêng cho demo, khởi tạo với dữ liệu trống |

Trình duyệt gọi cả giao diện lẫn API qua tên miền Vercel. Cookie phiên có thuộc tính Secure và API kiểm tra Origin của request ghi. Chỉ Render giữ chuỗi kết nối PostgreSQL.

## Bản demo đang chạy

- URL công khai là [uniplan-vercel-demo.vercel.app](https://uniplan-vercel-demo.vercel.app/). API chạy trên Render Free ở Singapore từ nhánh `chore/free-cloud-deployment`. PostgreSQL 17 chạy trên Neon Free cùng khu vực.
- Render lấy mã từ URL repo GitHub công khai. Vercel nhận tệp build tĩnh qua Vercel Drop. Hai dịch vụ hiện cần triển khai lại thủ công khi có phiên bản mới.
- Đã kiểm tra trang đăng nhập desktop, `/api/health`, `/api/ready`, cookie phiên Secure, tạo deadline và đọc lại sau khi đăng xuất rồi đăng nhập. Bản demo hiện hỗ trợ đăng nhập bằng email và mật khẩu. Google Sign-In và gửi email chưa được cấu hình trên bản online.

## Dựng dịch vụ

1. Tạo project Neon Free mới. Trong **Connect**, lấy chuỗi kết nối trực tiếp qua TLS, tắt **Connection pooling** trong hộp thoại để lấy địa chỉ trực tiếp. Giữ cấu hình SSL do Neon cung cấp.
2. Chọn tên dự án Vercel và import repo UniPlan trong tài khoản Hobby cá nhân. Để **Root Directory** ở gốc repo, dùng Node.js 24.x và cấu hình có sẵn trong `vercel.json`. Có thể hoàn tất lần deploy sau khi Render cấp địa chỉ API.
3. Trên Render, tạo Blueprint từ nhánh GitHub chứa `render.yaml`. Kiểm tra dịch vụ hiển thị **Free**, nhập chuỗi kết nối Neon vào `DATABASE_URL` và địa chỉ HTTPS của Vercel vào `APP_ORIGINS`. Sau khi deploy, mở `https://<tên-api>.onrender.com/api/ready` và kiểm tra HTTP 200.
4. Đặt biến Production `VERCEL_API_ORIGIN` thành địa chỉ HTTPS của Render, ví dụ `https://uniplan-api.onrender.com`. Deploy Vercel và đối chiếu `APP_ORIGINS` với tên miền Vercel thực tế. Khi đổi một biến, triển khai lại dịch vụ sử dụng biến đó.
5. Khi cần đăng nhập Google, thêm tên miền Vercel chính thức vào **Authorized JavaScript origins** rồi đặt `GOOGLE_CLIENT_ID` trên Render. Khi cần email xác minh và đặt lại mật khẩu, đặt thêm `APP_PUBLIC_URL`, `MAIL_FROM` và `RESEND_API_KEY`. Xem [cấu hình Google](18-DANG-NHAP-GOOGLE-VA-API.md) và [cấu hình email](24-THUNG-RAC-TAI-KHOAN-VA-BAT-DAU.md).

Render Free có thể đưa API về trạng thái ngủ sau 15 phút không có request. Nếu lần mở đầu chờ lâu, kiểm tra endpoint `/api/ready` của Render rồi tải lại trang demo. [Tài liệu Render Free](https://render.com/docs/free)

Khi deploy thủ công từ một repo công khai, Render cho chọn **Public Git Repository**. Chọn đúng nhánh, runtime Docker, instance Free và health check `/api/ready`, rồi dùng các biến ở bước 3 và `UNIPLAN_SECURE_COOKIE=1`.

Khi chưa kết nối repo với Vercel, chạy `npm run build:vercel` với `VERCEL_API_ORIGIN` trỏ đến API thật. Vercel Drop nhận tệp ZIP gồm nội dung `.vercel/output/static` và một tệp `vercel.json` ở gốc ZIP có trường `routes` lấy từ `.vercel/output/config.json`. Vercel Drop tạo project mới cho mỗi lần tải. Với project demo đã có, cập nhật bằng Vercel CLI hoặc kết nối repo để giữ tên miền hiện tại. [Tài liệu Vercel Drop](https://vercel.com/kb/guide/vercel-drop-vs-cloudflare-direct-upload)

## Kiểm tra sau khi deploy

- Qua tên miền Vercel, kiểm tra `/api/health` và `/api/ready` trả HTTP 200. Truy cập trực tiếp một URL giao diện như `/profile` để thử tải lại trang.
- Đăng ký tài khoản thử, đăng nhập, thêm một deadline rồi tải lại và kiểm tra dữ liệu. Đăng xuất rồi đăng nhập lại để xác nhận dữ liệu đã lưu trên Neon.
- Nếu bật Google hoặc email, thử riêng các luồng tương ứng từ tên miền Vercel chính thức.
