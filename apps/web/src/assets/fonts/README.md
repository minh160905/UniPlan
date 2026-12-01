# Font giao diện UniPlan

Toàn bộ giao diện dùng **Open Sans**, được phục vụ cùng ứng dụng. Khai báo trong `open-sans.css`, import ở đầu `src/styles.css`; biến `--font-sans` ở `:root` là nguồn font chung. Các control kế thừa font, không đặt font riêng cho từng màn hình.

Ba file WOFF2 variable chứa Latin, Latin mở rộng và tiếng Việt, kiểu normal, độ đậm 400–800. Giữ phân cấp kích thước/độ đậm hiện có khi sửa UI. `sans-serif` là fallback khi font chưa tải hoặc ký tự nằm ngoài bộ font; không phải font thiết kế thứ hai.

Nguồn tải ngày 2026-12-01:

- [Google Fonts stylesheet](https://fonts.googleapis.com/css2?family=Open+Sans:wght@400..800&display=swap), Open Sans v44, các subset vietnamese/latin-ext/latin.
- [Metadata chính thức](https://github.com/google/fonts/blob/main/ofl/opensans/METADATA.pb).
- [Giấy phép OFL](https://github.com/google/fonts/blob/main/ofl/opensans/OFL.txt), giữ bản sao trong `OFL.txt` cạnh font.

Vite đưa font vào `dist/assets` với hash; Express phục vụ như các asset khác. Không cần kết nối Google Fonts khi dùng trang. Khi chuyển Tailwind ở M5, ánh xạ font sans về cùng Open Sans; không thêm font khác ngoài quyết định thiết kế mới.
