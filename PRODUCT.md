# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Người dùng chính:** Người tham gia giao thông tại TP. Hồ Chí Minh (đặc biệt là người đi xe máy và ô tô cá nhân) kiểm tra nhanh tình trạng ngập trước khi xuất phát hoặc ngay khi đang di chuyển dưới mưa lớn, triều cường.
- **Người dùng vận hành:** Điều phối viên / Kiểm duyệt viên (`moderator`) trực xác minh các báo cáo điểm ngập mới và các yêu cầu xác nhận hết ngập theo hàng đợi thời gian thực.
- **Bối cảnh đánh giá:** Hội đồng chấm đồ án chuyên ngành kiểm tra tính thực tế của bài toán đô thị TP.HCM, độ hoàn thiện kỹ thuật đầu-cuối và độ tin cậy của quy trình kiểm soát dữ liệu cộng đồng.

## Product Purpose

FloodWarning TP.HCM giúp người dân phát hiện sớm các đoạn đường đang ngập theo thời gian thực, đóng góp thông tin hiện trường có kiểm chứng và tìm lộ trình né ngập an toàn nhằm tránh chết máy, kẹt xe và rủi ro tai nạn khi mưa ngập.

Thành công của sản phẩm là người đi đường nắm bắt ngay mức độ nguy hiểm thực tế chỉ sau vài giây mở điện thoại, trong khi bản đồ luôn phản ánh đúng hiện trạng nhờ cơ chế lọc tin giả và tự gỡ cảnh báo khi nước rút.

## Positioning

Khác với bản đồ chỉ đường thông thường (chỉ đo kẹt xe mà không biết mực nước gây chết máy) hay các nhóm mạng xã hội (thông tin trôi nhanh, không kiểm chứng, không rõ đã rút nước hay chưa), FloodWarning TP.HCM vận hành chuỗi kiểm chứng hai lớp (chấm điểm tin cậy tự động `aiCheck` kết hợp Kiểm duyệt viên duyệt theo thứ tự First Come First Serve), gắn thời hạn tự gỡ động theo phân cấp hạ tầng thoát nước (`major`, `standard`, `alley`) và đưa trực tiếp các điểm ngập đang hiệu lực vào thuật toán né ngập khi tìm đường.

## Operating Context

- Người đi đường thường tra cứu hoặc gửi báo cáo trên trình duyệt di động trong điều kiện vội vàng, ngoài trời mưa hoặc ánh sáng gắt, cần thao tác gọn một tay và đọc thông tin rõ ràng ngay lập tức.
- Điều phối viên thường thao tác trên màn hình máy tính để đối chiếu ảnh hiện trường, tọa độ GPS, thời gian thiết bị, cờ cảnh báo từ AI và tinh chỉnh thời hạn hiệu lực (TTL) trước khi xuất bản lên bản đồ chung.
- Khi trình diễn trước hội đồng đồ án, toàn bộ luồng từ người dân báo ngập → AI chấm điểm → Kiểm duyệt viên duyệt → Bản đồ & Lộ trình tự động né ngập → Báo hết ngập / tự hết hạn phải chạy trên dữ liệu thật, mạch lạc và đáng tin cậy.

## Capabilities and Constraints

