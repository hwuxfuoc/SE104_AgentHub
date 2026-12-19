import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { useAuth } from '@/auth/AuthContext';
import { can } from '@/auth/permissions';
import { Button } from '@/components/ui/Button';
import { Badge, Card, PageHeader } from '@/components/ui/Card';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { Input } from '@/components/ui/Fields';
import { Overlay } from '@/components/ui/Overlay';
import { useToast } from '@/components/ui/Toast';
import { errorMessage } from '@/lib/api/errors';
import type { CatalogUnit } from '@/lib/api/types';
import { useCatalogUnits, useSaveCatalogUnit, useToggleUnitActive } from './api';

export default function UnitsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [includeInactive, setIncludeInactive] = useState(false);
  const [editing, setEditing] = useState<CatalogUnit | 'new' | null>(null);
  const { data, isLoading, error } = useCatalogUnits(includeInactive);
  const writable = can(user?.role, 'catalog.write');

  const columns: Column<CatalogUnit>[] = [
    { key: 'code', header: 'Mã', cell: (u) => <span className="font-mono text-xs font-semibold">{u.code}</span> },
    { key: 'name', header: 'Tên đơn vị tính', cell: (u) => <span className="font-medium">{u.name}</span> },
    {
      key: 'status', header: 'Trạng thái',
      cell: (u) => <Badge tone={u.isActive ? 'success' : 'neutral'}>{u.isActive ? 'Hoạt động' : 'Vô hiệu'}</Badge>,
    },
    ...(writable ? [{
      key: 'actions' as const, header: '', align: 'right' as const,
      cell: (u: CatalogUnit) => (
        <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button size="sm" variant="secondary" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(u)}>Sửa</Button>
          <ToggleActiveButton unit={u} onError={(e) => toast.error(errorMessage(e))} />
        </div>
      ),
    }] : []),
  ];

  return (
    <>
      <PageHeader
        title="Đơn vị tính"
        description="QĐ2 – Danh mục đơn vị tính (Cái, Hộp, Thùng, …)."
        actions={
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-muted">
              <input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} />
              Hiện vô hiệu
            </label>
            {writable && <Button icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>Thêm đơn vị</Button>}
          </div>
        }
      />
      <Card>
        {error ? <p className="p-6 text-sm text-danger">{errorMessage(error)}</p> :
          <DataTable columns={columns} rows={data?.items} loading={isLoading} rowKey={(u) => u.id} emptyTitle="Chưa có đơn vị tính" />}
      </Card>
      {editing !== null && <UnitForm unit={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function ToggleActiveButton({ unit, onError }: { unit: CatalogUnit; onError: (e: unknown) => void }) {
  const toast = useToast();
  const toggle = useToggleUnitActive(unit.id);
  return (
    <Button size="sm" variant="secondary"
      loading={toggle.isPending}
      onClick={() => toggle.mutate(!unit.isActive, {
        onSuccess: () => toast.success(unit.isActive ? `Đã vô hiệu hóa "${unit.name}"` : `Đã kích hoạt "${unit.name}"`),
        onError,
      })}>
      {unit.isActive ? 'Vô hiệu' : 'Kích hoạt'}
    </Button>
  );
}

function UnitForm({ unit, onClose }: { unit?: CatalogUnit; onClose: () => void }) {
  const toast = useToast();
  const save = useSaveCatalogUnit(unit?.id);
  const [code, setCode] = useState(unit?.code ?? '');
  const [name, setName] = useState(unit?.name ?? '');
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    setErr(null);
    if (!code.trim()) return setErr('Mã đơn vị không được để trống.');
    if (!name.trim()) return setErr('Tên đơn vị không được để trống.');
    try {
      await save.mutateAsync({ code: code.trim(), name: name.trim() });
      toast.success(unit ? 'Đã cập nhật đơn vị tính.' : 'Đã thêm đơn vị tính mới.');
      onClose();
    } catch (e) {
      setErr(errorMessage(e));
    }
  };

  return (
    <Overlay
      open
      onClose={onClose}
      title={unit ? `Sửa: ${unit.name}` : 'Thêm đơn vị tính'}
      footer={<><Button variant="secondary" onClick={onClose}>Hủy</Button><Button loading={save.isPending} onClick={submit}>Lưu</Button></>}
    >
      <div className="space-y-4">
        {err && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2.5 text-sm text-danger">{err}</p>}
        <Input label="Mã đơn vị" required value={code} onChange={(e) => setCode(e.target.value)} placeholder="VD: CAI, HOP, THUNG" />
        <Input label="Tên đơn vị tính" required value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: Cái, Hộp, Thùng" />
      </div>
    </Overlay>
  );
}
