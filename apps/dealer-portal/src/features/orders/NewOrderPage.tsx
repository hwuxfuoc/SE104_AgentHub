import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { Card, CardHeader, PageHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Select, Textarea } from '@/components/ui/Fields';
import { formatVnd } from '@/lib/format';
import { useAuth } from '@/auth/AuthContext';
import { errorMessage } from '@/lib/api/errors';
import { useCatalog } from '@/features/catalog/api';
import { useCreateSalesOrder, useWarehouses } from './api';

interface LineItem {
  skuId: string;
  quantity: number;
}

export default function NewOrderPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const catalog = useCatalog();
  const warehouses = useWarehouses();
  const createOrder = useCreateSalesOrder();
  const [lines, setLines]   = useState<LineItem[]>([{ skuId: '', quantity: 1 }]);
  const [notes, setNotes]   = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const skus = catalog.data?.items ?? [];
  const selectedWarehouseId = warehouseId || warehouses.data?.[0]?.id || '';

  const addLine = () => setLines((l) => [...l, { skuId: '', quantity: 1 }]);
  const removeLine = (i: number) => setLines((l) => l.filter((_, idx) => idx !== i));
  const setSkuId   = (i: number, skuId: string) => setLines((l) => l.map((x, idx) => idx === i ? { ...x, skuId } : x));
  const setQty     = (i: number, qty: number)   => setLines((l) => l.map((x, idx) => idx === i ? { ...x, quantity: Math.max(1, qty) } : x));

  const total = lines.reduce((sum, ln) => {
    const sku = skus.find((s) => s.id === ln.skuId);
    return sum + (sku && sku.exportPrice !== null ? sku.exportPrice * ln.quantity : 0);
  }, 0);

  const selectedLines = lines.filter((l) => l.skuId);
  const hasUnpriced = selectedLines.some((l) => {
    const sku = skus.find((s) => s.id === l.skuId);
    return !sku || sku.exportPrice === null;
  });
  const canSubmit = !!user?.dealerId && !!selectedWarehouseId && selectedLines.length > 0 && !hasUnpriced;

  const handleSubmit = () => {
    if (!user?.dealerId || !selectedWarehouseId) return;
    createOrder.mutate({
      dealerId: user.dealerId,
      warehouseId: selectedWarehouseId,
      notes: notes.trim() || undefined,
      items: lines.filter((line) => line.skuId).map(({ skuId, quantity }) => ({ skuId, quantity })),
    }, { onSuccess: () => navigate('/orders') });
  };

  return (
    <>
      <PageHeader title="Đặt hàng mới" description="Chọn sản phẩm và số lượng để tạo đơn hàng." />

      {(catalog.error || warehouses.error || createOrder.error) && (
        <p role="alert" className="mb-4 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
          {errorMessage(createOrder.error ?? catalog.error ?? warehouses.error)}
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_280px]">
        <Card>
          <CardHeader title="Danh sách sản phẩm" />
          <div className="p-5 space-y-3">
            <Select label="Kho giao hàng" required value={selectedWarehouseId} onChange={(e) => setWarehouseId(e.target.value)}>
              <option value="">— Chọn kho —</option>
              {(warehouses.data ?? []).map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>
              ))}
            </Select>
            {catalog.isLoading && <p className="text-sm text-muted">Đang tải danh mục sản phẩm…</p>}
            {lines.map((ln, i) => {
              const sku = skus.find((s) => s.id === ln.skuId);
              return (
                <div key={i} className="grid grid-cols-[1fr_auto_auto_auto] items-end gap-3">
                  <Select
                    label={i === 0 ? 'Sản phẩm' : undefined}
                    value={ln.skuId}
                    onChange={(e) => setSkuId(i, e.target.value)}
                  >
                    <option value="">— Chọn sản phẩm —</option>
                    {skus.map((s) => (
                      <option key={s.id} value={s.id} disabled={s.exportPrice === null}>
                        {s.productName} ({s.unit}){s.exportPrice === null ? ' · Chưa có giá' : ''}
                      </option>
                    ))}
                  </Select>

                  <div className="flex flex-col">
                    {i === 0 && <label className="mb-1.5 block text-xs font-medium text-muted">Số lượng</label>}
                    <div className="flex h-10 items-center rounded-xl border border-line bg-surface">
                      <button type="button" onClick={() => setQty(i, ln.quantity - 1)} className="cursor-pointer px-2 text-muted hover:text-ink">
                        <Minus className="size-3.5" />
                      </button>
                      <span className="min-w-[2.5rem] text-center text-sm tabular">{ln.quantity}</span>
                      <button type="button" onClick={() => setQty(i, ln.quantity + 1)} className="cursor-pointer px-2 text-muted hover:text-ink">
                        <Plus className="size-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="pb-0.5 text-right">
                    {i === 0 && <p className="mb-1.5 text-xs font-medium text-muted">Thành tiền</p>}
                    <p className="text-sm font-medium tabular">
                      {sku ? (sku.exportPrice !== null ? formatVnd(sku.exportPrice * ln.quantity) : 'Chưa có giá') : '—'}
                    </p>
                  </div>

                  <div className={i === 0 ? 'pt-5' : ''}>
                    <button
                      type="button"
                      onClick={() => removeLine(i)}
                      disabled={lines.length === 1}
                      className="cursor-pointer rounded-lg p-2.5 text-muted hover:bg-danger-soft hover:text-danger disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
              );
            })}

            <Button variant="secondary" icon={<Plus className="size-4" />} onClick={addLine} className="w-full mt-2">
              Thêm sản phẩm
            </Button>
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Ghi chú" />
            <div className="p-5">
              <Textarea
                placeholder="Ghi chú đặc biệt cho đơn hàng (không bắt buộc)…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={4}
              />
            </div>
          </Card>

          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between border-b border-line pb-4">
              <span className="text-sm text-muted">Tổng tiền tạm tính</span>
              <span className="text-xl font-bold tabular">{formatVnd(total)}</span>
            </div>
            <p className="mb-4 text-xs text-muted">
              Giá xuất tính theo bảng giá hiện hành. Đơn hàng cần được phê duyệt trước khi giao.
            </p>
            <div className="flex flex-col gap-2">
              <Button loading={createOrder.isPending} disabled={!canSubmit || catalog.isLoading || warehouses.isLoading} onClick={handleSubmit} className="w-full">
                Gửi đơn hàng
              </Button>
              <Button variant="secondary" onClick={() => navigate('/orders')} className="w-full">
                Hủy
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
