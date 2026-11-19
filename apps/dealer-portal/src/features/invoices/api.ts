import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getPaged } from '@/lib/api/client';
import type { Invoice, InvoiceStatus } from '@/lib/api/types';

type InvoiceResponse = Invoice & {
  salesOrder?: { orderNumber: string } | null;
};

export const useInvoices = (status: InvoiceStatus | '') =>
  useQuery({
    queryKey: ['invoices', 'dealer-portal', status],
    queryFn: async () => {
      const result = await getPaged<InvoiceResponse>('/invoices', {
        status: status || undefined,
        page: 1,
        limit: 100,
      });
      return {
        ...result,
        items: result.items.map((invoice) => ({
          ...invoice,
          orderNumber: invoice.orderNumber ?? invoice.salesOrder?.orderNumber,
        })),
      };
    },
    placeholderData: keepPreviousData,
  });
