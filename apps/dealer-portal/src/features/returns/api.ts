import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, getPaged } from '@/lib/api/client';
import type { ReturnRequest, ReturnStatus } from '@/lib/api/types';

type ReturnResponse = ReturnRequest & {
  salesOrder?: { orderNumber: string } | null;
};

export const useReturns = () =>
  useQuery({
    queryKey: ['returns'],
    queryFn: async () => {
      const result = await getPaged<ReturnResponse>('/returns', { page: 1, limit: 100 });
      return result.items.map((item) => ({
        ...item,
        orderNumber: item.orderNumber ?? item.salesOrder?.orderNumber ?? '',
        status: (item.status === 'RECEIVED' ? 'COMPLETED' : item.status) as ReturnStatus,
      }));
    },
  });

export function useCreateReturn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      salesOrderId: string;
      reason: string;
      items: Array<{ orderItemId: string; quantity: number }>;
    }) => (await api.post<ReturnRequest>('/returns', input)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['returns'] }),
  });
}
