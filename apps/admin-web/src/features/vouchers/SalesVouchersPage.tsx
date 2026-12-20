import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle, Package, Plus, Truck } from 'lucide-react';
import { useAuth } from '@/auth/AuthContext';
import { Button } from '@/components/ui/Button';
import { Card, PageHeader } from '@/components/ui/Card';
import { DataTable, Pagination, type Column } from '@/components/ui/DataTable';
import { Input, Select } from '@/components/ui/Fields';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { Overlay } from '@/components/ui/Overlay';
import { useToast } from '@/components/ui/Toast';
import { errorMessage } from '@/lib/api/errors';
import type { SalesVoucher } from '@/lib/api/types';
import { dateInputToIso, formatDate, formatVnd, toDateInput } from '@/lib/format';
import { useDealerDebt, useDealers } from '@/features/dealers/api';
import { useApproveSalesOrder, useCreateSalesVoucher, useDeliverShipment, useDispatchShipment, useProducts, useSalesVouchers, useWarehouses } from './api';
import { LinesEditor, lineAmount, newLine, type LineDraft } from './LinesEditor';
import { VoucherDetail } from './VoucherDetail';

/** BM3 – Phiếu xuất hàng. Kiểm tra tồn kho và hạn mức nợ (QĐ3) ở backend. */
export default function SalesVouchersPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<SalesVoucher | null>(null);
  const [dealerId, setDealerId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [issueDate, setIssueDate] = useState(() => toDateInput());
  const [paidAmount, setPaidAmount] = useState<number | undefined>(0);
  const [lines, setLines] = useState<LineDraft[]>([newLine()]);
  const [formError, setFormError] = useState<string | null>(null);
  const { data, isLoading, error } = useSalesVouchers(page);
  const { data: products } = useProducts();
  const { data: warehouses } = useWarehouses();
  const { data: dealers } = useDealers({ limit: 100, sortBy: 'name', sortOrder: 'asc' });
  const { data: debt } = useDealerDebt(dealerId || undefined);
  const create = useCreateSalesVoucher();
  const approve = useApproveSalesOrder();
  const dispatch = useDispatchShipment();
  const deliver = useDeliverShipment();
  const writable = user?.role === 'ADMIN' || user?.role === 'SALES';
  const warehouseWritable = user?.role === 'ADMIN' || user?.role === 'WAREHOUSE';

  const total = useMemo(() => lines.reduce((s, l) => s + lineAmount(l, products ?? [], 'sales'), 0), [lines, products]);
  const newDebt = (debt?.currentDebt ?? 0) + total - (paidAmount ?? 0);
  const overLimit = !!debt && newDebt > debt.maxDebtAllowed;

  const open = (id = '') => {
    setDealerId(id);
    setWarehouseId('');
    setIssueDate(toDateInput());
    setPaidAmount(0);
    setLines([newLine()]);
    setFormError(null);
    setCreating(true);
  };

  useEffect(() => {
    if (params.get('new') && writable) {
      open(params.get('dealerId') ?? '');
      setParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async () => {
    setFormError(null);
    if (!dealerId) return setFormError('Vui lòng chọn đại lý.');
    if (!warehouseId) return setFormError('Vui lòng chọn kho xuất hàng.');
    if (!lines.every((l) => l.skuId && l.quantity && l.quantity > 0)) return setFormError('Mỗi dòng cần chọn mặt hàng và số lượng lớn hơn 0.');
    if (paidAmount === undefined || paidAmount < 0 || paidAmount > total) return setFormError('Số tiền trả ngay phải từ 0 đến tổng tiền phiếu.');
    try {
      const v = await create.mutateAsync({
        dealerId,
        warehouseId,
        paidAmount,
        issueDate: issueDate ? dateInputToIso(issueDate) : undefined,
        items: lines.map((l) => ({ skuId: l.skuId, quantity: l.quantity! })),
      });
      toast.success(`Lập phiếu xuất ${v.code} thành công · trạng thái: ${v.status}`);
      setCreating(false);
    } catch (e) {
      setFormError(errorMessage(e));
    }
  };

  const statusLabel: Record<string, string> = {
    PENDING_APPROVAL: 'Chờ duyệt',
    APPROVED: 'Đã duyệt',
    PROCESSING: 'Đang xử lý',
    SHIPPED: 'Đang giao',
    COMPLETED: 'Hoàn tất',
    CANCELLED: 'Đã hủy',
  };

  const columns: Column<SalesVoucher>[] = [
    { key: 'code', header: 'Số phiếu', cell: (v) => <span className="font-mono text-xs font-semibold">{v.code}</span> },
    { key: 'date', header: 'Ngày lập', cell: (v) => formatDate(v.date) },
    { key: 'dealer', header: 'Đại lý', cell: (v) => <span className="font-medium">{v.dealerName}</span> },
    { key: 'status', header: 'Trạng thái', cell: (v) => <span className="text-muted text-xs">{statusLabel[v.status] ?? v.status}</span> },
    { key: 'total', header: 'Tổng tiền', align: 'right', cell: (v) => <b className="tabular">{formatVnd(v.total)}</b> },
    { key: 'paid', header: 'Đã trả', align: 'right', cell: (v) => <span className="tabular text-success">{formatVnd(v.paid)}</span> },
    { key: 'remaining', header: 'Còn lại', align: 'right', cell: (v) => <b className="tabular">{formatVnd(v.remaining)}</b> },
    {
      key: 'actions', header: '', align: 'right',
      cell: (v) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {v.status === 'PENDING_APPROVAL' && writable && (
            <Button size="sm" variant="secondary" icon={<CheckCircle className="size-3.5" />}
              loading={approve.isPending && approve.variables === v.id}
              onClick={() => approve.mutate(v.id, {
                onSuccess: () => toast.success(`Đã duyệt phiếu xuất ${v.code}`),
                onError: (e) => toast.error(errorMessage(e)),
              })}>
              Duyệt đơn
            </Button>
          )}
          {v.status === 'APPROVED' && v.shipmentStatus === 'PREPARING' && warehouseWritable && (
            <Button size="sm" variant="secondary" icon={<Package className="size-3.5" />}
              loading={dispatch.isPending && dispatch.variables === v.shipmentId}
              onClick={() => v.shipmentId && dispatch.mutate(v.shipmentId, {
                onSuccess: () => toast.success(`Đã xuất kho cho phiếu ${v.code}`),
                onError: (e) => toast.error(errorMessage(e)),
              })}>
              Xuất kho
            </Button>
          )}
          {v.shipmentStatus === 'SHIPPED' && warehouseWritable && (
            <Button size="sm" variant="secondary" icon={<Truck className="size-3.5" />}
              loading={deliver.isPending && deliver.variables === v.shipmentId}
              onClick={() => v.shipmentId && deliver.mutate(v.shipmentId, {
                onSuccess: () => toast.success(`Đã giao hàng và lập hóa đơn cho phiếu ${v.code}`),
                onError: (e) => toast.error(errorMessage(e)),
              })}>
              Giao hàng
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Phiếu xuất hàng"
        description="BM3 – Phiếu xuất tạo yêu cầu chờ duyệt; số tiền trả ngay được ghi nhận khi giao hàng."
        actions={writable && <Button icon={<Plus className="size-4" />} onClick={() => open()}>Lập phiếu xuất</Button>}
      />
      <Card>
        {error ? <p className="p-6 text-sm text-danger">{errorMessage(error)}</p> : <DataTable columns={columns} rows={data?.items} loading={isLoading} rowKey={(v) => v.id} onRowClick={setSelected} emptyTitle="Chưa có phiếu xuất" />}
        <Pagination info={data?.pagination} onPage={setPage} />
      </Card>

      <Overlay
        open={creating}
        onClose={() => setCreating(false)}
        variant="drawer"
        width="max-w-3xl"
        title="Lập phiếu xuất hàng"
        description="Số lượng không vượt tồn kho; công nợ mới không vượt hạn mức (QĐ3)."
        footer={<><Button variant="secondary" onClick={() => setCreating(false)}>Hủy</Button><Button loading={create.isPending} onClick={submit}>Lưu phiếu xuất</Button></>}
      >
        <div className="space-y-5">
          {formError && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-danger">{formError}</p>}
          <Select label="Đại lý" required value={dealerId} onChange={(e) => setDealerId(e.target.value)}>
            <option value="">Chọn đại lý…</option>
            {dealers?.items.filter((d) => d.status === 'ACTIVE').map((d) => <option key={d.id} value={d.id}>{d.code} · {d.name}</option>)}
          </Select>
          <Select label="Kho xuất hàng" required value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
            <option value="">Chọn kho…</option>
            {warehouses?.filter((w) => w.isActive).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select>
          <Input type="date" label="Ngày lập phiếu" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
          <LinesEditor mode="sales" lines={lines} onChange={setLines} products={products ?? []} />
          <MoneyInput label="Số tiền trả ngay khi giao hàng" value={paidAmount} onValueChange={setPaidAmount} />
          {debt && (
            <div className="grid gap-4 rounded-xl bg-surface-2 p-4 sm:grid-cols-2">
              <div className="space-y-1 text-sm">
                <div className="flex justify-between"><span className="text-muted">Tổng tiền phiếu</span><b className="tabular">{formatVnd(total)}</b></div>
                <div className="flex justify-between"><span className="text-muted">Nợ hiện tại</span><span className="tabular">{formatVnd(debt.currentDebt)}</span></div>
                <div className="flex justify-between"><span className="text-muted">Nợ sau phiếu</span><b className={`tabular ${overLimit ? 'text-danger' : ''}`}>{formatVnd(newDebt)}</b></div>
                <div className="flex justify-between"><span className="text-muted">Hạn mức</span><span className="tabular">{formatVnd(debt.maxDebtAllowed)}</span></div>
              </div>
            </div>
          )}
          {overLimit && <p className="rounded-xl bg-warning-soft px-3 py-2.5 text-sm text-warning">Công nợ dự kiến vượt hạn mức — hệ thống sẽ từ chối khi duyệt (QĐ3).</p>}
        </div>
      </Overlay>

      {selected && (
        <VoucherDetail
          title={`Phiếu xuất ${selected.code}`}
          subtitle={`${selected.dealerName} · ${formatDate(selected.date)} · ${selected.status}`}
          lines={selected.lines}
          summary={[['Tổng tiền', selected.total], ['Đã trả', selected.paid], ['Còn lại', selected.remaining]]}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}
