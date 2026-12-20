import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '@/auth/AuthContext';
import { Button } from '@/components/ui/Button';
import { Card, PageHeader } from '@/components/ui/Card';
import { DataTable, Pagination, type Column } from '@/components/ui/DataTable';
import { Input, Select } from '@/components/ui/Fields';
import { Overlay } from '@/components/ui/Overlay';
import { useToast } from '@/components/ui/Toast';
import { errorMessage } from '@/lib/api/errors';
import type { PurchaseReceipt } from '@/lib/api/types';
import { dateInputToIso, formatDate, formatVnd, toDateInput } from '@/lib/format';
import { useCreatePurchaseReceipt, useProducts, usePurchaseReceipts, useWarehouses } from './api';
import { LinesEditor, newLine, type LineDraft } from './LinesEditor';
import { VoucherDetail } from './VoucherDetail';

/** BM2 – Phiếu nhập hàng. */
export default function PurchaseReceiptsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<PurchaseReceipt | null>(null);
  const [warehouseId, setWarehouseId] = useState('');
  const [receivedAt, setReceivedAt] = useState(() => toDateInput());
  const [lines, setLines] = useState<LineDraft[]>([newLine()]);
  const [formError, setFormError] = useState<string | null>(null);
  const { data, isLoading, error } = usePurchaseReceipts(page);
  const { data: products } = useProducts();
  const { data: warehouses } = useWarehouses();
  const create = useCreatePurchaseReceipt();
  const writable = user?.role === 'ADMIN' || user?.role === 'WAREHOUSE';

  const open = () => {
    setWarehouseId('');
    setReceivedAt(toDateInput());
    setLines([newLine()]);
    setFormError(null);
    setCreating(true);
  };

  const submit = async () => {
    setFormError(null);
    if (!warehouseId) return setFormError('Vui lòng chọn kho nhận hàng.');
    const valid = lines.every((l) => l.skuId && l.quantity && l.quantity > 0 && l.unitPrice && l.unitPrice > 0);
    if (!valid) return setFormError('Mỗi dòng cần chọn mặt hàng, số lượng và đơn giá nhập lớn hơn 0.');
    try {
      const r = await create.mutateAsync({
        warehouseId,
        receivedAt: receivedAt ? dateInputToIso(receivedAt) : undefined,
        lines: lines.map((l) => ({ skuId: l.skuId, quantity: l.quantity!, unitCost: l.unitPrice! })),
      });
      toast.success(`Lập phiếu nhập ${r.code} thành công · tồn kho đã được cộng thêm`);
      setCreating(false);
    } catch (e) {
      setFormError(errorMessage(e));
    }
  };

  const columns: Column<PurchaseReceipt>[] = [
    { key: 'code', header: 'Số phiếu', cell: (r) => <span className="font-mono text-xs font-semibold">{r.code}</span> },
    { key: 'date', header: 'Ngày nhập', cell: (r) => formatDate(r.date) },
    { key: 'warehouse', header: 'Kho', cell: (r) => <span className="text-muted">{r.warehouseName ?? r.warehouseId}</span> },
    { key: 'lines', header: 'Mặt hàng', cell: (r) => <span className="text-muted">{r.lines.map((l) => l.productName).join(', ')}</span> },
    { key: 'total', header: 'Tổng tiền', align: 'right', cell: (r) => <b className="tabular">{formatVnd(r.total)}</b> },
  ];

  return (
    <>
      <PageHeader
        title="Phiếu nhập hàng"
        description="BM2 – Nhập hàng làm tăng tồn kho và cập nhật đơn giá nhập mới nhất (cơ sở tính giá xuất)."
        actions={writable && <Button icon={<Plus className="size-4" />} onClick={open}>Lập phiếu nhập</Button>}
      />
      <Card>
        {error ? <p className="p-6 text-sm text-danger">{errorMessage(error)}</p> : <DataTable columns={columns} rows={data?.items} loading={isLoading} rowKey={(r) => r.id} onRowClick={setSelected} emptyTitle="Chưa có phiếu nhập" emptyDescription="Lập phiếu nhập đầu tiên để cộng tồn kho." />}
        <Pagination info={data?.pagination} onPage={setPage} />
      </Card>

      <Overlay
        open={creating}
        onClose={() => setCreating(false)}
        variant="drawer"
        width="max-w-3xl"
        title="Lập phiếu nhập hàng"
        description="Số phiếu tự sinh (PN + timestamp), ngày lập mặc định là hôm nay."
        footer={<><Button variant="secondary" onClick={() => setCreating(false)}>Hủy</Button><Button loading={create.isPending} onClick={submit}>Lưu phiếu nhập</Button></>}
      >
        {formError && <p role="alert" className="mb-4 rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-danger">{formError}</p>}
        <div className="mb-4 space-y-4">
          <Select label="Kho nhận hàng" required value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
            <option value="">Chọn kho…</option>
            {warehouses?.filter((w) => w.isActive).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select>
          <Input type="date" label="Ngày lập phiếu" value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} />
        </div>
        <LinesEditor mode="purchase" lines={lines} onChange={setLines} products={products ?? []} />
      </Overlay>

      {selected && (
        <VoucherDetail
          title={`Phiếu nhập ${selected.code}`}
          subtitle={`${selected.warehouseName ?? 'Kho'} · ${formatDate(selected.date)}`}
          lines={selected.lines}
          summary={[['Tổng tiền', selected.total]]}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}
