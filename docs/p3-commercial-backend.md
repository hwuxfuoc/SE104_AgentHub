# P3: Commercial Backend

Branch P3 được xây dựng từ `feature/bm5-payment-bm6-reports` của P5, dùng chung Express 4, Prisma 5, JWT và BusinessRule. Backend dùng TypeScript strict và PostgreSQL 18 theo stack nhóm đã chốt. Tất cả module dùng cùng schema Prisma.

## Phạm vi đã triển khai

- Tiếp nhận, sửa và tra cứu đại lý; phân trang, tìm kiếm, lọc và sắp xếp.
- Danh sách quận và loại đại lý đang hoạt động cho form BM1.
- Migration baseline schema P5, migration bổ sung trạng thái danh mục, index và trigger QĐ1.
- Phân quyền: Admin/Sales được ghi; Admin/Sales/Accountant/Warehouse được tra cứu; Dealer chỉ xem hồ sơ của chính mình.
- Tạo/sửa đại lý lưu metadata của lần cập nhật gần nhất trên bản ghi; API không cho ghi `currentDebt`.
- `GET /dealer-tiers` chỉ tra cứu. `DealerTier.maxDebt` được QĐ3 cập nhật nguyên tử qua `PATCH /business-rules/QD3` của P5.
- Giữ nguyên route công nợ của P5, gồm `/dealers/overview` và `/dealers/:id/debt`.
- OpenAPI riêng cho mốc này: [openapi-commercial.json](openapi-commercial.json).

## Chạy local