- **Năng lực cốt lõi đã xác lập:**
  - Bản đồ ngập lụt trực tiếp tại TP.HCM với nhiều lớp nền bản đồ, định vị GPS thực, bộ lọc mức độ nghiêm trọng (`watch`, `warning`, `critical`) và trang tra cứu Đang ngập / Lịch sử ngập.
  - Gửi báo cáo ngập có ảnh hiện trường (lưu trữ và nén tối ưu qua Cloudinary), mốc đầu – mốc cuối gắn hình học mặt đường, thời gian máy người dùng, tọa độ GPS, cấp hạ tầng đường, thanh trượt mực nước 5–80cm quy chiếu theo xe máy/cơ thể và ghi chú.
  - Cơ chế báo "Đã hết ngập" chống phá hoại (anti-griefing): giữ lại ở hàng đợi kiểm duyệt nếu báo rút quá sớm bất thường; chỉ tự động gỡ khi đủ 2 người dùng hợp lệ khác nhau xác nhận hoặc 1 Kiểm duyệt viên phê duyệt.
  - Bảng điều khiển kiểm duyệt First Come First Serve (`createdAt` cũ nhất lên đầu) dành riêng cho tài khoản `moderator`.
  - Dịch vụ vòng đời tự động chuyển cảnh báo quá hạn TTL sang lịch sử và tự động thu hồi ảnh sau thời hạn lưu trữ (`IMAGE_RETENTION_HOURS`) để tiết kiệm dung lượng.
  - Tìm lộ trình né ngập tự do tại TP.HCM (kèm gợi ý nhanh các tuyến điểm nóng tại Bình Thạnh) qua proxy định tuyến có phương án dự phòng khi máy chủ bản đồ ngoài phản hồi chậm.
  - Xác thực JWT, quản lý lịch sử đóng góp cá nhân và thiết lập khu vực quận/huyện ưu tiên theo dõi.
- **Ràng buộc cố định:**
  - Phạm vi tọa độ và nghiệp vụ tập trung trong địa bàn TP. Hồ Chí Minh.
  - Sử dụng hệ sinh thái bản đồ mở miễn phí (OpenStreetMap, Nominatim, OSRM), không phụ thuộc khóa API bản đồ thương mại trả phí.
  - Kiến trúc tách biệt `frontend/` và `backend/` kết nối qua REST API `/api`.

## Brand Commitments

- Tên sản phẩm thống nhất tuyệt đối là **FloodWarning** (kèm định danh địa phương **TP. Hồ Chí Minh** / **FloodWarning TP.HCM**).
- Ngôn ngữ giao diện 100% tiếng Việt tự nhiên, rõ nghĩa, dứt khoát như một dịch vụ đô thị vận hành thật; không sử dụng bất kỳ nhãn hay câu rào đón kiểu "phiên demo", "dữ liệu mẫu", "chỉ giữ tạm trong bộ nhớ" trên giao diện người dùng.

## Evidence on Hand

- Mã nguồn ứng dụng đầy đủ tại `frontend/` và `backend/` kèm tập dữ liệu khởi tạo thực tế (`backend/src/scripts/seed.js`) cho 3 tuyến ngập trọng điểm tại Bình Thạnh (`Đường Nguyễn Hữu Cảnh`, `Ung Văn Khiêm`, `Xô Viết Nghệ Tĩnh`) và tài khoản phân quyền `user` / `moderator`.
- Chưa có số liệu vận hành diện rộng, trích dẫn báo chí, lời chứng thực người dùng hay chứng nhận hợp tác từ cơ quan quản lý nhà nước — tuyệt đối không tự suy diễn hoặc thêm các tuyên bố này vào sản phẩm.

## Product Principles

1. **Đọc hiểu tức thì cho người cầm lái:** Mọi con số độ sâu đều phải đi kèm ý nghĩa thực tế đối với việc di chuyển (ngập mắt cá, ngập nửa bánh/ống pô hay nguy cơ chết máy) để người dùng ra quyết định nhanh và an toàn.
2. **Kiểm chứng trước, lan truyền sau:** Bảo vệ bản đồ chung và thuật toán chỉ đường khỏi tin rác hoặc hành vi báo hết ngập giả bằng cơ chế kiểm duyệt hai lớp rõ ràng.
3. **Dữ liệu tự làm sạch theo hạ tầng thực:** Cảnh báo ngập phải phản ánh đúng nhịp rút nước của từng cấp đường đô thị và tự giải phóng tài nguyên lưu trữ khi kết thúc vòng đời.
4. **Trung thực của một sản phẩm hoàn chỉnh:** Mọi thành phần hiển thị trên màn hình đều phải hoạt động thật với dữ liệu hệ thống; thà lược bỏ còn hơn để lại nút bấm chết hoặc nội dung giả lập.
