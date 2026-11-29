import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/auth/AuthContext';
import { Card, CardHeader, PageHeader, Badge } from '@/components/ui/Card';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { formatDate, formatVnd } from '@/lib/format';
import { api, getPaged } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import type { DebtLedgerEntry, LedgerType } from '@/lib/api/types';

interface DebtSummary {
  currentDebt: number;
  maxDebtAllowed: number;
  remainingCredit: number;
  isDebtExceeded: boolean;
  lastPaymentDate?: string | null;
  lastPaymentAmount?: number | null;
}

const TYPE_LABEL: Record<LedgerType, string> = {
  INVOICE:    'Hóa đơn',
  PAYMENT:    'Thu tiền',
  RETURN:     'Trả hàng',
  ADJUSTMENT: 'Điều chỉnh',
};
const TYPE_TONE: Record<LedgerType, 'danger' | 'success' | 'brand' | 'neutral'> = {
  INVOICE:    'danger',
  PAYMENT:    'success',
  RETURN:     'brand',
  ADJUSTMENT: 'neutral',
};

const columns: Column<DebtLedgerEntry>[] = [
  { key: 'date',    header: 'Ngày',         cell: (l) => formatDate(l.createdAt) },
  { key: 'type',    header: 'Loại phát sinh', cell: (l) => <Badge tone={TYPE_TONE[l.transactionType]}>{TYPE_LABEL[l.transactionType]}</Badge> },
  { key: 'ref',     header: 'Chứng từ',     cell: (l) => <span className="font-mono text-xs text-muted">{l.referenceCode ?? '—'}</span> },
  { key: 'debit',   header: 'Tăng nợ (+)',  align: 'right', cell: (l) => l.debitAmount > 0 ? <span className="tabular font-medium text-danger">+{formatVnd(l.debitAmount)}</span> : <span className="text-muted">—</span> },
  { key: 'credit',  header: 'Giảm nợ (−)',  align: 'right', cell: (l) => l.creditAmount > 0 ? <span className="tabular font-medium text-success">−{formatVnd(l.creditAmount)}</span> : <span className="text-muted">—</span> },
  { key: 'balance', header: 'Số dư',        align: 'right', cell: (l) => <span className="tabular font-semibold">{formatVnd(l.currentBalance)}</span> },
];

export default function DebtPage() {
  const { user } = useAuth();
  const dealerId = user?.dealerId;
  const summary = useQuery({
    queryKey: ['dealer-debt', dealerId],
    enabled: !!dealerId,
    queryFn: async () => (await api.get<DebtSummary>(`/dealers/${dealerId}/debt`)).data,
  });
  const ledger = useQuery({
    queryKey: ['dealer-debt-ledger', dealerId],
    enabled: !!dealerId,
    queryFn: () => getPaged<DebtLedgerEntry>(`/dealers/${dealerId}/debt-ledger`, { page: 1, limit: 100 }),
  });
  const data = summary.data;
  const debtRatio = data && data.maxDebtAllowed > 0 ? data.currentDebt / data.maxDebtAllowed : 0;
  const error = summary.error ?? ledger.error;

  return (
    <>
      <PageHeader title="Công nợ" description="Tổng quan công nợ và lịch sử phát sinh (BM5)." />
      {error && <p role="alert" className="mb-4 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{errorMessage(error)}</p>}
      {!dealerId && <p role="alert" className="mb-4 text-sm text-danger">Tài khoản chưa được liên kết với hồ sơ đại lý.</p>}

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <p className="text-xs text-muted">Nợ hiện tại</p>
          <p className="mt-1 text-2xl font-bold tabular text-danger">{data ? formatVnd(data.currentDebt) : '—'}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted">Hạn mức còn lại</p>
          <p className="mt-1 text-2xl font-bold tabular text-success">{data ? formatVnd(data.remainingCredit) : '—'}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-muted">Hạn mức tối đa</p>
          <p className="mt-1 text-2xl font-bold tabular">{data ? formatVnd(data.maxDebtAllowed) : '—'}</p>
          <p className="mt-0.5 text-xs text-muted">theo QĐ3</p>
        </Card>
      </div>

      <Card className="mb-5 p-5">
        <div className="mb-2 flex items-center justify-between text-sm">
          <span className="text-muted">Mức sử dụng hạn mức</span>
          <span className="font-medium">{data ? `${Math.round(debtRatio * 100)}%` : '—'}</span>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-surface-2">
          <div
            className={`h-full rounded-full transition-all ${debtRatio >= 0.9 ? 'bg-danger' : debtRatio >= 0.7 ? 'bg-warning' : 'bg-brand'}`}
            style={{ width: `${Math.min(100, debtRatio * 100)}%` }}
          />
        </div>
        {data?.lastPaymentDate && (
          <p className="mt-3 text-xs text-muted">
            Lần thanh toán gần nhất: <span className="font-medium text-ink">{formatVnd(data.lastPaymentAmount ?? 0)}</span> ngày {formatDate(data.lastPaymentDate)}
          </p>
        )}
      </Card>

      <Card>
        <CardHeader title="Lịch sử phát sinh công nợ" description="Các giao dịch làm thay đổi số dư công nợ." />
        <DataTable
          columns={columns}
          rows={ledger.data?.items ?? []}
          loading={summary.isLoading || ledger.isLoading}
          rowKey={(l) => l.id}
          emptyTitle="Chưa có phát sinh"
        />
      </Card>
    </>
  );
}
