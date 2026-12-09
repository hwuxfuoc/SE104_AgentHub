# SE104_AgentHub

## Demo cho cả nhóm bằng Docker (Windows)

1. Cài [Docker Desktop](https://www.docker.com/products/docker-desktop/), hoàn tất thiết lập WSL 2/virtualization theo hướng dẫn của Docker. Mở Docker Desktop, dùng **Linux containers**, chờ engine chạy.
2. Pull nhánh `feature/local-demo`.
3. Nhấp đúp **`start-demo-docker.bat`**. Lần đầu cần internet để tải image và thư viện; chờ đến khi trang Admin mở ra.

Không cần cài Node.js, npm hoặc PostgreSQL trên máy. Docker dựng PostgreSQL 18, migrate, seed lần đầu và chạy backend + hai giao diện.

| Giao diện | URL | Tài khoản |
|---|---|---|
| Admin | http://localhost:8080/admin/ | `admin@agenthub.vn` |
| Đại lý | http://localhost:8080/dealer/ | `dealer1@agenthub.vn` |

Mật khẩu mẫu: `password123`. Chỉ mở trên máy local. Mỗi máy có dữ liệu demo riêng, không đồng bộ giữa thành viên.

- **Dừng:** bấm `stop-demo-docker.bat`; dữ liệu vẫn được giữ.
- **Cập nhật code:** pull nhánh rồi bấm lại `start-demo-docker.bat`; image được build lại bằng cache, migration chạy trước ứng dụng. Seed chỉ chạy khi database chưa có user, không ghi đè dữ liệu đang dùng.
- **Cổng 8080 bị chiếm:** sửa `DEMO_PORT` trong `.local-preview/docker.env`, rồi khởi động lại.
- **Cấu hình:** mật khẩu DB/JWT ngẫu nhiên được tạo tự động trong `.local-preview/docker.env`, không đưa lên Git. Giữ file này cùng volume; xóa file trong khi giữ volume sẽ làm mật khẩu DB không khớp.
- **Log:** `docker compose --env-file .local-preview/docker.env -f compose.demo.yml logs --tail 100`.
- `start-demo.bat` là cách chạy **native cũ**, yêu cầu Node/PostgreSQL riêng; thành viên dùng Docker cần chọn **`start-demo-docker.bat`**.

Workflow `Local demo Docker` kiểm tra build image, migrate/seed, bảo toàn dữ liệu khi khởi động lại, các đường dẫn web và đăng nhập Admin/Đại lý.


Xem [quy ước branch và pull request](CONTRIBUTING.md) trước khi đóng góp.

- [Yêu cầu nghiệp vụ](docs/requirements.md)
- [Kế hoạch và phân công P1–P5](docs/project-plan.md)
- [P2: Admin Web — giao diện vận hành nội bộ](docs/p2-admin-web.md)
- [P3: API đại lý, migration và hướng dẫn chạy local](docs/p3-commercial-backend.md)
- [P4: Đơn hàng, kho và giao nhận](docs/p4-order-fulfillment.md)
- [P5: Finance và tích hợp](docs/p5-finance-integration.md)

Backend dùng TypeScript, Express, Prisma và PostgreSQL 18. Xem hướng dẫn P3 trước khi migrate database đã có dữ liệu.

Admin web (`apps/admin-web`) dùng React 18, TypeScript và Tailwind CSS v4. Chạy `npm run dev` trong thư mục đó; chế độ mặc định kết nối backend thật. Đặt `VITE_API_MODE=mock` khi muốn dùng dữ liệu giả.

Dealer Portal (`apps/dealer-portal`) mặc định kết nối backend thật. Để kết nối với backend, khởi động backend/database theo [hướng dẫn P3](docs/p3-commercial-backend.md), sao chép `.env.example` thành `.env` nếu cần đổi cấu hình, sau đó chạy `npm run dev:real` trong thư mục `apps/dealer-portal`. Frontend gọi `http://localhost:4000/api/v1`; `VITE_API_BASE_URL` có thể là origin backend hoặc đầy đủ API root. Chi tiết tích hợp xem [hướng dẫn P1](docs/p1-dealer-portal.md).

## Bản thử nghiệm local (API thật, PostgreSQL 18)

Chạy tại thư mục gốc với Node.js 22 và PostgreSQL 18 đang hoạt động:

```powershell
npm ci
npm run db:generate
npm run build:all
$env:DATABASE_URL='postgresql://USER:PASSWORD@127.0.0.1:5432/DATABASE'
npm run preview:local -- --init
npm run preview:local
```

Bước `--init` chỉ chạy một lần: tạo schema sandbox riêng, migrate và nạp dữ liệu mẫu; không thay đổi schema dữ liệu hiện có. Cấu hình được lưu trong `.local-preview/config.json` (Git bỏ qua). Các lần sau chỉ cần `npm run preview:local`; Ctrl+C để dừng. PostgreSQL phải tiếp tục chạy.

- Admin: http://127.0.0.1:4000/admin/ — `admin@agenthub.vn`
- Đại lý: http://127.0.0.1:4000/dealer/ — `dealer1@agenthub.vn`
- Mật khẩu dữ liệu mẫu: `password123`. Chỉ dùng bản mẫu trên máy local.

Hai giao diện được build vào `dist/public`, gọi API cùng origin `/api/v1`, hỗ trợ refresh trang con. Server sandbox chỉ lắng nghe `127.0.0.1`. Sau khi sửa code, dừng server và chạy lại `npm run build:all` trước khi khởi động.

Dockerfile cũng đóng gói cả API và hai giao diện. Khi triển khai ngoài sandbox, cấp `DATABASE_URL`, `JWT_SECRET` riêng (ít nhất 32 ký tự), `CORS_ORIGIN` và `PORT`. Chạy migration bằng builder/CI có dev dependencies trước khi chạy image; không seed tài khoản mẫu trên môi trường thật. `dist` là bản build, không phải gói độc lập: máy chạy cần Node.js, production dependencies và Prisma client tương ứng nền tảng.

### Khởi động demo bằng một lần bấm (Windows)

Nhấp đúp **`start-demo.bat`** tại thư mục gốc. File tự khởi động PostgreSQL 18, build khi cần, áp dụng migration vào schema sandbox, chạy backend cùng hai giao diện và mở trang Admin. Nếu demo đã chạy, file dùng lại tiến trình hiện có. Không seed lại dữ liệu sandbox đã khởi tạo. Log nằm trong `.local-preview/`.

Máy hiện tại đã có PostgreSQL portable trong `SE104_AgentHub/tmp/pg18`. Launcher tìm tại checkout hiện tại hoặc thư mục `SE104_AgentHub` bên cạnh. Máy khác cần cài Node.js 22 và chuẩn bị PostgreSQL 18; có thể đặt `AGENTHUB_PG_BIN` (thư mục chứa `pg_ctl.exe`) và `AGENTHUB_PG_DATA` (thư mục cluster chứa `PG_VERSION`). Mặc định dùng PostgreSQL local cổng 55432, user `postgres`, database `postgres`; cluster portable hiện tại dùng xác thực local trust. Không dùng cấu hình demo này để mở ra mạng. File bat không tự tải/cài PostgreSQL hay thay cấu hình xác thực.

Tùy chọn chạy từ PowerShell:

```powershell
.\start-demo.bat -NoBrowser  # Khởi động mà không mở trình duyệt
.\start-demo.bat -Rebuild    # Build lại; cần dừng ứng dụng đang chạy trước
```

Đóng cửa sổ launcher không dừng server/database; chúng chạy nền. Sau khi khởi động lại Windows, bấm `start-demo.bat` để bật lại demo.
