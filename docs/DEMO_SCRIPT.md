# Kịch bản bảo vệ FloodWarning TP.HCM · 4 phút

## Chuẩn bị

- [ ] Khởi động theo [hướng dẫn cài đặt](TECHNICAL_REPORT.md#5-cài-đặt-và-kiểm-chứng). Chạy `npm run seed` trong backend trên database demo riêng ngay trước buổi trình bày.
- [ ] Kiểm tra /api/health có dbConnected bằng true. Kiểm tra mạng và GPS. Chuẩn bị một ảnh PNG hoặc JPEG dưới 8 MiB.
- [ ] Dùng ba phiên riêng, ví dụ Edge thường, Edge InPrivate và Chrome. Hai tab cùng hồ sơ có thể ghi đè JWT.
- [ ] Kiểm tra 5 điểm hoạt động, 2 bài chờ, 2 điểm lịch sử. Mật khẩu dưới đây áp dụng lúc tạo mới.

| Vai trò | Email | Mật khẩu demo |
|---|---|---|
| User | nguyen.an@floodwarning.vn | User@123456 |
| Moderator | moderator@floodwarning.vn | Mod@123456 |
| Admin | admin@floodwarning.vn | Admin@123456 |

## Trình bày

**0:00–0:45 · User — Cảnh báo.** Mở Nguyễn Hữu Cảnh 48 cm và Quốc Hương 55 cm để chỉ ra hai điểm nguy hiểm. So sánh Ung Văn Khiêm 31 cm, Xô Viết Nghệ Tĩnh 26 cm và hẻm 118 Bạch Đằng 14 cm. Mở Lịch sử xem Lê Quang Định và Phan Đăng Lưu. Nêu rõ ảnh và số liệu là minh họa.

**0:45–1:35 · Lộ trình.** Nhập điểm đi `10.783, 106.707` và điểm đến `10.795, 106.723`. Bấm **Tính tuyến và tránh điểm ngập**. Lần thử thực tế cho tuyến gốc blocked và tuyến vòng caution. So sánh đường đi, thời gian và cảnh báo còn lại. Thử thêm `10.785, 106.704` đến `10.804, 106.715` ở khu vực Xô Viết Nghệ Tĩnh. OSRM có thể trả kết quả khác. Khi chỉ có một tuyến hoặc ứng dụng báo dự phòng, nói rõ giới hạn đó.

**1:35–2:10 · Admin.** Trên desktop dùng thanh bên, trên mobile mở Cá nhân. Chọn **Xem như User** để ẩn chức năng duyệt, sau đó **Xem như Moderator** để vào hàng đợi. Trở lại **Admin (Đầy đủ)**. Giải thích JWT vẫn giữ quyền quản trị.

**2:10–3:00 · Moderator.** Mở Duyệt. Bài Huỳnh Tấn Phát 42 cm, 91 điểm, được tạo trước 15 phút. Mở ảnh và duyệt. Bài Điện Biên Phủ 18 cm, 58 điểm, được tạo trước 4 phút. Kiểm tra cờ lệch GPS rồi từ chối kèm lý do. Các mốc tính tại lúc seed.

**3:00–4:00 · User và Moderator.** Tải lại Cảnh báo, chọn Huỳnh Tấn Phát và báo đã hết ngập ngay. Moderator làm mới hàng đợi, xem cờ nghi vấn và từ chối nếu chưa đủ bằng chứng. Nếu còn thời gian, User gửi báo mới kèm ảnh, Moderator duyệt rồi User tải lại bản đồ.

## Sáu câu hỏi thường gặp

1. **AI có nhận diện ảnh không?** Hệ thống chấm điểm theo quy tắc về vị trí, thời gian, độ sâu, báo gần nhau và sự hiện diện của ảnh. Người kiểm duyệt đối chiếu nội dung.
2. **FIFO có bắt buộc duyệt đúng thứ tự không?** Hàng đợi sắp xếp cũ trước. API xử lý theo ID nên chưa khóa thao tác ngoài thứ tự.
3. **Vì sao TTL khác nhau?** 45, 75 và 120 phút là tham số mô phỏng cho đường lớn, đường thường và hẻm. Moderator có thể điều chỉnh.
4. **Có đảm bảo tuyến khô ráo không?** Không. Hệ thống xếp hạng trên dữ liệu đã duyệt và tuyến OSRM tìm được. Có thể còn cảnh báo hoặc thiếu báo cáo hiện trường.
5. **Một người có thể gỡ cảnh báo không?** User thường cần hai người khác nhau báo hợp lệ. Moderator hoặc Admin có thể xác nhận trực tiếp.
6. **Vì sao cần ba dịch vụ bản đồ?** OSM Tile hiển thị nền, Nominatim đổi địa chỉ thành tọa độ, OSRM tính đường đi.
