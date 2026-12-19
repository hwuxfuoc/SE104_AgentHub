/** Kiểu dữ liệu khớp contract backend (`src/modules/integration/contracts.ts`, docs P3/P5). */

export type UserRole = 'ADMIN' | 'SALES' | 'WAREHOUSE' | 'ACCOUNTANT' | 'DEALER';

export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
  pagination?: Pagination;
}

export interface Pagination {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ApiErrorBody {
  success: false;
  code: string;
  message: string;
  details?: unknown;
  errors?: Array<{ path: string; message: string }>;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  dealerId: string | null;
  dealer?: { id: string; code: string; name: string } | null;
}

export interface LoginResult {
  token: string;
  user: AuthUser;
}

export interface District {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}

export interface DealerTier {
  id: string;
  name: string;
  maxDebt: number;
  isActive: boolean;
}

export type DealerStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';

export interface Dealer {
  id: string;
  code: string;
  name: string;
  phone: string;
  address: string;
  email: string;
  districtId: string;
  tierId: string;
  district: District;
  tier: DealerTier;
  receivedDate: string;
  status: DealerStatus;
  currentDebt: number;
  createdAt: string;
}

export interface DealerInput {
  code?: string;
  name: string;
  phone: string;
  address: string;
  email: string;
  districtId: string;
  tierId: string;
  receivedDate?: string;
  status?: DealerStatus;
}

export interface DealerQuery {
  page?: number;
  limit?: number;
  search?: string;
  districtId?: string;
  tierId?: string;
  status?: DealerStatus | '';
  sortBy?: 'name' | 'code' | 'receivedDate' | 'createdAt' | 'currentDebt';
  sortOrder?: 'asc' | 'desc';
}

export type PaymentMethod = 'CASH' | 'BANK_TRANSFER';

export interface Payment {
  id: string;
  receiptNumber: string;
  dealerId: string;
  amount: number;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  notes?: string | null;
  collector?: { id: string; fullName: string; email: string; role: string } | null;
  dealer?: Pick<Dealer, 'id' | 'code' | 'name' | 'phone' | 'address' | 'email'>;
  allocations?: Array<{
    id: string;
    amount: number;
    invoice: { id: string; invoiceNumber: string; totalAmount: number; status: string };
  }>;
}

export interface PaymentInput {
  dealerId: string;
  amount: number;
  paymentDate?: string;
  paymentMethod?: PaymentMethod;
  notes?: string;
}

export type InvoiceStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'CANCELLED';

export interface Invoice {
  id: string;
  invoiceNumber: string;
  dealerId: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  status: InvoiceStatus;
  issueDate: string;
  dueDate?: string | null;
  dealer?: Pick<Dealer, 'id' | 'code' | 'name'>;
}

export interface DebtLedgerEntry {
  id: string;
  transactionType: 'INVOICE' | 'PAYMENT' | 'RETURN' | 'ADJUSTMENT';
  referenceType: string;
  referenceCode?: string | null;
  debitAmount: number;
  creditAmount: number;
  previousBalance: number;
  currentBalance: number;
  notes?: string | null;
  createdAt: string;
}

export interface DealerDebtSummary {
  dealer: {
    id: string;
    code: string;
    name: string;
    phone: string;
    address: string;
    email: string;
    district: string;
    tier: string;
    status: string;
  };
  currentDebt: number;
  maxDebtAllowed: number;
  remainingCredit: number;
  isDebtExceeded: boolean;
  lastPaymentDate?: string | null;
  lastPaymentAmount?: number | null;
  lastInvoiceDate?: string | null;
  lastInvoiceAmount?: number | null;
  recentTransactions: DebtLedgerEntry[];
}

export interface SalesReport {
  title: string;
  month: number;
  year: number;
  generatedAt: string;
  summary: { totalRevenue: number; totalExportCount: number; activeDealersCount: number };
  rows: Array<{
    stt: number;
    dealerId: string;
    dealerCode: string;
    dealerName: string;
    district: string;
    tier: string;
    exportCount: number;
    totalRevenue: number;
    percentage: number;
  }>;
}

export interface DebtReport {
  title: string;
  month: number;
  year: number;
  generatedAt: string;
  summary: {
    totalOpeningDebt: number;
    totalIncurredDebit: number;
    totalIncurredCredit: number;
    totalIncurredDebt: number;
    totalClosingDebt: number;
    totalDealersCount: number;
  };
  rows: Array<{
    stt: number;
    dealerId: string;
    dealerCode: string;
    dealerName: string;
    district: string;
    tier: string;
    openingDebt: number;
    incurredDebit: number;
    incurredCredit: number;
    incurredDebt: number;
    closingDebt: number;
  }>;
}

export interface BusinessRule {
  id: string;
  code: 'QD1' | 'QD2' | 'QD3' | 'QD5' | 'QD7' | string;
  name: string;
  description?: string | null;
  value: Record<string, unknown>;
  isActive: boolean;
  updatedAt: string;
  lastUpdatedAt?: string | null;
  lastUpdateAction?: string | null;
  lastUpdateReason?: string | null;
  lastUpdateDetails?: unknown;
  lastUpdatedBy?: { id: string; fullName: string; email: string; role: string } | null;
  lastUpdatedByRole?: string | null;
}

/* ---------- P3/P4 catalog & fulfillment contracts ---------- */

/** Trả về từ GET /fulfillment/products — kết hợp SKU + giá + tồn kho cho màn hình nội bộ. */
export interface Product {
  id: string;    // = skuId
  code: string;
  name: string;
  category: string;
  unit: string;
  importPrice: number;
  exportPrice: number | null;
  stock: number;
}

export interface Warehouse {
  id: string;
  code: string;
  name: string;
  address?: string | null;
  isActive: boolean;
}

/** Dòng hàng được chuẩn hóa từ response backend cho cả phiếu nhập và phiếu xuất. */
export interface VoucherLine {
  skuId: string;
  productName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface PurchaseReceipt {
  id: string;
  code: string;         // receiptNumber
  date: string;         // receivedAt
  total: number;
  createdBy: string;    // createdById
  warehouseId: string;
  warehouseName?: string;
  lines: VoucherLine[];
}

export interface SalesVoucher {
  id: string;
  code: string;
  date: string;
  dealerId: string;
  dealerName: string;
  total: number;
  status: string;
  paid: number;
  remaining: number;
  shipmentId?: string;
  shipmentStatus?: string;
  lines: VoucherLine[];
}

export interface CatalogProduct {
  id: string;
  code: string;
  name: string;
  categoryId?: string | null;
  isActive: boolean;
}

export interface CatalogUnit {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}

export interface CatalogCategory {
  id: string;
  code: string;
  name: string;
}
