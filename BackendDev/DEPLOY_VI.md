# Tự triển khai backend

Backend là API Fastify và WebSocket cho game, không phải trang web giao diện. Hướng dẫn này dùng một VPS Linux, Docker Compose, PostgreSQL và Caddy. Bạn quản lý VPS, tên miền, dữ liệu và khóa của mình. Caddy tự cấp HTTPS và chuyển tiếp WebSocket; xem [hướng dẫn Caddy](https://caddyserver.com/docs/quick-starts/reverse-proxy).

## 1. Chạy thử trên máy Windows

Cài Node.js 22+ và Docker Desktop, mở Docker Desktop và đợi engine chạy. Trong PowerShell:

```powershell
cd D:\User\WorkDev\PhotonQuantumTestEvn\BackendDev
Copy-Item .env.example .env
npm ci
npm run db:up
npm run db:deploy
npm run dev
```

Mở `http://localhost:3333/health/ready`: `database: up` nghĩa là API đã nối database. Swagger ở `http://localhost:3333/docs`. Mã đặt lại mật khẩu khi phát triển được in trong log server. `localhost` trong Unity Editor chỉ máy đang chạy Unity; điện thoại hoặc máy khác cần địa chỉ máy chủ mà thiết bị đó truy cập được. Khi dùng HTTP trên thiết bị, còn cần cấu hình chính sách cleartext của nền tảng; bản phát hành nên dùng HTTPS.

## 2. Chuẩn bị VPS và tên miền

1. Tạo VPS Linux có địa chỉ IP công cộng, cài Docker Engine và Docker Compose plugin.
2. Tạo bản ghi DNS A cho tên miền bạn sở hữu, ví dụ `api.example.com`, trỏ tới IP VPS. Nếu dùng bản ghi AAAA, IPv6 cũng phải trỏ đúng và truy cập được.
3. Mở TCP 80 và 443 trên firewall/VPS; đảm bảo không có dịch vụ khác chiếm hai cổng này. Không mở cổng PostgreSQL hoặc 3333 ra Internet.
4. Đưa mã nguồn hiện tại lên VPS, bao gồm toàn bộ `BackendDev` và các migration. Các thay đổi chưa commit phải được sao chép hoặc commit trước khi clone trên VPS. Chuyển vào thư mục `BackendDev`.

## 3. Tạo cấu hình riêng

```sh
cp .env.production.example .env.production
openssl rand -hex 32
openssl rand -hex 48
nano .env.production
```

Điền `DOMAIN` bằng tên miền thật, không có `https://`. Dùng kết quả lệnh đầu làm `POSTGRES_PASSWORD` và thay đúng cùng giá trị đó vào phần mật khẩu trong `DATABASE_URL`; dùng kết quả thứ hai làm `JWT_SECRET`. Nếu đổi user hoặc tên database, sửa tương ứng trong cả `DATABASE_URL`. Giá trị hex tránh phải mã hóa ký tự đặc biệt trong URL. Giữ file này bí mật và không commit. Nếu có web client, đặt `CORS_ORIGINS=https://ten-mien-web-cua-ban`, nhiều origin cách nhau bằng dấu phẩy. Giữ `SOCIAL_AUTH_MOCK=false`.

## 4. Khởi chạy

Chạy mọi lệnh sau từ `BackendDev` trên VPS:

```sh
docker compose --env-file .env.production -f docker-compose.production.yaml up -d --build
docker compose --env-file .env.production -f docker-compose.production.yaml ps
docker compose --env-file .env.production -f docker-compose.production.yaml logs --tail=100
curl https://api.example.com/health/ready
```

Thay tên miền trong lệnh curl bằng tên thật. Compose đợi PostgreSQL sẵn sàng và migration chạy thành công trước khi khởi động API. Caddy cần DNS và cổng công cộng hoạt động để cấp chứng chỉ. Kiểm tra log `migrate`, `api` và `caddy` nếu có lỗi. Truy cập `/health` hoặc `/health/ready`; đường dẫn gốc `/` không phải trang chủ.

## 5. Kết nối Unity

Mở `Assets/Main/Scripts/APIClient/Configuration/ApiClientSettings.asset` trong Unity Inspector. Thêm entry `Production` với `https://api.ten-mien-cua-ban`, chọn `Production` rồi build lại game. Client tự chuyển HTTPS sang WSS cho `/ws`. Không đặt secret trong Unity. Đăng ký tài khoản mới trên backend của bạn: tài khoản và dữ liệu trên server cũ không tự chuyển sang database mới.

Đăng nhập Google/Facebook/Apple cần tạo ứng dụng OAuth thuộc tài khoản của bạn, cấu hình callback theo tên miền mới trong `.env.production` và tại nhà cung cấp; xem `.env.example` và `Assets/Main/Scripts/UI/LoginSetup/SETUP_SOCIAL_LOGIN_VI.md`. Các trường OAuth đang để trống thì chức năng tương ứng chưa hoạt động.

## 6. Cập nhật và vận hành

Sau khi cập nhật mã trên VPS, chạy lại lệnh `up -d --build` ở trên, kiểm tra log migration và `/health/ready`. Sao lưu PostgreSQL định kỳ ra nơi khác và thử khôi phục; volume `postgres-data` chứa dữ liệu và `caddy-data` chứa chứng chỉ. Không dùng `docker compose down -v` nếu muốn giữ dữ liệu. Đổi mật khẩu trong file môi trường sau khi database đã khởi tạo không tự đổi mật khẩu PostgreSQL hiện có.

Hiện backend chỉ có mail transport log/memory, **không gửi email thật**; quên mật khẩu chưa dùng được cho người chơi production cho đến khi tích hợp nhà cung cấp email. Presence, hàng đợi và kết nối realtime lưu trong bộ nhớ: chạy một API instance, và trạng thái tạm mất khi restart. Photon Quantum vẫn là dịch vụ riêng, hướng dẫn này không tự host hoặc thay thế Photon.
