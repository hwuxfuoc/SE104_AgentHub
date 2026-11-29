import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, getPaged } from '@/lib/api/client';
import type { SalesOrder, Warehouse } from '@/lib/api/types';

export const useSalesOrders = (status = '') =>
  useQuery({
    queryKey: ['sales-orders', status],
    queryFn: () => getPaged<SalesOrder>('/sales-orders', { status: status || undefined, page: 1, limit: 100 }),
    placeholderData: keepPreviousData,
  });

export const useSalesOrder = (id: string | undefined) =>
  useQuery({
    queryKey: ['sales-orders', 'detail', id],
    enabled: !!id,
    queryFn: async () => (await api.get<SalesOrder>(`/sales-orders/${id}`)).data,
  });

export const useWarehouses = () =>
  useQuery({
    queryKey: ['warehouses'],
    queryFn: async () => (await api.get<Warehouse[]>('/warehouses')).data,
    staleTime: 5 * 60_000,
  });

export function useCreateSalesOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      dealerId: string;
      warehouseId: string;
      notes?: string;
      items: Array<{ skuId: string; quantity: number }>;
    }) => (await api.post<SalesOrder>('/sales-orders', input)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['sales-orders'] }),
  });
}
