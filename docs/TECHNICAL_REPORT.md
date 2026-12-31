# FloodWarning TP.HCM — Báo cáo kỹ thuật và kịch bản demo

## 1. Kiến trúc

Người dân gửi thông tin ngập theo đoạn đường. Kiểm duyệt viên quyết định công khai báo cáo. Trang lộ trình so sánh các tuyến ứng viên với cảnh báo đang hoạt động. Dữ liệu demo tập trung tại Bình Thạnh.

```mermaid
flowchart LR
  UI[React 19 + TypeScript + Vite 8] -->|REST và JWT| API[Express 4]
  UI -->|Leaflet| Tiles[OpenStreetMap]
  API -->|Mongoose 8| DB[(MongoDB)]
  API --> Media[Cloudinary hoặc uploads cục bộ]
  API --> Geo[Nominatim]
  API --> Routes[OSRM driving]
```

Leaflet ghép ảnh nền theo mức thu phóng z và ô x, y. Nominatim tra địa chỉ, OSRM tính tuyến. Khi dịch vụ ngoài lỗi, backend có danh sách địa danh dự phòng và tuyến mô phỏng. Kiểm tra trường `fallback` trước khi trình diễn kết quả định tuyến.

[App.tsx](../frontend/src/App.tsx) và trang kiểm duyệt đặt chu kỳ tải lại 45 giây. [api.ts](../frontend/src/services/api.ts) lưu JWT trong localStorage. Hai tab cùng nguồn trong một hồ sơ trình duyệt dùng chung token.

## 2. Dữ liệu MongoDB

Các [model Mongoose](../backend/src/models) dùng ObjectId để liên kết. Thời điểm nghiệp vụ lưu kiểu Date, riêng reportedAtLocal là chuỗi do thiết bị gửi.

| Collection | Trường và ý nghĩa |
|---|---|
| users | email duy nhất, passwordHash (bcrypt), displayName, role (user, moderator hoặc admin), contributorStatus, alertDistricts, createdAt |
| floodalerts | demoKey duy nhất nếu có, userId trỏ đến người gửi, title, address, startLocation, endLocation, lat/lng và path chứa hình học đoạn đường, gpsLocation chứa vị trí thiết bị, roadType, depthCm, severity, note, photoUrl, photoPublicId, aiCheck, reportedAtLocal |
| floodalerts — vòng đời | status (pending, active, rejected, expired, resolved), ttlMinutes, createdAt, approvedAt, expiresAt, resolvedAt, moderatedBy, moderationNote |
| clearancereports | alertId trỏ tới điểm ngập, userId tới người báo rút, note, photoUrl, photoPublicId, aiCheck (score, suspicious, reason), status (pending, approved, rejected), createdAt, moderatedBy |

Hai chỉ mục ghép của floodalerts là (status, createdAt) và (status, expiresAt). Hệ thống giữ bản ghi hết hạn để xem lịch sử.

## 3. API

Các đường dẫn dưới đây có tiền tố `/api`. JWT được gửi qua `Authorization: Bearer <token>`. Quyền Mod yêu cầu JWT và vai trò moderator hoặc admin. JWT hết hạn sau 7 ngày.

| Vai trò | Nghiệp vụ |
|---|---|
| user | Xem dữ liệu công khai, báo ngập, báo rút, quản lý hồ sơ và xem đóng góp |
| moderator | Như user, thêm quyền duyệt hàng đợi và xác nhận rút trực tiếp |
| admin | Như moderator, thêm bộ chọn góc nhìn ở thanh bên desktop hoặc đầu trang Cá nhân trên mobile |

Chế độ User ẩn chức năng duyệt. Chế độ Moderator mở hàng đợi. Chế độ Admin hiện đầy đủ. Chuyển chế độ không thay JWT hoặc quyền máy chủ. Nếu admin báo rút khi xem như User, máy chủ vẫn xử lý theo quyền admin. Dùng tài khoản user để thử chống báo giả. Xem [khai báo router](../backend/src/routes) và [điểm gắn router](../backend/src/app.js).

