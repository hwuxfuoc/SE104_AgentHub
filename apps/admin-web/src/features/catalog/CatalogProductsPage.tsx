import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { useAuth } from '@/auth/AuthContext';
import { can } from '@/auth/permissions';
import { Button } from '@/components/ui/Button';
import { Badge, Card, PageHeader } from '@/components/ui/Card';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Input, Select } from '@/components/ui/Fields';
import { Overlay } from '@/components/ui/Overlay';
import { useToast } from '@/components/ui/Toast';
import { errorMessage } from '@/lib/api/errors';
import type { CatalogProduct } from '@/lib/api/types';
import { useCatalogProducts, useCategories, useSaveCatalogProduct, useToggleProductActive } from './api';

export default function CatalogProductsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [includeInactive, setIncludeInactive] = useState(false);
  const [editing, setEditing] = useState<CatalogProduct | 'new' | null>(null);
  const { data, isLoading, error } = useCatalogProducts(includeInactive);
  const writable = can(user?.role, 'catalog.write');

  const columns: Column<CatalogProduct>[] = [
    { key: 'code', header: 'Mã', cell: (p) => <span className="font-mono text-xs font-semibold">{p.code}</span> },
    { key: 'name', header: 'Tên mặt hàng', cell: (p) => <span className="font-medium">{p.name}</span> },
    {
      key: 'status', header: 'Trạng thái',
      cell: (p) => <Badge tone={p.isActive ? 'success' : 'neutral'}>{p.isActive ? 'Hoạt động' : 'Vô hiệu'}</Badge>,
    },
    ...(writable ? [{
      key: 'actions' as const, header: '', align: 'right' as const,
      cell: (p: CatalogProduct) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button size="sm" variant="secondary" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(p)}>Sửa</Button>
          <ToggleActiveButton product={p} onError={(e) => toast.error(errorMessage(e))} />
        </div>
      ),
    }] : []),
  ];

  return (
    <>
      <PageHeader
        title="Mặt hàng"
        description="QĐ2 – Danh mục mặt hàng (sản phẩm). SKU và đơn giá quản lý riêng qua kho."
        actions={
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-muted">
              <input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} />
              Hiện vô hiệu
            </label>
            {writable && <Button icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>Thêm mặt hàng</Button>}
          </div>
        }
      />
      <Card>
        {error ? <p className="p-6 text-sm text-danger">{errorMessage(error)}</p> :
          <DataTable columns={columns} rows={data?.items} loading={isLoading} rowKey={(p) => p.id} emptyTitle="Chưa có mặt hàng" />}
      </Card>
      {editing !== null && <ProductForm product={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function ToggleActiveButton({ product, onError }: { product: CatalogProduct; onError: (e: unknown) => void }) {
  const toast = useToast();
  const toggle = useToggleProductActive(product.id);
  return (
    <Button size="sm" variant="secondary"
      loading={toggle.isPending}
      onClick={() => toggle.mutate(!product.isActive, {
        onSuccess: () => toast.success(product.isActive ? `Đã vô hiệu hóa "${product.name}"` : `Đã kích hoạt "${product.name}"`),
        onError,
      })}>
      {product.isActive ? 'Vô hiệu' : 'Kích hoạt'}
    </Button>
  );
}

function ProductForm({ product, onClose }: { product?: CatalogProduct; onClose: () => void }) {
  const toast = useToast();
  const save = useSaveCatalogProduct(product?.id);
  const { data: categories } = useCategories();
  const [code, setCode] = useState(product?.code ?? '');
  const [name, setName] = useState(product?.name ?? '');
  const [categoryId, setCategoryId] = useState(product?.categoryId ?? '');
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    setErr(null);
    if (!code.trim()) return setErr('Mã mặt hàng không được để trống.');
    if (!name.trim()) return setErr('Tên mặt hàng không được để trống.');
    try {
      await save.mutateAsync({ code: code.trim(), name: name.trim(), categoryId: categoryId || undefined });
      toast.success(product ? 'Đã cập nhật mặt hàng.' : 'Đã thêm mặt hàng mới.');
      onClose();
    } catch (e) {
      setErr(errorMessage(e));
    }
  };

  return (
    <Overlay
      open
      onClose={onClose}
      title={product ? `Sửa: ${product.name}` : 'Thêm mặt hàng'}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={save.isPending} onClick={submit}>Lưu</Button></>}
    >
      <div className="space-y-4">
        {err && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-danger">{err}</p>}
        <Input label="Mã mặt hàng" required value={code} onChange={(e) => setCode(e.target.value)} placeholder="VD: QD-001" />
        <Input label="Tên mặt hàng" required value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: Quạt đứng điện cơ" />
        <Select label="Danh mục" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">Không phân loại</option>
          {categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
      </div>
    </Overlay>
  );
}
