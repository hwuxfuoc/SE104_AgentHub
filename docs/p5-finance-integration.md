# P5: Tài chính và tích hợp hệ thống

Tài liệu này mô tả mã P5 hiện có trong repository: TypeScript, Express, Prisma và PostgreSQL. Các chức năng tài chính dùng chung schema với P3 và P4. Thông tin kiểm thử bên dưới mô tả phạm vi kiểm tra, không phải cam kết toàn bộ hệ thống đã được nghiệm thu.

## Phạm vi triển khai

| Nghiệp vụ | Triển khai hiện tại |
| --- | --- |
| BM5 / QĐ5 | Tạo phiếu thu, kiểm tra số tiền không vượt nợ, khóa dòng đại lý trong transaction, cập nhật nợ và sổ cái; phân bổ hóa đơn chưa thanh toán theo FIFO. |
| BM3 / QĐ3 | Tạo hóa đơn, kiểm tra hạn mức và ghi phần tiền còn nợ vào `DebtLedger`. Khi giao đơn P4, chuyển `SalesOrder.paidAmount` sang hóa đơn; mặc định bằng 0. |
| BM4 | Các API công nợ cung cấp số nợ hiện tại, hạn mức, hạn mức còn lại và sổ phát sinh. |
| BM6.1 | Gom hóa đơn chưa hủy theo đại lý và tháng phát hành; trả JSON hoặc CSV UTF-8 BOM. |
| BM6.2 | Tính nợ đầu từ phát sinh cuối trước kỳ, nợ cuối bằng nợ đầu cộng phát sinh tăng trừ phát sinh giảm; trả JSON hoặc CSV UTF-8 BOM. |
| QĐ7 | Xem/cập nhật `BusinessRule`; thay đổi QĐ3 đồng bộ `DealerTier.maxDebt` và yêu cầu xác nhận khi giảm hạn mức. `GET /dealer-tiers` chỉ tra cứu. |
| Auth và tích hợp | Đăng nhập JWT, xác thực và phân quyền tại các route; cung cấp API/service hạn mức và cầu nối P4 khi giao hàng. |

## Tiền trả ngay trên phiếu xuất

`POST /api/v1/sales-orders` hoặc alias `/sales-vouchers` nhận `paidAmount` tùy chọn, số nguyên VND từ 0 đến tổng đơn. Hệ thống tính giá và tổng từ dữ liệu backend; nếu bỏ qua, tiền trả ngay bằng 0. Chỉ nhân viên có quyền tạo đơn được khai báo số tiền trả ngay; tài khoản `DEALER` chỉ có thể tạo đơn với giá trị 0. Giá trị được lưu trên đơn, chưa tạo phiếu thu BM5 tại thời điểm đặt hàng.

Khi duyệt, P4 kiểm tra QĐ3 dựa trên `currentDebt + các đơn đã duyệt chưa lập hóa đơn (totalAmount - paidAmount) + phần còn lại của đơn đang duyệt`. Khi xác nhận giao, `OrderIntegrationService.processShipmentDeliveryToInvoice` chuyển tổng và số tiền trả ngay cho `InvoiceService`. Trong cùng transaction tài chính:

- `Invoice.totalAmount` bằng tổng đơn, `paidAmount` bằng tiền trả ngay và `remainingAmount = totalAmount - paidAmount`.
- Trạng thái là `UNPAID`, `PARTIALLY_PAID` hoặc `PAID` tương ứng với số tiền đã trả.
- `Dealer.currentDebt` và `DebtLedger.debitAmount` chỉ tăng bằng `remainingAmount`. Đơn trả hết vẫn tạo hóa đơn và dòng sổ với phát sinh nợ bằng 0.
- Tiền trả ngay là thông tin trên chứng từ xuất/hóa đơn, **không tự tạo bản ghi Payment/BM5 hoặc allocation**. Các phiếu thu BM5 sau đó phân bổ vào số dư hóa đơn còn lại.

Ví dụ: hóa đơn 1.000.000đ, trả ngay 400.000đ làm nợ tăng 600.000đ. Giao lại cùng đơn sử dụng hóa đơn đã có, không tạo thêm hóa đơn hoặc phát sinh nợ lần nữa. Migration `202612140001_sales_order_payment` thêm các trường thanh toán, ngày lập và ràng buộc phần đã trả cộng phần còn lại bằng tổng đơn.

Việc xác nhận giao của P4 và tạo hóa đơn diễn ra theo các bước riêng, không phải một transaction xuyên suốt; nếu bước tài chính thất bại, endpoint giao có thể được gọi lại. Giá trị trả ngay được ghi nhận khi giao, do người vận hành chịu trách nhiệm xác nhận thực tế. Hiện chưa có cơ chế tách riêng trạng thái xác nhận đã thu tiền, phương thức thu hoặc hoàn tiền mặt.

## Phiếu thu và công nợ

Trong `PaymentService.createPayment`, transaction khóa `Dealer` bằng `SELECT ... FOR UPDATE`, đọc lại số nợ sau khi khóa và từ chối thu vượt nợ theo QĐ5. Phiếu thu, phân bổ FIFO, số dư đại lý và dòng sổ được ghi trong transaction đó. Khóa này cũng phối hợp với luồng tạo hóa đơn và nhận hàng trả của P4 khi chúng khóa cùng đại lý. Số dư hóa đơn sau phân bổ được trừ từ `remainingAmount`, để không khôi phục phần đã cấn trừ do trả hàng.