| HTTP | Đường dẫn | Quyền | Tác dụng |
|---|---|---|---|
| GET | /health | Công khai | Trạng thái DB và nơi lưu ảnh |
| POST | /auth/register | Công khai | Đăng ký |
| POST | /auth/login | Công khai | Đăng nhập và nhận JWT |
| GET | /auth/me | JWT | Hồ sơ hiện tại |
| PATCH | /auth/settings | JWT | Cập nhật thiết lập |
| GET | /alerts | Công khai | Lọc status theo active, history, resolved hoặc expired |
| GET | /alerts/mine | JWT | Báo ngập và báo rút của người gọi |
| POST | /alerts | JWT | Tạo báo ngập chờ duyệt |
| POST | /alerts/:id/clear-report | JWT | Gửi báo rút cho cảnh báo |
| GET | /moderation/queue | Mod | Hàng đợi chung và hai danh sách riêng |
| PATCH | /moderation/alerts/:id | Mod | approve hoặc reject báo ngập |
| PATCH | /moderation/clearances/:id | Mod | approve hoặc reject báo rút |
| GET | /routes/geocode?q=... | Công khai | Tra tọa độ |
| POST | /routes/plan | Công khai | Nhận origin/destination hoặc originQuery/destinationQuery và trả các tuyến |

## 4. Bốn luồng nghiệp vụ

### 4.1. Báo ngập và ảnh

[Controller](../backend/src/controllers/alertController.js) nhận vị trí, mốc đầu cuối, độ sâu 5–100 cm, loại đường và ghi chú. Khi gửi ảnh, dùng multipart/form-data với trường photo, tối đa 8 MiB. API cho phép thiếu ảnh. Multer nhận file, storageService lưu ảnh và trả URL cùng mã quản lý. Kiểm tra storageProvider để phân biệt Cloudinary và local-fallback.

Độ sâu dưới 20 cm thuộc watch, từ 20 đến dưới 40 thuộc warning, từ 40 trở lên thuộc critical. Đây là quy tắc phân loại của ứng dụng.

### 4.2. Tiền kiểm và duyệt

[aiCheckService](../backend/src/services/aiCheckService.js) dùng quy tắc trừ điểm từ 100, giới hạn kết quả trong 0–100. Ví dụ thiếu ảnh trừ 25, ngoài khung tọa độ TP.HCM trừ 45, cùng tài khoản gửi gần nhau trong 150 m và 10 phút trừ 35. Hệ thống kiểm tra thêm thời gian thiết bị, GPS và độ sâu. Điểm này không đo xác suất ngập hay nhận dạng nội dung ảnh.

Báo mới có trạng thái pending. [Controller kiểm duyệt](../backend/src/controllers/moderationController.js) trộn hai loại báo cáo theo createdAt tăng dần. FIFO là thứ tự hiển thị, API vẫn nhận quyết định theo ID. Gửi trường action bằng approve để kích hoạt hoặc reject để từ chối.

### 4.3. Thời hạn

Mặc định major 45 phút, standard 75 phút, alley 120 phút. Khi duyệt có thể đặt ttlMinutes từ 5 đến 1440. expiresAt bằng approvedAt cộng thời hạn. [Worker](../backend/src/services/lifecycleService.js) chạy khi khởi động và mỗi phút, một số API cũng kiểm tra khi đọc. Khi tới hạn, active chuyển thành expired. Ảnh có mã quản lý được dọn riêng theo IMAGE_RETENTION_HOURS (mặc định 24 giờ) sau khi hết hạn hoặc giải quyết. Luồng từ chối xử lý xóa ảnh ngay.

### 4.4. Chọn tuyến và xác nhận nước rút

[Backend](../backend/src/services/routingService.js) lấy tối đa ba tuyến OSRM, tính khoảng cách nhỏ nhất giữa các đoạn của tuyến và hình học cảnh báo. Giao cắt cho khoảng cách 0. [Frontend](../frontend/src/features/routes/route-planner.ts) tự tính lại. Hai phía dùng cùng ngưỡng và trọng số.