```sh
npm ci
# Sao chép .env.example thành .env, kiểm tra DATABASE_URL PostgreSQL.
docker compose up -d postgres
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

Seed của P5 là dữ liệu demo: nó reset các giao dịch tài chính và công nợ mẫu. Chỉ chạy trên database local/demo. `npm test` dùng PostgreSQL từ `TEST_DATABASE_URL`, hoặc `DATABASE_URL` nếu không đặt riêng; tạo schema tên ngẫu nhiên, migrate và seed chỉ trong schema đó rồi dọn sau test. Không seed/reset schema `public` hoặc dữ liệu ứng dụng. User test cần quyền tạo schema trong database đã tồn tại.

Database PostgreSQL đã tạo bằng `db:push` với schema P5 ban đầu cần baseline **một lần**, sau khi backup và xác nhận schema khớp migration `0_init`:

```sh
npx prisma migrate resolve --applied 0_init
npm run db:migrate
```

Database mới chỉ cần `npm run db:migrate`. Không dùng `db:push` để thay cho migration: Prisma schema không biểu diễn các trigger QĐ1. Khi thêm migration dựng lại bảng Dealer, phải giữ/tạo lại trigger.

Migration hiện tại được tạo lại cho PostgreSQL; không dùng lịch sử migration của provider khác. Database file SQLite ở phiên bản thử nghiệm cũ không thể nâng cấp bằng `migrate resolve` hoặc đổi URL: giữ bản backup, tạo PostgreSQL mới, và lập bước export/import có đối soát riêng nếu cần giữ dữ liệu. Các lệnh ở trên không chuyển dữ liệu giữa hai hệ quản trị.

Chạy toàn bộ backend bằng Docker: `docker compose up -d --build`. Service `migrate` áp dụng migration trước khi backend khởi động. Nạp demo bằng `docker compose run --rm migrate npm run db:seed` khi cần. PostgreSQL không còn là profile tùy chọn.

Image PostgreSQL 18 mount volume tại `/var/lib/postgresql`; Compose dùng volume `pgdata18`. Nếu đã chạy PostgreSQL 16, volume `pgdata` cũ được giữ nguyên. Muốn chuyển dữ liệu cũ sang PostgreSQL 18 cần dump/restore hoặc `pg_upgrade`; thay image không tự nâng cấp dữ liệu. Tham khảo [PostgreSQL Docker image](https://hub.docker.com/_/postgres).

## API và contract

Base path: `/api/v1`. Tất cả route dưới đây yêu cầu JWT qua `Authorization: Bearer <token>`. Header tự khai `x-user-role`/`x-user-id` không được dùng để xác thực.

| Method | Route | Chức năng |
|---|---|---|
| GET | `/districts` | Quận hoạt động, sắp theo code |
| GET | `/dealer-tiers` | Loại đại lý hoạt động, sắp theo name |
| POST | `/dealers` | Tiếp nhận đại lý BM1 |
| PATCH | `/dealers/{id}` | Sửa hồ sơ; không sửa tiền nợ |
| GET | `/dealers` | Tra cứu BM4 |
| GET | `/dealers/{id}` | Chi tiết hồ sơ |

Body mẫu khi tạo:

```json
{
  "code": "DL-004",
  "name": "Đại lý mới",
  "phone": "0901234567",
  "address": "123 Nguyễn Trãi",
  "email": "daily@example.com",
  "districtId": "<id từ GET /districts>",
  "tierId": "<id từ GET /dealer-tiers>",
  "receivedDate": "2026-10-13T00:00:00+07:00"
}
```

Ngày nhận yêu cầu ISO 8601 có timezone; response trả UTC. `status` mặc định `ACTIVE`, hỗ trợ `INACTIVE`, `SUSPENDED`. Code duy nhất, 1–50 ký tự chữ/số/`_`/`-`. PATCH chấp nhận các field của POST nhưng phải có ít nhất một field. Field ngoài contract bị từ chối.

GET danh sách nhận `page` (mặc định 1), `limit` (20, tối đa 100), `search` (name/code/phone/email), `districtId`, `tierId`, `status`, `sortBy` (name/code/receivedDate/createdAt/currentDebt), `sortOrder` (asc/desc). Mặc định sắp createdAt giảm dần, dùng id để ổn định thứ tự khi bằng nhau. Search dùng phép contains của PostgreSQL, phân biệt hoa/thường và không chuẩn hóa dấu tiếng Việt.

Response thành công: `{ success: true, data: ... }`; danh sách thêm `pagination: { total, page, limit, totalPages }`. Hồ sơ kèm `district`, `tier`, `currentDebt` nguyên đồng do P5 quản lý. Không tạo tài khoản đăng nhập cho đại lý trong endpoint BM1.

| HTTP | Code | Ý nghĩa |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Input, ngày hoặc query không hợp lệ |
| 401 | `UNAUTHORIZED` | Thiếu hoặc sai JWT |
| 403 | `FORBIDDEN` | Thiếu quyền hoặc đại lý truy cập hồ sơ khác |
| 404 | `NOT_FOUND` | Không có đại lý/quận/loại |
| 409 | `DEALER_CODE_EXISTS` | Trùng mã đại lý |
| 409 | `WRITE_CONFLICT` | Giao dịch bị tranh chấp; có thể gửi lại |
| 422 | `RULE_VIOLATION_QD1` | Quận đầy hoặc danh mục ngưng hoạt động |
| 500 | `INVALID_QD1_CONFIG` | Cấu hình giới hạn không phải số nguyên dương |

## Cách áp dụng QĐ1

Giới hạn toàn cục là `BusinessRule.QD1.maxDealersPerDistrict`, mặc định 4 nếu chưa có rule. Trường `District.maxDealers` cũ được giữ để tương thích P5; không dùng làm giới hạn thứ hai.

Tất cả hồ sơ trong quận đều được tính, kể cả INACTIVE/SUSPENDED. Ngưng hoạt động không tự giải phóng suất. Chuyển quận chỉ được thực hiện khi quận đích còn suất. Nếu Admin giảm giới hạn xuống dưới số hiện có, giữ hồ sơ cũ và cho sửa liên hệ; chặn tiếp nhận/chuyển thêm vào quận đó. Loại/quận ngưng hoạt động không được chọn khi tạo hoặc đổi liên kết, nhưng hồ sơ lịch sử vẫn xem/sửa thông tin liên hệ được.

API đọc cấu hình trong cùng transaction, không dùng cache 60 giây của service quy định. API và trigger PostgreSQL dùng `FOR NO KEY UPDATE` trên quận đích để tuần tự hóa tiếp nhận/chuyển quận. Trigger khóa đọc loại đại lý và rule, kiểm tra lại giới hạn ngay trong giao dịch, kể cả ghi ngoài API. Kiểm thử cạnh tranh dùng hai Prisma connection độc lập vào suất cuối cùng.

## Verify và phần tiếp theo

```sh
npm run lint
npm run build
npm test
```

Test P3 kiểm tra QĐ1, duplicate code, chuyển quận, thay đổi giới hạn, danh mục ngưng hoạt động, phân quyền và scope Dealer, ràng buộc cạnh tranh, cùng khả năng truy cập route P5. Test P5 được chạy chung trong schema PostgreSQL tạm đã seed. CI dùng service PostgreSQL 18.

## Danh mục, bảng giá và khuyến mãi

Xem [OpenAPI thương mại](openapi-commercial.json) để tích hợp P1/P2. Dùng cùng base path và JWT như API đại lý.

| Route | Dữ liệu ghi | Bộ lọc danh sách |
|---|---|---|
| /categories | code, name | search |
| /products | code, name, categoryId | search, categoryId |
| /units | code, name | search |
| /skus | code, productId, unit (tên đơn vị) | search, productId, unit |
| /promotions | code, name, skuId, minimumQuantity, discountPercent, effectiveFrom, effectiveTo, isActive | search, skuId |
| /pricing | skuId, importPrice khi tạo; importPrice khi cập nhật | skuId, activeOnly |

Danh mục và khuyến mãi hỗ trợ GET, POST trên collection và GET, PATCH, DELETE theo ID. Các thao tác ghi dành cho Admin/Sales. Đại lý chỉ thấy khuyến mãi đang hiệu lực và giá xuất hiện hành. QĐ2 mặc định tối đa 5 mặt hàng và 3 đơn vị tính; trigger kiểm tra theo cấu hình hiện hành, kể cả khi tạo ngoài API. Migration lấy tên đơn vị từ các SKU đã có và giữ nguyên chuỗi đơn vị trên các dòng đơn hàng lịch sử.

Giá ghi theo đồng nguyên dương. Mỗi POST/PATCH giá đóng phiên bản cũ và tạo phiên bản mới theo QĐ3 hiện hành, làm tròn đến đồng. PATCH yêu cầu ID của bản giá mới nhất, trả 409 nếu phiên bản đã đổi. Nhân viên có thể truyền activeOnly=false để xem lịch sử. Ngày giờ gửi theo ISO 8601 có múi giờ. Khuyến mãi cấu hình theo SKU, số lượng tối thiểu và phần trăm giảm trong khoảng thời gian hiệu lực. P4 có thể gọi getEffectivePrice trong pricing.service.ts với transaction của đơn hàng để đọc phiên bản giá hiệu lực. Áp dụng khuyến mãi vào tổng tiền đơn hàng thuộc luồng tích hợp P4.

Tham khảo [PostgreSQL row locks](https://www.postgresql.org/docs/18/explicit-locking.html), [trigger functions](https://www.postgresql.org/docs/18/plpgsql-trigger.html) và [Prisma baseline](https://www.prisma.io/docs/orm/prisma-migrate/workflows/baselining).
