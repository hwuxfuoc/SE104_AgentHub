# Kịch bản demo AgentHub

Kịch bản này trình bày luồng chính từ tiếp nhận đại lý, nhập kho, đặt hàng, giao hàng, ghi nhận công nợ đến thu tiền và báo cáo. Thời lượng gợi ý: **15–20 phút**. Nội dung được đối chiếu với mã nguồn tại `main` commit `776c1bc`; số liệu mẫu chỉ đúng với database demo mới, chưa có giao dịch phát sinh khác.

## 1. Chuẩn bị trước buổi demo

### Môi trường

- Node.js 22, PostgreSQL 18 hoặc Docker và Docker Compose.
- Backend: `http://localhost:4000`; Admin Web: `http://localhost:5173`; Dealer Portal: `http://localhost:5174`.
- Cần có một PowerShell riêng để gọi API ở bước duyệt và giao hàng. Các lệnh dưới đây dành cho PowerShell, không dùng nguyên văn trong Bash.
- Hai giao diện hiện mặc định dùng API thật nếu `VITE_API_MODE` không được đặt là `mock`. Kiểm tra nhãn **Backend thật** trên giao diện trước khi trình bày.

**Chỉ sử dụng database local/demo riêng.** Lệnh seed hiện tại cập nhật cấu hình và xóa các giao dịch tài chính trước khi tạo lại dữ liệu mẫu; không chạy trên database có dữ liệu cần giữ. Database demo mới là điều kiện để các con số bên dưới khớp. Nếu dùng database đã có dữ liệu, ghi lại tồn kho, giá và công nợ trước khi bắt đầu, rồi đối chiếu theo mức tăng/giảm thay vì khẳng định các số dư mẫu.

Từ thư mục gốc của repository, cấu hình `.env` với `DATABASE_URL` trỏ tới PostgreSQL demo và khởi động backend. Nếu dùng PostgreSQL từ Compose và tài khoản demo trong `.env.example`:

```powershell
docker compose up -d postgres
npm.cmd ci
npm.cmd run db:generate
npm.cmd run db:migrate
npm.cmd run db:seed
npm.cmd run dev
```

Chỉ sao chép `.env.example` thành `.env` nếu chưa có `.env`; kiểm tra lại `DATABASE_URL` trước khi migrate hoặc seed. Chờ PostgreSQL sẵn sàng trước khi migrate. Để kiểm tra backend, mở `http://localhost:4000/health` và xác nhận `status: UP`.

Mở hai PowerShell khác để chạy frontend:

```powershell
cd apps/admin-web
npm.cmd ci
npm.cmd run dev:real
```

```powershell
cd apps/dealer-portal
npm.cmd ci
npm.cmd run dev:real
```

Mở mỗi giao diện trong một tab riêng. Dùng địa chỉ Vite hiển thị trong terminal nếu cổng thực tế khác cấu hình. Tài khoản được tạo trong database demo mới:

| Vai trò | Email | Mật khẩu demo |
| --- | --- | --- |
| Quản trị | `admin@agenthub.vn` | `password123` |
| Kế toán | `accountant@agenthub.vn` | `password123` |
| Kinh doanh | `sales@agenthub.vn` | `password123` |
| Thủ kho | `warehouse@agenthub.vn` | `password123` |
| Đại lý | `dealer1@agenthub.vn` | `password123` |

Trong kịch bản nhanh có thể dùng **Admin** cho tất cả bước nội bộ. Nếu muốn minh họa phân quyền, đổi tài khoản theo vai trò ở từng bước. Tài khoản `dealer1` gắn với **Đại Lý Ánh Dương – DL-001**, loại 1.

### Số liệu đối chiếu

Với database demo mới, không có giao dịch khác và QĐ3 mặc định 102%:

| Mốc | Kết quả dự kiến |
| --- | --- |
| Ban đầu | DL-001 nợ **4.500.000đ**, hạn mức loại 1 **10.000.000đ**. |
| Nhập 10 quạt, giá nhập 300.000đ/cái | Tồn kho chính tăng **10 cái**; giá xuất theo QĐ3 là **306.000đ/cái**. |
| Đặt 2 quạt | Đơn chờ duyệt, tổng tiền **612.000đ**; chưa ghi tăng công nợ khi mới tạo đơn. |
| Duyệt, xuất kho, xác nhận giao | Tồn kho chính giảm **2 cái**; tạo một hóa đơn **612.000đ**; nợ DL-001 tăng lên **5.112.000đ**. |
| Thu 500.000đ | Nợ DL-001 còn **4.612.000đ**. Khoản thu được phân bổ vào hóa đơn chưa thanh toán theo FIFO. |