| Theo thứ tự critical / warning / watch | Backend | Frontend |
|---|---|---|
| Ngưỡng khoảng cách | 95 / 80 / 60 m | 95 / 80 / 60 m |
| Phút cộng thêm mỗi điểm | 20 / 9 / 4 | 20 / 9 / 4 |
| Trọng số mỗi điểm | 100.000 / 12.000 / 1.200 | 100.000 / 12.000 / 1.200 |

Điểm xếp hạng cộng trọng số, thời gian đi và phút phát sinh. Cả hai phía cộng thêm 200 lần tổng độ sâu critical và 50 lần tổng độ sâu warning theo cm. Tuyến có điểm thấp nhất được ưu tiên. Khi tất cả tuyến đều gặp cảnh báo và tuyến tốt nhất có critical hoặc warning, backend có thể thử thêm hai điểm trung gian lần lượt ở hai phía vuông góc với hướng đi qua tâm đoạn ngập. Chỉ thử khi khoảng cách quy đổi lớn hơn 0,005 độ. Độ lệch tối đa 0,008 độ. Chấp nhận ứng viên đầu tiên có điểm thấp hơn và chiều dài tối đa 2,5 lần tuyến tốt nhất ban đầu. Chỉ thêm tối đa một đường vòng. Tuyến vẫn có thể gặp ngập. Tuyến dự phòng chỉ dùng minh họa.

Báo rút trước 15 phút hoặc trước 30 phút với độ sâu trên 35 cm bị gắn cờ suspicious. Giờ thiết bị bất thường cũng có thể gây nghi vấn. Moderator có thể xác nhận trực tiếp. Với báo thường hợp lệ, hệ thống xét ít nhất hai người khác nhau có báo đủ điều kiện để chuyển sang resolved. Một báo nghi vấn đơn lẻ của người dân không làm mất cảnh báo.

## 5. Cài đặt và kiểm chứng

Dùng Node.js 24, npm, MongoDB cục bộ hoặc Atlas. Cấu hình backend/.env trên máy triển khai bằng các giá trị riêng. Ví dụ dưới đây chỉ dùng placeholder. Khi không cấu hình Cloudinary, bỏ ba biến liên quan để dùng thư mục uploads.

```dotenv
PORT=4000
MONGODB_URI=mongodb://127.0.0.1:27017/flood_demo
JWT_SECRET=<chuoi-ngau-nhien-rieng>
CLOUDINARY_CLOUD_NAME=<ten-cloud>
CLOUDINARY_API_KEY=<khoa>
CLOUDINARY_API_SECRET=<bi-mat>
IMAGE_RETENTION_HOURS=24
```

Chạy hai terminal từ thư mục gốc. Chỉ seed trong database demo, do tài khoản mẫu có mật khẩu công khai.

```powershell
cd backend
npm ci
npm run seed
npm run dev
```

```powershell
cd frontend
npm ci
npm run typecheck
npm run build
npm run dev
```

Frontend http://localhost:5173 chuyển tiếp /api và /uploads đến http://localhost:4000. Kiểm tra /api/health trước khi thử [kịch bản ba tài khoản](DEMO_SCRIPT.md).

Script [seed](../backend/src/seed.js) dùng [chín mẫu](../backend/src/scripts/demoAlerts.js). Mỗi lần chạy đặt lại thời điểm và trạng thái các mẫu, giữ tài khoản cùng vai trò đã tồn tại và các báo cáo cộng đồng. Dữ liệu có sẵn có thể làm tăng tổng số bản ghi. Báo rút cũ vẫn liên kết với điểm mẫu. Tọa độ, đoạn đường, điểm tin cậy và tranh SVG đều phục vụ minh họa. Chúng không phải quan trắc thực tế.

Sau khi build frontend, chạy `npm test` và `npm run test:e2e` trong backend. Bộ E2E cần Edge và mạng để lấy MongoDB lần đầu, tải bản đồ và gọi dịch vụ định tuyến. Nó chạy MongoDB tạm, dùng JWT tạm và ảnh local, không dùng database cấu hình của ứng dụng. Kiểm tra Cloudinary riêng bằng storageProvider và một lần tải ảnh trong môi trường đã cấu hình.
