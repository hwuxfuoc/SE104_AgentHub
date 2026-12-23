# SE104 AgentHub — Bộ sơ đồ phân tích và thiết kế

Nguồn: [hwuxfuoc/SE104_AgentHub](https://github.com/hwuxfuoc/SE104_AgentHub), nhánh main, khảo sát ngày 23/12/2026 (tree SHA aff435d8551178cf1deb83536618d149f6a7f995).

Các sơ đồ là mô hình reverse engineering từ mã nguồn, không phải thiết kế đích. Mở bằng trình xem Markdown hỗ trợ Mermaid, hoặc sao chép từng khối vào Mermaid Live Editor. Không thay đổi repository. Không chạy hệ thống hay migration. Trong ERD, lược bỏ trường mô tả, timestamp và quan hệ audit trừ khi được ghi rõ.

## 1. System architecture
```mermaid
flowchart TD
    I[Nhân viên nội bộ] --> A["Admin Web: React / Vite"]
    D[Đại lý] --> B["Dealer Portal: React / Vite"]
    A <-->|REST JSON| API["Express /api/v1"]
    B <-->|REST JSON| API
    subgraph Backend["Modular Monolith: Node.js + TypeScript"]
        API --> Auth[Auth]
        API --> Com[Commercial]
        API --> Ful[Fulfillment]
        API --> Fin[Finance]
        API --> Rule[Business Rules]
        Auth & Com & Ful & Fin & Rule --> ORM[Prisma Client]
    end
    ORM <--> DB[("PostgreSQL 18")]
    classDef client fill:#dbeafe,stroke:#2563eb,color:#172554
    classDef service fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef db fill:#fef3c7,stroke:#d97706,color:#78350f
    class A,B client
    class API,Auth,Com,Ful,Fin,Rule,ORM service
    class DB db
```
Nguồn: src/app.ts, README.md, prisma/schema.prisma.

## 2. Functional decomposition
```mermaid
flowchart TD
    H[AgentHub] --> A[Đại lý] & B[Danh mục] & C[Kho] & D[Đơn hàng] & E[Tài chính] & F[Quản trị]
    A --> A1[Tiếp nhận] & A2[Tra cứu và cập nhật]
    B --> B1[Mặt hàng và SKU] & B2[Đơn vị tính] & B3[Giá và khuyến mãi]
    C --> C1[Nhập kho] & C2[Tồn kho] & C3[Xuất kho]
    D --> D1[Tạo và duyệt đơn] & D2[Giao hàng] & D3[Trả hàng]
    E --> E1[Hóa đơn] & E2[Phiếu thu] & E3[Công nợ] & E4[Báo cáo tháng]
    F --> F1[Xác thực và phân quyền] & F2[Thay đổi quy định]
```
Nguồn: docs/requirements.md, src/app.ts, apps/admin-web/src/App.tsx, apps/dealer-portal/src/App.tsx.

## 3. Use case (biểu diễn bằng flowchart)
```mermaid
flowchart LR
    AD([ADMIN])
    SA([SALES])
    WH([WAREHOUSE])
    AC([ACCOUNTANT])
    DE([DEALER])
    subgraph SYS[AgentHub]
        L([Đăng nhập])
        U([Tiếp nhận và cập nhật đại lý])
        O([Tạo đơn])
        AP([Duyệt và hủy đơn])
        W([Nhập kho])
        S([Xuất kho và giao hàng])
        P([Lập phiếu thu])
        R1([Báo cáo doanh số])
        R2([Báo cáo công nợ])
        RU([Thay đổi quy định])
        V([Xem đơn, hóa đơn, nợ của mình])
        RE([Yêu cầu trả hàng])
        RA([Duyệt hoặc từ chối trả hàng])
        RR([Nhận hàng trả])
    end
    AD --- RU
    SA --- U & O & AP & R1 & RA
    WH --- W & S & RR
    AC --- P & R1 & R2
    DE --- O & V & RE
    AD & SA & WH & AC & DE --- L
```
Admin có toàn quyền theo requireRoles; đường nối Admin chỉ minh họa chức năng riêng. Dealer bị giới hạn dữ liệu theo dealerId ở các API liên quan. Nguồn: auth.middleware.ts, fulfillment.routes.ts, dealer.routes.ts, payment.routes.ts, report.routes.ts, business-rules.routes.ts.

## 4. Backend component diagram
```mermaid
flowchart TD
    App["app.ts"] --> MW["Middleware: JWT / RBAC / Zod"]
    MW --> Auth[auth]
    MW --> Com["commercial: dealer / catalog"]
    MW --> Ful[fulfillment]
    MW --> Fin["finance: credit / invoice / payment / debt / reports"]
    MW --> Rule[rules]
    Ful --> Price["pricing.service"]
    Com --> Rule
    Price --> Rule
    Ful --> Integrate["OrderIntegrationService"]
    Integrate --> Invoice["InvoiceService"]
    Integrate --> Credit["CreditService"]
    Invoice & Credit --> Rule
    Auth & Com & Ful & Fin & Rule & Invoice & Credit --> Data["config/prisma.ts"]
    Data <--> DB[("PostgreSQL")]
```
Mũi tên thể hiện luồng gọi/quan hệ nghiệp vụ, không phải tất cả các import. Hàm verifyOrderCreditBeforeApproval có trong integration nhưng luồng approveOrder thực tế kiểm tra hạn mức trực tiếp trong FulfillmentService. Nguồn: src/app.ts, src/modules, src/config/prisma.ts.

## 5. ERD: Đại lý và danh mục
```mermaid
erDiagram
    District ||--o{ Dealer : contains
    DealerTier ||--o{ Dealer : classifies
    Dealer o|--o{ User : accounts
    Category ||--o{ Product : groups
    Product ||--o{ Sku : variants
    UnitOfMeasure ||--o{ Sku : measures
    Sku ||--o{ Pricing : prices
    Sku ||--o{ Promotion : promotions
    District {
        String id PK
        String code UK
        String name
        Int maxDealers
    }
    DealerTier {
        String id PK
        String name UK
        Int maxDebt
    }
    Dealer {
        String id PK
        String code UK
        String districtId FK
        String tierId FK
        Int currentDebt
        String status
    }
    User {
        String id PK
        String email UK
        String passwordHash
        String role
        String dealerId FK
    }
    Category {
        String id PK
        String code UK
        String name
    }
    Product {
        String id PK
        String categoryId FK
        String code UK
        Boolean isActive
    }
    Sku {
        String id PK
        String code UK
        String productId FK
        String unit FK
    }
    UnitOfMeasure {
        String id PK
        String name UK
        String code UK
    }
    Pricing {
        String id PK
        String skuId FK
        Int importPrice
        Int exportPrice
        DateTime effectiveFrom
        DateTime effectiveTo
    }
    Promotion {
        String id PK
        String skuId FK
        Int minimumQuantity
        Int discountPercent
    }
```
Sku.unit tham chiếu UnitOfMeasure.name (unique), không phải id. User.dealerId nullable. Nguồn: prisma/schema.prisma.

## 6. ERD: Kho và đơn hàng
```mermaid
erDiagram
    Dealer ||--o{ SalesOrder : places
    Warehouse o|--o{ SalesOrder : fulfills
    SalesOrder ||--o{ OrderItem : contains
    Sku ||--o{ OrderItem : ordered
    Warehouse ||--o{ Inventory : stocks
    Sku ||--o{ Inventory : stocked
    Warehouse ||--o{ InventoryMovement : records
    Sku ||--o{ InventoryMovement : moves
    Warehouse ||--o{ PurchaseReceipt : receives
    PurchaseReceipt ||--o{ PurchaseReceiptLine : details
    Sku ||--o{ PurchaseReceiptLine : received
    SalesOrder ||--o{ StockReservation : reserves
    OrderItem ||--o{ StockReservation : allocates
    Sku ||--o{ StockReservation : reserved
    Warehouse ||--o{ StockReservation : holds
    SalesOrder ||--o{ Shipment : ships
    SalesOrder ||--o{ SalesReturn : returns
    SalesReturn ||--o{ SalesReturnItem : contains
    OrderItem ||--o{ SalesReturnItem : returned
    Sku ||--o{ SalesReturnItem : returnedSku
    SalesOrder {
        String id PK
        String dealerId FK
        String warehouseId FK
        String status
        Int totalAmount
        Int paidAmount
        Int remainingAmount
    }
    OrderItem {
        String id PK
        String salesOrderId FK
        String skuId FK
        Int quantity
        Int unitPrice
    }
    Inventory {
        String id PK
        String warehouseId FK
        String skuId FK
        Int onHand
        Int reserved
    }
    InventoryMovement {
        String id PK
        String warehouseId FK
        String skuId FK
        String type
        Int quantity
        String referenceType
        String referenceId
    }
    PurchaseReceipt {
        String id PK
        String warehouseId FK
        String receiptNumber UK
    }
    PurchaseReceiptLine {
        String id PK
        String purchaseReceiptId FK
        String skuId FK
        Int quantity
        Int unitCost
    }
    StockReservation {
        String id PK
        String salesOrderId FK
        String orderItemId FK
        String warehouseId FK
        String skuId FK
        Int quantity
        String status
    }
    Shipment {
        String id PK
        String salesOrderId FK
        String status
    }
    SalesReturn {
        String id PK
        String salesOrderId FK
        String status
        Int debtCreditAmount
    }
    SalesReturnItem {
        String id PK
        String returnId FK
        String orderItemId FK
        String skuId FK
        Int quantity
        Int amount
    }
```
Inventory có unique composite (warehouseId, skuId). SalesReturn ánh xạ table "Return". InventoryMovement.referenceId là tham chiếu logic, không phải FK. Nguồn: prisma/schema.prisma.

## 7. ERD: Tài chính
```mermaid
erDiagram
    Dealer ||--o{ Invoice : owes
    Dealer ||--o{ Payment : pays
    Dealer ||--o{ DebtLedger : records
    SalesOrder o|--o| Invoice : generates
    User o|--o{ Payment : collects
    Payment ||--o{ PaymentInvoiceAllocation : allocates
    Invoice ||--o{ PaymentInvoiceAllocation : settled
    Dealer {
        String id PK
        Int currentDebt
    }
    Invoice {
        String id PK
        String invoiceNumber UK
        String dealerId FK
        String salesOrderId FK,UK
        Int totalAmount
        Int paidAmount
        Int remainingAmount
        String status
    }
    Payment {
        String id PK
        String receiptNumber UK
        String dealerId FK
        String collectorId FK
        Int amount
        DateTime paymentDate
    }
    PaymentInvoiceAllocation {
        String id PK
        String paymentId FK
        String invoiceId FK
        Int amount
    }
    DebtLedger {
        String id PK
        String dealerId FK
        String transactionType
        String referenceType
        String referenceId
        Int debitAmount
        Int creditAmount
        Int previousBalance
        Int currentBalance
    }
```
Invoice.salesOrderId nullable và unique: liên kết tối đa một hóa đơn cho mỗi đơn hàng; hóa đơn có thể không gắn đơn. DebtLedger.referenceId là tham chiếu logic. PaymentInvoiceAllocation biểu diễn N–N giữa Payment và Invoice. Nguồn: prisma/schema.prisma.

## 8. ERD: cấu hình và audit (bổ sung)
```mermaid
erDiagram
    User o|--o{ BusinessRule : lastUpdates
    User o|--o{ Dealer : lastUpdates
    User o|--o{ Invoice : lastUpdates
    User o|--o{ Payment : lastUpdates
    User o|--o{ SalesOrder : lastUpdates
    User o|--o{ Warehouse : lastUpdates
    User o|--o{ PurchaseReceipt : lastUpdates
    User o|--o{ Shipment : lastUpdates
    User o|--o{ SalesReturn : lastUpdates
    User o|--o{ SalesOrder : approves
    User o|--o{ SalesOrder : creates
    User o|--o{ PurchaseReceipt : creates
    BusinessRule {
        String id PK
        String code UK
        String value
        String lastUpdatedById FK
        String lastUpdateAction
        String lastUpdateReason
    }
    CommercialCatalogGuard {
        Int id PK
    }
```
CommercialCatalogGuard không có FK, là guard cho đồng bộ danh mục. Giá trị rule là chuỗi JSON; quan hệ audit giữ thông tin cập nhật gần nhất, không phải lịch sử đầy đủ. Nguồn: prisma/schema.prisma, business-rules.service.ts.

## 9. Order lifecycle (state machine)
```mermaid
stateDiagram-v2
    [*] --> PENDING_APPROVAL : createOrder
    PENDING_APPROVAL --> APPROVED : approveOrder
    PENDING_APPROVAL --> CANCELLED : cancelOrder
    APPROVED --> CANCELLED : cancelOrder
    APPROVED --> SHIPPED : dispatchShipment
    SHIPPED --> COMPLETED : deliverShipment và lập hóa đơn
    COMPLETED --> [*]
    CANCELLED --> [*]
```
Luồng thông thường thực thi trong FulfillmentService. DRAFT và PROCESSING xuất hiện trong schema/constants, nhưng không có chuyển trạng thái vào chúng trong luồng trên; cancelOrder còn chấp nhận PROCESSING.

## 10. Order approval and delivery (sequence)
```mermaid
sequenceDiagram
    actor D as Đại lý
    actor S as Sales
    actor W as Thủ kho
    participant API as REST API
    participant F as FulfillmentService
    participant O as OrderIntegrationService
    participant I as InvoiceService
    participant DB as PostgreSQL
    D->>API: POST /sales-orders
    API->>F: createOrder
    F->>DB: Lấy giá hiệu lực, lưu đơn PENDING_APPROVAL
    DB-->>F: Đơn hàng
    F-->>API: Đơn hàng
    API-->>D: Kết quả
    S->>API: POST /sales-orders/:id/approve
    API->>F: approveOrder
    F->>DB: Lock, kiểm tra QĐ3 và tồn khả dụng
    alt Hợp lệ
        F->>DB: Reserve stock + Shipment PREPARING + Order APPROVED
        F-->>API: Thành công
        W->>API: POST /shipments/:id/dispatch
        API->>F: dispatchShipment
        F->>DB: Giảm onHand, reserved; ghi movement; SHIPPED
        W->>API: POST /shipments/:id/deliver
        API->>F: deliverShipment
        F->>DB: Shipment DELIVERED
        F->>O: processShipmentDeliveryToInvoice
        O->>DB: Kiểm tra hóa đơn theo salesOrderId
        alt Chưa có hóa đơn
            O->>I: createInvoice
            I->>DB: Transaction tạo Invoice, tăng nợ, ghi DebtLedger
        else Đã có hóa đơn
            DB-->>O: Hóa đơn hiện có
        end
        O-->>F: Invoice
        F->>DB: Order COMPLETED
        F-->>API: Kết quả
    else Không hợp lệ
        F-->>API: Lỗi hạn mức hoặc tồn kho
    end
```
Tại approveOrder: expected = currentDebt + remainingAmount các đơn APPROVED/PROCESSING/SHIPPED khác + remainingAmount đơn hiện tại. Tồn khả dụng = onHand - reserved. DeliverShipment gồm nhiều bước transaction, không phải một transaction xuyên suốt. Nguồn: fulfillment.service.ts, order-integration.service.ts, invoice.service.ts.

## 11. Quy trình thu tiền BM5 (activity)
```mermaid
flowchart TD
    A([Kế toán lập phiếu thu]) --> B[Validate request / JWT / role]
    B --> C[Kiểm tra đại lý tồn tại và ACTIVE]
    C --> D{QĐ5: Có nợ và tiền thu không vượt nợ?}
    D -->|Không| X([Trả lỗi])
    D -->|Có| E["Transaction: lock Dealer, đọc lại công nợ"]
    E --> F{Tiền thu còn hợp lệ?}
    F -->|Không| X
    F -->|Có| G[Tạo Payment]
    G --> H[Lấy hóa đơn còn nợ, sắp xếp issueDate tăng dần]
    H --> I["FIFO: tạo Allocation, cập nhật hóa đơn"]
    I --> J[Giảm Dealer.currentDebt]
    J --> K["DebtLedger: PAYMENT, creditAmount"]
    K --> L([Commit và trả phiếu thu])
```
Nguồn: payment.routes.ts, payment.service.ts.

## 12. Nhập kho và trả hàng (activity)
```mermaid
flowchart LR
    subgraph R["Nhập kho"]
        R1[Thủ kho nhập phiếu] --> R2[Validate kho / SKU / giá nhập]
        R2 --> R3[Tạo PurchaseReceipt và Lines]
        R3 --> R4[Tăng Inventory.onHand]
        R4 --> R5[Ghi RECEIPT movement]
        R5 --> R6[Đóng giá cũ, tạo giá mới theo QĐ3]
    end
    subgraph T["Trả hàng"]
        T1[Đại lý yêu cầu trả] --> T2[Kiểm tra đơn đã xuất và số lượng]
        T2 --> T3{Sales duyệt?}
        T3 -->|Không| T4[REJECTED]
        T3 -->|Có| T5[APPROVED]
        T5 --> T6{Thủ kho nhận và đủ số dư để cấn trừ?}
        T6 -->|Không| T7[Trả lỗi]
        T6 -->|Có| T8[Giảm Invoice.remainingAmount và nợ]
        T8 --> T9[Ghi DebtLedger RETURN]
        T9 --> T10[Tăng tồn kho, ghi RETURN movement]
        T10 --> T11[RECEIVED]
    end
```
Nguồn: fulfillment.service.ts.

## 13. DFD logic — báo cáo và công nợ
```mermaid
flowchart LR
    A[Sales] -->|Tạo / duyệt đơn| O((1. Xử lý đơn))
    DE[Đại lý] -->|Tạo đơn| O
    W[Thủ kho] -->|Nhập / xuất / giao| K((2. Xử lý kho))
    C[Kế toán] -->|Phiếu thu| P((3. Xử lý tài chính))
    O <-->|Đơn và chi tiết| D1[(SalesOrder / OrderItem)]
    O -->|Giữ hàng| K
    K <--> D2[(Inventory / Movement)]
    K -->|Giao thành công| P
    P <--> D3[(Invoice / Payment / Allocation)]
    P <--> D4[(Dealer / DebtLedger)]
    C -->|Tháng và năm| R((4. Lập báo cáo))
    D3 -->|Hóa đơn không hủy| R
    D4 -->|Số dư và phát sinh nợ| R
    R -->|BM6.1 / BM6.2| C
    R -->|BM6.1| A
```
BM6.1 nhóm Invoice theo đại lý, tổng totalAmount, số hóa đơn, tỷ trọng doanh thu. BM6.2 đọc DebtLedger trước kỳ và trong kỳ; nợ cuối = nợ đầu + debit - credit. Nguồn: report.service.ts, report.routes.ts.

## 14. Login / authorization (sequence)
```mermaid
sequenceDiagram
    actor U as Người dùng
    participant FE as React SPA
    participant API as Express
    participant A as AuthService
    participant DB as PostgreSQL
    U->>FE: Email / Password
    FE->>API: POST /api/v1/auth/login
    API->>A: Validated login
    A->>DB: Tìm User theo email
    A->>A: bcrypt.compare và jwt.sign
    alt Hợp lệ
        A-->>API: JWT và user
        API-->>FE: JWT và user
        FE->>FE: Lưu token trong localStorage
        FE->>API: Bearer JWT + yêu cầu nghiệp vụ
        API->>API: authenticate / requireRoles / scoping
        API-->>FE: JSON hoặc lỗi 403
    else Sai thông tin
        API-->>FE: 401
    end
```
JWT có thời hạn 7 ngày. Nguồn: auth.service.ts, auth.routes.ts, auth.middleware.ts, hai lib/api/client.ts.

## 15. Deployment diagram
```mermaid
flowchart TD
    B[Browser] -->|HTTP 4000| A
    subgraph Docker["Docker Compose"]
        subgraph A["backend / Node 22 Alpine"]
            FE["Static SPA: /admin/ và /dealer/"]
            API["Express /api/v1"]
            H["/health"]
        end
        M["migrate: npm run db:migrate"]
        DB[("postgres:18-alpine / 5432")]
        V[("Volume pgdata18")]
        API -->|Prisma / TCP 5432| DB
        DB --- V
        DB -->|Healthy| M
        M -->|Migration thành công| A
        DB -->|Healthy| A
    end
```
Dockerfile dùng multi-stage builder/runner, npm run build:all và serve web bundle dưới cùng Express. Local development có thể chạy frontend mock hoặc real riêng. Compose phục vụ local/dev, không khẳng định đã triển khai production hay có cloud provider. Nguồn: Dockerfile, docker-compose.yml, scripts/build-web.mjs, src/web.ts.

## Ghi chú sử dụng
- Sơ đồ nghiệp vụ và ERD thể hiện mã nguồn quan sát được, không phải UML class diagram đầy đủ mọi trường/phương thức.
- QĐ1–QĐ3 và QĐ5 là quy định nghiệp vụ; QĐ7 cho phép sửa cấu hình. Các giới hạn mặc định không phải giá trị bất biến.
- Các ERD 5–8 bổ sung nhau. Một số tên bảng được lặp lại để minh họa liên kết.
- Mermaid chưa được render kiểm thử bằng CLI trong môi trường này.