Không cần đoán ID hoặc mã chứng từ: mã và ID do hệ thống sinh. Sau mỗi bước, lấy giá trị thực tế từ màn hình hoặc phản hồi API.

## 2. Kịch bản trình bày

### Bước 1 — Giới thiệu và kiểm tra quy định (1–2 phút)

**Thao tác:** Đăng nhập Admin Web bằng tài khoản Admin. Mở **Quy định** và chỉ ra QĐ1, QĐ2, QĐ3 và QĐ5: tối đa 4 đại lý/quận; 5 mặt hàng, 3 đơn vị tính; hạn mức loại 1 là 10 triệu, loại 2 là 5 triệu; giá xuất 102% giá nhập; tiền thu không vượt nợ.

**Lời dẫn gợi ý:** “AgentHub có hai giao diện: nội bộ và đại lý. Các giới hạn nghiệp vụ được kiểm tra ở backend; quản trị viên có thể xem và thay đổi các giá trị cấu hình.”

**Kết quả:** Màn hình hiển thị các giá trị hiện hành. Không thay đổi quy định ở bước này để giữ nguyên số liệu demo.

### Bước 2 — Tiếp nhận và tra cứu đại lý BM1/BM4 (2 phút)

**Thao tác:** Trong Admin Web, mở **Đại lý → Tiếp nhận đại lý**. Tạo một hồ sơ riêng, chẳng hạn:

- Tên: `Đại lý Demo Nhóm 12`; loại: `Loại 2`; quận: `Quận 20` nếu còn chỗ.
- Điện thoại: `0901234567`; địa chỉ: `12 Nguyễn Trãi`; email: `demo@example.com`; ngày tiếp nhận để mặc định.
- Lưu, ghi nhận mã hệ thống sinh, rồi tìm lại đại lý theo tên trong danh sách.

**Kết quả:** Hồ sơ xuất hiện trong danh sách BM4, có mã tự sinh và công nợ ban đầu bằng 0. Khi chạy lại trên dữ liệu cũ, chọn quận còn chỗ và tên dễ phân biệt. Đại lý mới này dùng để minh họa BM1; các bước đặt hàng sau dùng DL-001 vì tài khoản `dealer1` đã được liên kết sẵn với đại lý đó.

**Lời dẫn gợi ý:** “Hệ thống kiểm tra quận và loại đại lý khi tiếp nhận; công nợ là dữ liệu tài chính, không nhập tùy ý trên form.”

### Bước 3 — Lập phiếu nhập BM2 (2 phút)

**Thao tác:** Mở **Phiếu nhập hàng → Lập phiếu nhập**. Chọn **Kho chính**, chọn **Quạt đứng điện cơ (Cái)**, nhập số lượng `10` và đơn giá nhập `300000`, rồi lưu. Mở **Hàng hóa & Tồn kho** để xem tồn và giá xuất.

**Kết quả:** Phiếu nhập có tổng tiền **3.000.000đ**; tồn kho khả dụng của mặt hàng tăng 10. Theo QĐ3 mặc định, đơn giá xuất là **306.000đ/cái**. Số phiếu do hệ thống tạo.

**Lời dẫn gợi ý:** “Phiếu nhập cập nhật tồn kho và giá nhập; đơn giá xuất được tính theo tỷ lệ hiện hành của QĐ3.”

### Bước 4 — Đại lý đặt hàng BM3 (2 phút)

**Thao tác:** Ở Dealer Portal, đăng nhập bằng `dealer1@agenthub.vn`. Mở **Hồ sơ đại lý** và **Công nợ** để xác nhận DL-001. Vào **Đơn hàng của tôi → Đặt hàng mới**, chọn Kho chính, chọn **Quạt đứng điện cơ**, số lượng `2` và gửi đơn. Trong danh sách đơn, mở đơn vừa tạo và ghi lại `orderNumber` cùng ID ở cuối đường dẫn `/orders/<id>`.

**Kết quả:** Tổng đơn **612.000đ**, trạng thái **Chờ duyệt** (`PENDING_APPROVAL`). Đơn mới tạo chưa làm tăng công nợ; tồn kho chưa giảm ở bước này.