Điều chỉnh nợ thủ công và service hoàn nợ cũ là các đường ghi khác; chưa nên coi khóa BM5 là bảo đảm cho mọi kiểu ghi đồng thời. Mã phiếu thu/hóa đơn hiện sinh dựa vào số bản ghi theo ngày và có unique constraint; chưa có cơ chế idempotency chung cho `POST /payments`.

## Kỳ báo cáo và dữ liệu

BM6.1 và BM6.2 dùng giờ Việt Nam cố định UTC+7. Kỳ được tính từ 00:00 ngày đầu tháng (bao gồm) đến 00:00 ngày đầu tháng sau (không bao gồm). Ví dụ tháng 1/2027 có ranh giới UTC từ `2026-12-31T17:00:00Z` đến trước `2027-01-31T17:00:00Z`. BM6.2 lấy nợ đầu trước cùng ranh giới đó.

BM6.1 hiện tổng hợp từ `Invoice.totalAmount`, không tự trừ giá trị hàng trả; BM6.2 tổng hợp từ `DebtLedger`. Các chức năng này cần đối soát với chứng từ và yêu cầu báo cáo của nhóm trước nghiệm thu. `src/database/seed.ts` là dữ liệu demo, có thể xóa giao dịch tài chính và đặt lại số nợ khi chạy lại: chỉ dùng database demo riêng.

## API chính

Các endpoint có tiền tố `/api/v1`, dùng token từ `POST /auth/login`.

| Endpoint | Chức năng |
| --- | --- |
| `POST /payments`, `GET /payments`, `GET /payments/:id` | Lập và tra cứu phiếu thu. Tạo phiếu: Admin hoặc Accountant. |
| `POST /invoices`, `GET /invoices`, `GET /invoices/:id` | Lập và tra cứu hóa đơn. Tạo hóa đơn: Admin, Accountant hoặc Sales. |
| `GET /dealers/overview`, `GET /dealers/:id/debt`, `GET /dealers/:id/debt-ledger` | Tra cứu công nợ và phát sinh. |
| `POST /dealers/:id/debt/adjust` | Điều chỉnh nợ thủ công, chỉ Admin. |
| `POST /finance/check-credit-limit` | Kiểm tra nợ hiện tại cộng số tiền phát sinh dự kiến; không thay thế kiểm tra giao dịch duyệt P4 với các đơn đã cam kết. |
| `GET /reports/sales?month=...&year=...`, `GET /reports/debt?month=...&year=...` | Báo cáo; thêm `format=csv` để tải CSV. |
| `GET /business-rules`, `PATCH /business-rules/:code` | Xem/sửa cấu hình; sửa chỉ Admin. Giảm QĐ3 cần `confirmDebtLimitReduction: true`. |

Các route công nợ/tài chính hiện vẫn cần rà soát phân quyền và trường hợp tài khoản đại lý chưa liên kết hồ sơ trước khi đưa vào môi trường thật. Không coi giao diện ẩn nút là kiểm soát quyền backend.

## Tích hợp P1–P4 và các giới hạn

- P1/P2 dùng API tài chính để xem hóa đơn, công nợ, thu tiền và báo cáo. P2 có trường khai báo tiền trả ngay trên phiếu xuất; P1 tạo đơn với tiền trả ngay bằng 0.
- P3 cung cấp đại lý, loại, giá và danh mục. SKU/Inventory/Pricing là mô hình mở rộng của repository, không mặc nhiên ánh xạ một-một lược đồ 13 bảng trong báo cáo nhóm.
- P4 tự kiểm tra QĐ3 trong transaction duyệt và giữ hàng; xác nhận giao gọi `processShipmentDeliveryToInvoice`. P4 xử lý nhận hàng trả trực tiếp trong transaction riêng, gồm tồn kho, hóa đơn và sổ nợ.
- Khuyến mãi đã có API cấu hình/tra cứu; áp dụng giảm giá cho đơn và kết hợp với QĐ3 còn thuộc phần tích hợp P4, chưa được thực hiện ở P5.
- Schema hiện giữ metadata lần cập nhật gần nhất thay cho `BusinessRuleHistory`/`AuditLog`. Migration cũ chỉ chuyển metadata gần nhất sang thực thể trước khi bỏ bảng; cần backup và đối soát nếu cần giữ toàn bộ lịch sử cũ.
- Số phiếu, snapshot tên mặt hàng trên chứng từ và dữ liệu khởi tạo theo BM2/BM3/Chương 4 còn cần rà soát theo báo cáo nhóm; không dùng seed demo làm bằng chứng nghiệm thu dữ liệu chuẩn.

## Kiểm thử và chạy local

`tests/integration/p5-finance-regression.test.ts` kiểm tra hóa đơn chưa trả/trả một phần/trả hết, gọi giao lặp, thu tiền đồng thời và các ranh giới tháng UTC+7. Các bộ hiện có còn kiểm tra QĐ3, QĐ5, API tài chính, P4, migration và báo cáo. Test backend cần PostgreSQL và tạo schema tạm riêng; xem [hướng dẫn P4](p4-order-fulfillment.md) để cấu hình `TEST_DATABASE_URL` và quyền tạo schema.

```powershell
npm.cmd ci
npm.cmd run db:generate
npm.cmd run lint
npm.cmd run build
npm.cmd test
```

Chạy migration cho database được cấu hình bằng `npm.cmd run db:migrate`; chỉ chạy `npm.cmd run db:seed` trên database demo đã xác nhận. CI backend trong `.github/workflows/backend.yml` chạy PostgreSQL, generate, lint, build và test; Admin Web có workflow riêng. Không khẳng định kết quả test mới cho đến khi chạy được trên commit thực tế.
