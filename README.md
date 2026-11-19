# SE104_AgentHub

Xem [quy ước branch và pull request](CONTRIBUTING.md) trước khi đóng góp.

- [Yêu cầu nghiệp vụ](docs/requirements.md)
- [Kế hoạch và phân công P1–P5](docs/project-plan.md)
- [P2: Admin Web — giao diện vận hành nội bộ](docs/p2-admin-web.md)
- [P3: API đại lý, migration và hướng dẫn chạy local](docs/p3-commercial-backend.md)
- [P4: Đơn hàng, kho và giao nhận](docs/p4-order-fulfillment.md)
- [P5: Finance và tích hợp](docs/p5-finance-integration.md)

Backend dùng TypeScript, Express, Prisma và PostgreSQL 18. Xem hướng dẫn P3 trước khi migrate database đã có dữ liệu.

Admin web (`apps/admin-web`) dùng React 18, TypeScript và Tailwind CSS v4. Chạy `npm run dev` trong thư mục đó để bật chế độ mock — không cần backend.

Dealer Portal (`apps/dealer-portal`) mặc định cũng chạy mock. Để kết nối với backend, khởi động backend/database theo [hướng dẫn P3](docs/p3-commercial-backend.md), sao chép `.env.example` thành `.env` nếu cần đổi cấu hình, sau đó chạy `npm run dev:real` trong thư mục `apps/dealer-portal`. Frontend gọi `http://localhost:4000/api/v1`; `VITE_API_BASE_URL` có thể là origin backend hoặc đầy đủ API root. Chi tiết tích hợp xem [hướng dẫn P1](docs/p1-dealer-portal.md).