**Lời dẫn gợi ý:** “Đơn được tạo ở trạng thái chờ duyệt. Khi duyệt, backend mới kiểm tra tồn và hạn mức, sau đó giữ hàng.”

### Bước 5 — Duyệt, xuất kho và xác nhận giao qua API (3–4 phút)

Giao diện nội bộ hiện chưa có nút cho chuỗi duyệt–xuất–giao. Thực hiện bước này bằng API và trình bày rõ đây là thao tác backend. Trong một PowerShell riêng, lấy token Admin:

```powershell
$demoBase = 'http://localhost:4000/api/v1'
$demoLogin = Invoke-RestMethod -Method Post -Uri "$demoBase/auth/login" `
  -ContentType 'application/json' `
  -Body (@{ email = 'admin@agenthub.vn'; password = 'password123' } | ConvertTo-Json)
$demoHeaders = @{ Authorization = "Bearer $($demoLogin.data.token)" }
```

Thay `DAN_ID_DON_VUA_TAO` bằng ID đã ghi ở bước 4. Không dùng số đơn `DH-...` thay cho ID:

```powershell
$demoOrderId = 'DAN_ID_DON_VUA_TAO'
$demoOrder = Invoke-RestMethod -Method Get -Uri "$demoBase/sales-orders/$demoOrderId" -Headers $demoHeaders
$demoOrder.data | Select-Object id, orderNumber, status, totalAmount
```

Kiểm tra đúng số đơn, trạng thái `PENDING_APPROVAL` và tổng **612000** trước khi tiếp tục. Sau đó chạy lần lượt:

```powershell
$demoApproved = Invoke-RestMethod -Method Post `
  -Uri "$demoBase/sales-orders/$demoOrderId/approve" -Headers $demoHeaders
$demoApproved.data | Select-Object id, orderNumber, status, totalAmount
$demoApproved.data.shipments | Select-Object id, shipmentNumber, status

$demoShipmentId = $demoApproved.data.shipments[0].id
$demoDispatched = Invoke-RestMethod -Method Post `
  -Uri "$demoBase/shipments/$demoShipmentId/dispatch" -Headers $demoHeaders
$demoDispatched.data | Select-Object id, shipmentNumber, status

$demoDelivered = Invoke-RestMethod -Method Post `
  -Uri "$demoBase/shipments/$demoShipmentId/deliver" -Headers $demoHeaders
