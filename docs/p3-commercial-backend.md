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
  "name": "Đại lý mới",
  "phone": "0901234567",
  "address": "123 Nguyễn Trãi",
  "email": "daily@example.com",
  "districtId": "<id từ GET /districts>",
  "tierId": "<id từ GET /dealer-tiers>",
  "receivedDate": "2026-10-13T00:00:00+07:00"
}
```

Mã đại lý do server sinh dạng `DL0001`, không nhận `code` trong POST/PATCH; mã cũ giữ nguyên khi nâng cấp. Ngày tiếp nhận mặc định thời điểm tạo, nếu gửi thì dùng ISO 8601 có timezone; response trả UTC. Email có thể bỏ qua khi tạo. `status` mặc định `ACTIVE`, hỗ trợ `INACTIVE`, `SUSPENDED`. PATCH phải có ít nhất một field, field ngoài contract bị từ chối. Sequence bảo đảm mã không trùng khi tiếp nhận đồng thời, có thể có khoảng trống sau giao dịch thất bại; hết dải bốn chữ số trả 409 `DEALER_CODE_EXHAUSTED`.

GET danh sách nhận `page` (mặc định 1), `limit` (20, tối đa 100), `search` (name/code/phone/email), `districtId`, `tierId`, `status`, `sortBy` (name/code/receivedDate/createdAt/currentDebt), `sortOrder` (asc/desc). Mặc định sắp createdAt giảm dần, dùng id để ổn định thứ tự khi bằng nhau. Search dùng contains không phân biệt hoa/thường, không bỏ dấu tiếng Việt.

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

Tất cả hồ sơ trong quận đều được tính, kể cả INACTIVE/SUSPENDED. Ngưng hoạt động không tự giải phóng suất. Chuyển quận chỉ được thực hiện khi quận đích còn suất. API QĐ7 chặn giảm sức chứa xuống dưới số đại lý hiện có; nếu cấu hình bị giảm ngoài API, vẫn giữ hồ sơ và cho sửa liên hệ nhưng chặn tiếp nhận/chuyển thêm. Loại/quận ngưng hoạt động không được chọn khi tạo hoặc đổi liên kết, nhưng hồ sơ lịch sử vẫn xem/sửa thông tin liên hệ được.

API đọc cấu hình trong cùng transaction, không dùng cache 60 giây của service quy định. API và trigger PostgreSQL dùng `FOR NO KEY UPDATE` trên quận đích để tuần tự hóa tiếp nhận/chuyển quận. Trigger khóa đọc loại đại lý và rule, kiểm tra lại giới hạn ngay trong giao dịch, kể cả ghi ngoài API. Kiểm thử cạnh tranh dùng hai Prisma connection độc lập vào suất cuối cùng.

## Verify và phần tiếp theo

```sh
npm run lint
npm run build
npm test
```

Test P3 kiểm tra QĐ1, mã tự sinh không trùng/không cho sửa, chuyển quận, thay đổi giới hạn, danh mục ngưng hoạt động, phân quyền và scope Dealer, ràng buộc cạnh tranh, cùng khả năng truy cập route P5. Test P5 được chạy chung trong schema PostgreSQL tạm đã seed. CI dùng service PostgreSQL 18.

## Danh mục, bảng giá và khuyến mãi

Xem [OpenAPI thương mại](openapi-commercial.json) để tích hợp P1/P2. Dùng cùng base path và JWT như API đại lý.

| Route | Dữ liệu ghi | Bộ lọc danh sách |
|---|---|---|
| /categories | code, name | search |
| /products | code, name, categoryId, isActive (tùy chọn) | search, categoryId |
| /units | code, name, isActive (tùy chọn) | search |
| /skus | code, productId, unit (tên đơn vị) | search, productId, unit |
| /promotions | code, name, skuId, minimumQuantity, discountPercent, effectiveFrom, effectiveTo, isActive | search, skuId |
| /pricing | skuId, importPrice khi tạo; importPrice khi cập nhật | skuId, activeOnly |

Danh mục và khuyến mãi hỗ trợ GET, POST trên collection và GET, PATCH, DELETE theo ID. Các thao tác ghi dành cho Admin/Sales. Đại lý chỉ thấy khuyến mãi đang hiệu lực và giá xuất hiện hành. QĐ2 mặc định tối đa 5 mặt hàng và 3 đơn vị tính; trigger kiểm tra theo cấu hình hiện hành, kể cả khi tạo ngoài API. Migration lấy tên đơn vị từ các SKU đã có và giữ nguyên chuỗi đơn vị trên các dòng đơn hàng lịch sử.

Giá ghi theo đồng nguyên dương. Mỗi POST/PATCH giá đóng phiên bản cũ và tạo phiên bản mới theo QĐ3 hiện hành, làm tròn đến đồng. PATCH yêu cầu ID của bản giá mới nhất, trả 409 nếu phiên bản đã đổi. Nhân viên có thể truyền activeOnly=false để xem lịch sử. Ngày giờ gửi theo ISO 8601 có múi giờ. Khuyến mãi cấu hình theo SKU, số lượng tối thiểu và phần trăm giảm trong khoảng thời gian hiệu lực. P4 có thể gọi getEffectivePrice trong pricing.service.ts với transaction của đơn hàng để đọc phiên bản giá hiệu lực. Áp dụng khuyến mãi vào tổng tiền đơn hàng thuộc luồng tích hợp P4.

Tham khảo [PostgreSQL row locks](https://www.postgresql.org/docs/18/explicit-locking.html), [trigger functions](https://www.postgresql.org/docs/18/plpgsql-trigger.html) và [Prisma baseline](https://www.prisma.io/docs/orm/prisma-migrate/workflows/baselining).

## Đồng bộ P3 và P5 ngày 03/12/2026

- Dùng duy nhất bộ `lastUpdatedById`, `lastUpdatedBy`, `lastUpdatedAt`, `lastUpdateAction` và các thuộc tính lần cập nhật gần nhất của P5. Không thêm bộ `updatedById` riêng. Server tự ghi metadata, client không được tự truyền trong form đại lý.
- Migration `202611290001_current_change_state` của P5 giữ lần thay đổi gần nhất từ dữ liệu cũ rồi bỏ `AuditLog`/`BusinessRuleHistory`. Migration tiếp theo `202612030001_p3_catalog_alignment` thêm sequence mã đại lý, `Product.isActive`, `UnitOfMeasure.isActive` và ràng buộc không đổi mặt hàng/đơn vị của SKU đã có tồn hoặc chứng từ. Không sửa migration đã có trên nhánh P5. Backup trước khi nâng cấp DB có lịch sử: phương án này chủ ý chỉ giữ lần thay đổi gần nhất, không giữ toàn bộ nhật ký.
- Dùng `npm run db:migrate`, không dùng `db:push`. Bản migration P3 nháp `202611260001_p3_report_alignment` trong worktree cũ chưa phát hành; không chép bản đó vào nhánh đồng bộ này.
- `/products` trả danh mục Product, còn `/skus` và `/skus/{id}` bổ sung `product.category`, `unitOfMeasure`, `price`, `availableStock`. `price=null` nghĩa là chưa có giá. Đại lý không được thấy giá nhập. Dữ liệu tồn khả dụng tổng hợp từ kho đang hoạt động; duyệt đơn kiểm tra lại kho đã chọn.
- Route lookup vận hành cũ của P4 chuyển sang `/fulfillment/products` để không trùng `/products`. Phiếu nhập gửi `lines[].skuId` và `unitCost`; đơn hàng gửi `items[].skuId`. Cả hai cần `warehouseId`; không dùng Product.id thay Sku.id.
- Danh mục ngừng hoạt động được giữ để đọc chứng từ cũ nhưng không dùng cho phiếu nhập/đơn mới. Đổi tên cùng bản ghi đơn vị vẫn giữ tên đã chụp trên chứng từ cũ.
- QĐ3 của P5 đồng bộ hạn mức với `DealerTier.maxDebt`, có xác nhận khi giảm hạn mức. P3 dùng tỷ lệ hiện hành để tính giá xuất cho bảng giá và đơn mới; không sửa giá của đơn cũ. `getEffectivePrice(skuId, at, tx)` dùng `at` chọn giá nhập, còn tỷ lệ là quy định hiện hành. Muốn xem giá giao dịch cũ phải đọc chi tiết chứng từ; `activeOnly=false` dành cho nhân viên xem các bản giá đã lưu.
- Các màn hình P1/P2 cần dùng contract trên. Việc sửa toàn bộ form Admin, lỗi build Dealer Portal và deploy được thực hiện ở bước tiếp theo, không nằm trong đợt đồng bộ backend này.

## Hoàn thiện P3 theo báo cáo chung ngày 09/12/2026

Đối chiếu `Nhom1QLCĐL.docx`, mục 2.2.1 (BM1), 2.2.7 (QĐ7), 4.2 (QUAN/LOAIDAILY). Giới hạn phạm vi thay đổi:

| Yêu cầu báo cáo | Thực hiện |
| --- | --- |
| BM1 không bắt buộc email | Chấp nhận bỏ qua email khi tạo hoặc chuỗi rỗng khi tạo/sửa, khớp form Admin hiện tại |
| Sửa hồ sơ, bước 5: kiểm tra nợ khi đổi loại | Khóa hồ sơ và loại đích trong giao dịch; nợ vượt `DealerTier.maxDebt` trả 422 `RULE_VIOLATION_QD3`, không lưu thay đổi |
| Giữ hồ sơ cũ và danh mục ngừng sử dụng | Sửa liên hệ với quận/loại giữ nguyên không kích hoạt lại kiểm tra tiếp nhận; tạo mới/đổi liên kết vẫn kiểm tra hoạt động |
| QĐ1/QĐ7 thay đổi số loại đại lý, LOAIDAILY có trạng thái | Bổ sung API quản lý loại dành cho Admin; thêm/kích hoạt kiểm tra giới hạn, xóa chỉ khi chưa có đại lý tham chiếu |
| Danh mục 20 quận, QĐ7 không đổi số quận | Giữ `/districts` chỉ đọc, không thêm API ghi quận |

Không bổ sung bảng hoặc migration trong đợt này. Khuyến mãi, luồng phiếu và deploy không được mở rộng. Schema triển khai của repo vẫn có Product/SKU/Pricing và các module mở rộng đã có; phần này không tuyên bố toàn bộ schema repo trùng từng bảng với lược đồ trong báo cáo.

### API loại đại lý cho P2

- `GET /dealer-tiers`: giữ response `{success,data}` với toàn bộ loại hoạt động để form cũ không phải sửa. Tùy chọn `search`, `includeInactive=true` (nhân viên), `page`, `limit`, `sortBy=name|createdAt`, `sortOrder=asc|desc`. Khi truyền page/limit mới thêm pagination. Dealer không xem loại ngừng hoạt động dù yêu cầu includeInactive.
- `GET /dealer-tiers/{id}`: chi tiết loại; Dealer chỉ thấy loại hoạt động.
- `POST /dealer-tiers` (Admin): `{name,maxDebt,isActive?}`. Hạn mức là số nguyên không âm, mặc định trạng thái hoạt động. Cần tăng `QD1.maxDealerTypes` qua API quy định trước khi thêm vượt giới hạn.
- `PATCH /dealer-tiers/{id}` (Admin): sửa tên hoặc trạng thái. Muốn thay đổi hạn mức đã có phải dùng `/business-rules/QD3` của P5 để giữ bước xác nhận giảm hạn mức; endpoint này trả 409 `USE_QD3_FOR_DEBT_LIMIT` nếu gửi hạn mức khác.
- `DELETE /dealer-tiers/{id}` (Admin): 204 nếu chưa có liên kết; 409 `REFERENCE_IN_USE` nếu đang được đại lý dùng. Khi cần giữ dữ liệu cũ thì dùng trạng thái ngừng hoạt động.
- Thêm/đổi tên/xóa loại đồng bộ `QD3.tierDebtLimits` và metadata trong cùng giao dịch để tương thích API quy định P5 hiện tại. `DealerTier.maxDebt` vẫn là nguồn đọc hạn mức của nghiệp vụ tài chính. Dùng chung khóa guard với cập nhật QĐ1/QĐ3 để tránh hai thao tác API đồng thời tạo cấu hình lệch nhau.

Frontend quản lý loại thuộc P2; P3 bàn giao endpoint và OpenAPI, không tạo thêm màn hình trong đợt này.
