# 15 — M5: Tailwind và Lucide

Cập nhật 2026-12-04, giờ Việt Nam. Đã triển khai và kiểm chứng desktop; giữ Open Sans và bố cục demo làm chuẩn.

## Cách tổ chức CSS

`apps/web/vite.config.ts` dùng `@tailwindcss/vite`. `src/styles.css` nhập theme/utilities của Tailwind 4, font cục bộ, rồi đặt recipe component vào `@layer components`. Không nhập Preflight vì reset mặc định sẽ đổi heading, button, input và khoảng cách của bản demo.

- Utility dùng trực tiếp trong JSX cho nhóm thao tác, màn hình khởi động và nội dung xuống dòng.
- Recipe dùng `@apply` cho thuộc tính lặp lại. Grid lịch, gradient, biểu đồ, animation và tính toán phụ thuộc dữ liệu vẫn dùng CSS khi cách đó rõ hơn.
- Biến `--bg`, `--surface`, `--text`, `--muted`, `--line`, `--primary` tiếp tục xác định sáng/tối; `@theme inline` nối chúng sang utility. Dark variant theo `data-theme`.
- Đã bỏ 243 rule không còn được source sử dụng và chuyển 494 khai báo sang utility trong lượt chuyển đầu. Đây là số liệu chuyển đổi, không phải chỉ tiêu bắt buộc cho tính năng mới.
- Không thay font hoặc đưa CDN font vào ứng dụng. Button/input/select/textarea vẫn kế thừa Open Sans.

`src/icons.tsx` là adapter tên icon hiện có sang static imports từ `lucide-react`. Giữ kích thước 20 và stroke 1.8; icon trang trí có `aria-hidden`. Khi thêm icon, bổ sung import và mapping ở đây; tránh import toàn bộ thư viện hoặc tạo SVG qua HTML string.

## Bằng chứng đối chiếu

`scripts/visual-review.mjs` khởi tạo PostgreSQL tạm riêng, nạp mẫu giả và mở Chromium. Baseline được chụp trước chuyển CSS; so 32 trạng thái: login/register và 7 trang riêng tư, desktop 1440×900 / 1280×720, sáng/tối cho phần riêng tư. Có thêm ảnh modal.

Đối chiếu vị trí/kích thước DOM, font/cỡ/độ đậm, line-height, màu, padding, gap, border-radius và display: **32 trạng thái, 0 sai lệch** ở lượt chuyển M5. Icon được đổi có chủ đích nên không so SVG. Đây là so thuộc tính/layout kết hợp xem ảnh, không phải khẳng định pixel giống tuyệt đối.

Ảnh/JSON nằm trong `data/m5-baseline`, `data/m5-compare`, không đưa dữ liệu thử vào Git. Để so thay đổi mới, chụp baseline trên code trước thay đổi rồi compare sau build:

```powershell
node --import tsx scripts/visual-review.mjs baseline
# Sửa CSS, build lại rồi:
node --import tsx scripts/visual-review.mjs compare
```

Lệnh cần API/web đã build, Chromium đã cài và `TEST_DATABASE_URL` hợp lệ. Không chạy baseline lần nữa nếu muốn giữ bằng chứng trước thay đổi. Baseline là artifact local, không phải snapshot CI đã commit.

M6 bổ sung focus trap cho modal: Tab/Shift+Tab ở trong dialog, Escape đóng và trả focus về nút mở. Component test và E2E desktop kiểm hành vi này; không thay nghiệp vụ lưu form.