$demoDelivered.data.shipment | Select-Object id, shipmentNumber, status
$demoDelivered.data.invoicing.invoice | Select-Object id, invoiceNumber, totalAmount, status
```

**Kết quả:** Đơn chuyển `APPROVED`, shipment chuyển `SHIPPED` rồi `DELIVERED`; hóa đơn được tạo một lần. Tải lại đơn trên Dealer Portal để xem trạng thái **Hoàn tất**, sau đó mở **Hóa đơn** và **Công nợ**. Nợ DL-001 dự kiến tăng từ **4.500.000đ** lên **5.112.000đ**. Trên Admin Web, kiểm tra tồn kho đã giảm 2 cái.

Nếu API báo thiếu tồn hoặc vượt QĐ3, dừng và kiểm tra kho, đại lý, số dư và đơn đang cam kết; không tiếp tục các lệnh sau như thể bước duyệt đã thành công.

### Bước 6 — Phiếu thu BM5 và QĐ5 (2 phút)

**Thao tác:** Trong Admin Web, mở **Thu tiền & Công nợ → Lập phiếu thu**. Chọn DL-001, nhập `500000`, ngày thu hiện tại, phương thức **Tiền mặt**, rồi lưu. Mở chi tiết đại lý hoặc Dealer Portal → **Công nợ** và tải lại dữ liệu.

**Kết quả:** Tạo phiếu thu **500.000đ**; nợ DL-001 dự kiến còn **4.612.000đ**. Khoản thu có thể được phân bổ vào hóa đơn cũ hơn theo FIFO, vì dữ liệu demo đã có hóa đơn trước đó; không khẳng định toàn bộ khoản thu áp vào hóa đơn vừa giao.

Để minh họa QĐ5, mở lại form thu và nhập số tiền lớn hơn nợ hiện tại: giao diện cảnh báo và vô hiệu hóa nút lập phiếu. Không lưu phiếu vượt nợ.

**Lời dẫn gợi ý:** “QĐ5 chặn số tiền thu lớn hơn công nợ; sau khi thu, hệ thống cập nhật nợ và ghi nhận phát sinh trong sổ công nợ.”

### Bước 7 — Báo cáo BM6.1 và BM6.2 (2 phút)

**Thao tác:** Mở **Báo cáo tháng**, chọn tháng/năm hiện tại. Xem **BM6.1 · Doanh số** và **BM6.2 · Công nợ**; thử nút **CSV** nếu cần minh họa xuất báo cáo.

**Kết quả:** Hóa đơn vừa giao được tính vào doanh số theo kỳ của hệ thống; phiếu thu và hóa đơn xuất hiện trong phát sinh công nợ theo ngày ghi nhận. Với DL-001, nguyên tắc đối chiếu là **nợ cuối = nợ đầu + phát sinh tăng − phát sinh giảm**. Báo cáo có thể chứa sẵn giao dịch demo khác; so sánh số tăng/giảm thay vì giả định tổng toàn hệ thống chỉ có giao dịch vừa tạo.

**Lưu ý:** Backend hiện chia kỳ theo UTC. Tránh dùng giao dịch sát thời điểm chuyển tháng giờ Việt Nam để khẳng định kết quả kỳ báo cáo trước khi thống nhất múi giờ nghiệp vụ.

### Bước 8 — Thay đổi quy định QĐ7 (2 phút)

**Thao tác:** Với tài khoản Admin, mở **Quy định → QĐ3 → Chỉnh sửa**. Giảm hạn mức `Loại 2` từ **5.000.000đ** xuống **4.900.000đ**, chọn **Xem lại thay đổi**, chỉ ra cảnh báo và xác nhận lưu. Sau khi trình bày, tăng lại lên **5.000.000đ** qua cùng màn hình.

**Kết quả:** Giao diện yêu cầu người dùng xem lại và xác nhận khi giảm; giá trị mới hiển thị trên quy định và hạn mức loại đại lý. Quy định chỉ hiển thị metadata của lần cập nhật gần nhất.

**Lời dẫn gợi ý:** “Khi giảm hạn mức, người quản trị cần xác nhận tác động. Hạn mức áp dụng cho giao dịch mới; dữ liệu giao dịch đã ghi nhận không được sửa lại.”

## 3. Các điểm cần trình bày đúng phạm vi

- **Khuyến mãi:** Có API cấu hình/tra cứu và giao diện đại lý hiển thị chương trình. Việc áp dụng giảm giá vào đơn và cách kết hợp với QĐ3 chưa được chốt; không khẳng định đơn demo đã được giảm giá.
- **BM3:** Màn hình tạo yêu cầu chờ duyệt; tiền thu hiện thực hiện riêng qua BM5. Chưa trình bày là đã có toàn bộ luồng thanh toán ngay trên phiếu xuất.
- **Số phiếu và chi tiết chứng từ:** Giao diện Admin hiện có thể hiển thị mã đơn từ một phần ID thay vì `orderNumber`; dùng số đơn trên Dealer Portal hoặc phản hồi API để đối chiếu. Việc lưu ảnh chụp tên mặt hàng/đơn vị trên chứng từ còn cần rà theo báo cáo.
- **Loại đại lý:** `/dealer-tiers` hiện là API tra cứu. Màn hình QĐ7 thay đổi giá trị cấu hình và hạn mức; chưa chứng minh được việc thêm/sửa loại đại lý từ giao diện.
- **Quyền truy cập và giao dịch đồng thời:** Demo là chuỗi thao tác đơn lẻ, không thay thế kiểm thử phân quyền toàn bộ endpoint, kiểm thử cạnh tranh công nợ hoặc nghiệm thu bảo mật.

## 4. Checklist trước khi bắt đầu

- [ ] Đúng database demo riêng; đã hiểu seed có thể xóa giao dịch tài chính hiện có.
- [ ] Backend trả `UP`; cả hai frontend hiển thị chế độ **Backend thật**.
- [ ] Đăng nhập được Admin và `dealer1`; Kho chính và Quạt đứng điện cơ có thể chọn.
- [ ] QĐ3 là 102%; ghi lại nợ DL-001 và tồn kho trước khi thao tác.
- [ ] Chuẩn bị PowerShell để lấy token, nhập đúng ID đơn và thực hiện các bước duyệt–giao.
- [ ] Chuẩn bị nói rõ các chức năng dùng API và các giới hạn ở mục 3.
