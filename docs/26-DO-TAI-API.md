# Đo tải API UniPlan

## Môi trường và kịch bản

Mốc gốc ngày 2026-12-14 dùng mã ứng dụng tại commit `fbea59d`. Phép đo chạy trên máy Windows (Intel Core i9-12900H) với Docker Desktop, qua Caddy tại `127.0.0.1:18080`, một API Express và PostgreSQL 17. Container API được giới hạn 1 CPU và 512 MiB RAM. PostgreSQL và Caddy chạy cùng máy. k6 2.4.0 chạy trên máy đó. Bộ đo dùng cơ sở dữ liệu Docker riêng và 50 tài khoản nạp dữ liệu mẫu.

| Kịch bản | Thao tác mỗi vòng |
| --- | --- |
| Đọc | Lấy Deadline, Lịch 15 ngày và Thống kê của học kỳ hiện tại |
| Ghi | Tạo một deadline rồi cập nhật trạng thái hoàn thành |
| Ghi cùng tài khoản | Cùng luồng ghi, 10 người dùng ảo chia sẻ một tài khoản và thao tác trên những deadline riêng |

Mỗi lượt đo duy trì số người dùng ảo cố định trong 20 giây. Mỗi người dùng chờ một giây giữa các vòng. Kịch bản đọc và ghi dùng các tài khoản khác nhau cho từng người dùng ảo trong cùng lượt. Đăng ký, nạp dữ liệu, lấy cookie và CSRF thực hiện trước khi đo. Driver kiểm tra mã HTTP và theo dõi kết quả từng thao tác.

