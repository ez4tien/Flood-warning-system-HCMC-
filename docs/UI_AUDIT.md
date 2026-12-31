# FloodWarning TP.HCM · Đánh giá giao diện

Người đi đường cần nhận ra tên đường, độ sâu và rủi ro trong vài giây. Kiểm duyệt viên cần đối chiếu vị trí, ảnh và thời gian. Đợt tinh chỉnh này giữ cấu trúc điều hướng, màu xanh nhận diện, API và các quy tắc nghiệp vụ hiện có.

[Ảnh trước](demo-photos/index.html) · [Ảnh sau](ui-demo/index.html) · [Bộ ảnh PDF](FloodWarning-UI.pdf)

## Đánh giá sau chỉnh sửa

Điểm đánh giá thủ công theo năm nhóm của Impeccable, mỗi nhóm tối đa 4 điểm. Tổng 15/20. Điểm này phản ánh phạm vi đã kiểm tra, không phải chứng nhận WCAG.

| Nhóm | Điểm | Bằng chứng và giới hạn |
|---|---:|---|
| Khả năng tiếp cận | 3 | Mức độ đi cùng nhãn chữ và số đo. Vòng focus tương phản với nền. Chưa kiểm tra bằng trình đọc màn hình. |
| Hiệu suất | 3 | Phông chữ được phục vụ cùng ứng dụng. Bản đồ và tìm đường vẫn phụ thuộc mạng. Chưa đo trên mạng di động yếu. |
| Nhất quán thị giác | 3 | Dùng lại màu, khoảng cách, kiểu chữ và trạng thái chọn. Một số thành phần cũ vẫn có màu khai báo riêng. |
| Thích ứng kích thước | 3 | Edge ở chiều rộng 360, 390, 412 và 1440 px. Các vùng chính được đo trong 25 ảnh không tràn ngang. Chưa thử điện thoại vật lý. |
| Tính toàn vẹn | 3 | Đăng nhập ba vai trò, chuyển góc nhìn, báo ngập, duyệt, báo rút và lịch sử đều chạy được. Kiểm thử ảnh dùng dữ liệu mô phỏng. |

## Các phát hiện đã xử lý

| Mức | Vị trí | Vấn đề và thay đổi |
|---|---|---|
| P1 | OpenStreetMapView.tsx · MapViewport | Khi đổi từ màn hình lớn xuống nhỏ, khung định tuyến cắt mất hai đầu tuyến. Tính lại khung theo kích thước vùng hiển thị. Xem ảnh 11–13. |
| P2 | App.tsx · bảng cảnh báo | Bộ lọc xuống hai dòng, che khuất bản đồ trên điện thoại. Đưa nút lọc khu vực theo dõi lên đầu bảng, dành phần riêng cho bản đồ. Ảnh 02–05. |
| P2 | AlertCard.tsx | Tiêu đề chung nổi bật hơn địa chỉ. Đưa tên đường lên đầu, tách độ sâu, mức nguy hiểm và thời gian. Ảnh 06–09. |
| P2 | interface.css · Leaflet | Impeccable báo ghi nguồn sát cạnh và độ tương phản 4,48:1 trên một lớp. Tăng khoảng đệm, làm đậm liên kết và chuyển chú thích sang phía trên. |
| P3 | interface.css · .depth | Impeccable phát hiện hai sai lệch khoảng 2 px giữa số và đơn vị. Căn giữa cả hai theo cùng chiều rộng. Đo lại ở 1440 × 900 không còn phát hiện căn lề trên trang bản đồ. |

## Kiểm tra và tái hiện

- Frontend chạy `npm run typecheck` và `npm run build`. Backend chạy `npm test` và `npm run test:e2e`.
- Sau khi build, chạy `node visual-demo.mjs` trong backend để tạo lại gallery và PDF. Cần Edge, MongoDB tạm và kết nối Internet. Lệnh này ghi lại bộ ảnh trong ui-demo.
- Impeccable kiểm tra hover và focus được 18/20 điều khiển trước giới hạn thời gian. Chưa xác nhận hai điều khiển còn lại bằng phép đo này.
- Ở lần chụp, OSRM trả tuyến 3,03 km gặp ngập nguy hiểm và đường vòng 4,77 km còn cảnh báo. Hành trình thực tế phụ thuộc dữ liệu từng thời điểm.
