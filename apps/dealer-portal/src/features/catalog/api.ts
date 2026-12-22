import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import type { Category, Pricing, Product, Promotion, Sku } from '@/lib/api/types';

type CatalogSku = Sku & {
  productName?: string;
  category?: string;
  exportPrice?: number | null;
  price?: { exportPrice?: number } | null;
};

export interface CatalogItem {
  id: string;
  code: string;
  productName: string;
  category: string;
  unit: string;
  exportPrice: number | null;
}

export function useCatalog() {
  return useQuery({
    queryKey: ['catalog'],
    queryFn: async () => {
      const [skus, products, categories, pricing, promotions] = await Promise.all([
        api.get<CatalogSku[]>('/skus', { limit: 100 }),
        api.get<Product[]>('/products', { limit: 100 }),
        api.get<Category[]>('/categories', { limit: 100 }),
        api.get<Pricing[]>('/pricing', { limit: 100, activeOnly: true }),
        api.get<Promotion[]>('/promotions', { limit: 100 }),
      ]);

      const productById = new Map(products.data.map((product) => [product.id, product]));
      const categoryById = new Map(categories.data.map((category) => [category.id, category]));
      const priceBySku = new Map(pricing.data.map((price) => [price.skuId, price.exportPrice]));
      return {
        items: skus.data.map((sku) => {
          const product = sku.product ?? productById.get(sku.productId ?? '');
          const category = product?.category ?? categoryById.get(product?.categoryId ?? '');
          return {
            id: sku.id,
            code: sku.code,
            productName: product?.name ?? sku.productName ?? sku.code,
            category: category?.name ?? sku.category ?? '',
            unit: sku.unit,
            exportPrice: priceBySku.get(sku.id) ?? sku.price?.exportPrice ?? sku.exportPrice ?? null,
          };
        }),
        promotions: promotions.data,
      };
    },
  });
}