`p95` là thời gian mà 95% request hoàn thành trong mức đó hoặc nhanh hơn. Request/giây phản ánh tốc độ trong kịch bản có thời gian chờ một giây. Tốc độ này cũng phụ thuộc cách người dùng ảo tạo tải. [Tài liệu k6](https://grafana.com/docs/k6/latest/)

## Kết quả mốc gốc

| Kịch bản | Người dùng ảo | Tổng request | Request/giây | p95 (ms) | p99 (ms) | Lỗi HTTP |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Đọc | 10 | 600 | 29,0 | 18,7 | 40,3 | 0% |
| Đọc | 25 | 1.500 | 71,6 | 43,1 | 54,8 | 0% |
| Đọc | 50 | 2.946 | 140,1 | 74,7 | 132,9 | 0% |
| Ghi | 10 | 400 | 19,2 | 32,1 | 37,1 | 0% |
| Ghi | 25 | 1.000 | 47,8 | 37,0 | 93,6 | 0% |
| Ghi | 50 | 2.000 | 95,3 | 66,7 | 93,4 | 0% |
| Ghi cùng tài khoản | 10 | 400 | 19,2 | 37,0 | 45,1 | 0% |

Cả 8.846 request đều đạt kiểm tra mã HTTP mong đợi. Trong lượt đọc ở 50 người dùng ảo, Lịch có p95 101,0 ms, Thống kê 67,6 ms và Deadline 44,0 ms. Lịch là điểm bắt đầu phù hợp để đo thời gian thực thi từng truy vấn ở bước tiếp theo. Ở lượt ghi chung một tài khoản, p95 tổng tăng từ 32,1 lên 37,0 ms so với lượt ghi 10 tài khoản riêng. Lượt đo ngắn này cho biết mức chênh quan sát được và chưa đủ mẫu để xác định nguyên nhân.

Các vòng đọc phát ba request, còn vòng ghi phát hai. Dữ liệu ghi tăng dần trong các lượt chạy. Thời lượng mỗi lượt là 20 giây, mức cao nhất là 50 người dùng ảo và tất cả phép đo dùng mạng nội bộ. Số liệu vì vậy chỉ mô tả khả năng xử lý trong môi trường thử và chưa xác định ngưỡng tải tối đa hoặc hiệu năng của bản Render Free trên Internet.

## Tối ưu truy vấn học kỳ của API Lịch

Đo riêng Lịch bằng `WORKLOAD=calendar`, 25 người dùng ảo trong 12 giây. Trước khi sửa, 300 request gọi truy vấn chi tiết học kỳ 600 lần. Truy vấn đó còn đếm môn học, deadline và deadline đã hoàn thành, tổng cộng mất 634,9 ms thực thi trong PostgreSQL. Sau khi sửa, 300 request chỉ gọi 300 truy vấn lấy ID có kiểm tra chủ sở hữu, tổng cộng 6,0 ms. Các số này là tổng thời gian thực thi của nhóm câu SQL, còn p95 của request tính cả những phần xử lý khác. [Tài liệu PostgreSQL về pg_stat_statements](https://www.postgresql.org/docs/17/pgstatstatements.html)

Lịch dùng lại ID học kỳ đã xác thực khi lấy deadline. API lọc Deadline trực tiếp cũng dùng truy vấn kiểm tra ID. Quyền theo học kỳ, phạm vi ngày và dữ liệu trả về được giữ qua kiểm thử hồi quy. Đã đối chiếu 15 response của năm tài khoản trên cùng bộ dữ liệu trước và sau khi sửa.

Đo lại kịch bản đọc hỗn hợp với 50 người dùng ảo, hai lượt trước và hai lượt sau, mỗi lượt 20 giây. Hai bản dùng cùng dữ liệu, proxy, cấu hình PostgreSQL và giới hạn Docker của API.

| Lượt | Request/giây | p95 toàn bộ (ms) | p95 Lịch (ms) | Lỗi HTTP |
| --- | ---: | ---: | ---: | ---: |
| Trước 1 | 136,9 | 102,0 | 128,3 | 0% |
| Trước 2 | 135,5 | 83,2 | 143,4 | 0% |
| Sau 1 | 134,7 | 120,0 | 146,5 | 0% |
| Sau 2 | 137,0 | 97,2 | 103,8 | 0% |

Lượt đo riêng Lịch ghi p95 165,9 ms trước và 156,3 ms sau. Ở kịch bản đọc hỗn hợp, p95 dao động giữa các lượt và chưa cho thấy cải thiện ổn định. Bằng chứng của thay đổi này là số truy vấn và thời gian SQL cho bước kiểm tra học kỳ giảm. Tốc độ toàn hệ thống cần thêm phép đo dài hơn để kết luận.

## Chạy lại trên Windows

Cài k6 và mở Docker Desktop. Từ thư mục gốc UniPlan, dùng một project Compose riêng và cổng 18080. Đo trên một stack mới để có bộ dữ liệu gốc tương đương. Các lệnh sau dùng PowerShell.

```powershell
node --input-type=module -e "import {randomBytes} from 'node:crypto'; import {mkdirSync,writeFileSync} from 'node:fs'; const d='data/load-benchmark'; mkdirSync(d,{recursive:true}); writeFileSync(d+'/compose.env',['POSTGRES_ADMIN_PASSWORD='+randomBytes(24).toString('hex'),'POSTGRES_APP_PASSWORD='+randomBytes(24).toString('hex'),'HTTP_PORT=18080',''].join(String.fromCharCode(10)),{flag:'wx',mode:0o600});"
docker compose --project-name uniplan-loadbench --env-file data/load-benchmark/compose.env up -d --build --wait
docker update --cpus=1 --memory=512m --memory-swap=512m uniplan-loadbench-api-1
node tests/load/seed.mjs
k6 run --no-usage-report --vus 5 --duration 5s -e WORKLOAD=read tests/load/benchmark.js

foreach ($mode in 'read','write','shared') {
  $levels = if ($mode -eq 'shared') { @(10) } else { @(10,25,50) }
  foreach ($users in $levels) {
    k6 run --no-usage-report --vus $users --duration 20s -e "WORKLOAD=$mode" --summary-export "data/load-benchmark/$mode-$users.json" tests/load/benchmark.js
  }
}

docker compose --project-name uniplan-loadbench --env-file data/load-benchmark/compose.env stop
```

Nếu stack benchmark đã tồn tại, dùng lại `compose.env` tương ứng. Lệnh tạo tệp dùng cờ `wx` để tránh ghi đè mật khẩu của volume cũ. Git bỏ qua thư mục `data/load-benchmark/`, gồm cookie thử và báo cáo JSON từ k6.

## Cân bằng tải và chuyển dự phòng trong Docker

```mermaid
flowchart LR
    U[Trình duyệt] --> C[Caddy cổng 18081]
    C --> A[API Express api]
    C --> B[API Express api-replica]
    A --> D[(PostgreSQL)]
    B --> D
```

Caddy luân phiên hai API bằng chính sách round robin và kiểm tra `/api/ready` mỗi hai giây. Hai API dùng cùng PostgreSQL, bao gồm bảng phiên đăng nhập. Header `X-UniPlan-Upstream` cho biết replica đã trả lời trong cấu hình demo này. [Tài liệu reverse proxy Caddy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)

Chạy `npm.cmd ci` rồi `npm.cmd run docker:verify-balancing` với Docker Desktop đang mở. Script tạo project Compose `uniplan-balancing` riêng, tạo cơ sở dữ liệu thử, kiểm tra phân phối, dừng replica đã phát phiên đăng nhập, tạo deadline qua replica còn lại rồi khởi động lại replica đã dừng. Xem giao diện tại `http://127.0.0.1:18081`. Kết quả lần chạy nằm ở `data/load-balancing/verification.json`.

| Trạng thái | API chính | API thứ hai | Kiểm tra nghiệp vụ |
| --- | ---: | ---: | --- |
| Cả hai hoạt động | 6/12 request | 6/12 request | Cùng một phiên được cả hai API chấp nhận |
| Dừng API chính | 0/12 request | 12/12 request | Phiên còn hiệu lực, tạo được deadline |
| API chính hoạt động lại | 6/12 request | 6/12 request | Cả hai API đọc được deadline tạo trong lúc chuyển dự phòng |

Lần thử đầu ghi nhận 502 khi thời gian chờ kết nối tới replica vừa dừng chiếm hết cửa sổ chọn lại upstream. Giới hạn mỗi lần thiết lập kết nối ở 500 ms để Caddy còn thời gian chuyển sang replica đang hoạt động trong cửa sổ 3 giây.

Khi không dùng demo local, dừng đúng project Compose bằng lệnh sau.

```powershell
docker compose --project-name uniplan-balancing --env-file data/load-balancing/compose.env -f compose.yaml -f compose.load-balancing.yaml stop
```

Phép thử dừng API có chủ đích và kiểm tra request sau khi Docker xác nhận đã dừng. PostgreSQL và Caddy vẫn là các thành phần dùng chung trong mô hình này. Giới hạn số lần đăng nhập vẫn được đếm riêng theo tiến trình API. Chuyển dự phòng, ngưỡng chịu tải và số lần thử đăng nhập là các khía cạnh cần kiểm chứng riêng khi triển khai nhiều replica online.
