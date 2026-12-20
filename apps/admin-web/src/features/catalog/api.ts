import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, getPaged } from '@/lib/api/client';
import type { CatalogCategory, CatalogProduct, CatalogUnit, DealerTier } from '@/lib/api/types';

export const useDealerTiers = (includeInactive = false) =>
  useQuery({
    queryKey: ['dealer-tiers', includeInactive],
    staleTime: 60_000,
    queryFn: async () => (await api.get<DealerTier[]>('/dealer-tiers', { includeInactive: includeInactive ? 'true' : 'false', limit: 100 })).data,
  });

export const useCatalogProducts = (includeInactive = false) =>
  useQuery({
    queryKey: ['catalog-products', includeInactive],
    queryFn: async () => {
      const res = await getPaged<CatalogProduct>('/products', { limit: 100 });
      return includeInactive ? res : { ...res, items: res.items.filter((p) => p.isActive) };
    },
  });

export const useCatalogUnits = (includeInactive = false) =>
  useQuery({
    queryKey: ['catalog-units', includeInactive],
    queryFn: async () => {
      const res = await getPaged<CatalogUnit>('/units', { limit: 100 });
      return includeInactive ? res : { ...res, items: res.items.filter((u) => u.isActive) };
    },
  });

export const useCategories = () =>
  useQuery({
    queryKey: ['categories'],
    staleTime: 5 * 60_000,
    queryFn: async () => (await api.get<CatalogCategory[]>('/categories', { limit: 100 })).data,
  });

export function useSaveTier(id?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; maxDebt?: number; isActive?: boolean }) =>
      (id ? await api.patch<DealerTier>(`/dealer-tiers/${id}`, input) : await api.post<DealerTier>('/dealer-tiers', input)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dealer-tiers'] });
      qc.invalidateQueries({ queryKey: ['tiers'] });
      qc.invalidateQueries({ queryKey: ['rules'] });
    },
  });
}

export function useToggleTierActive(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (isActive: boolean) => (await api.patch<DealerTier>(`/dealer-tiers/${id}`, { isActive })).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dealer-tiers'] });
      qc.invalidateQueries({ queryKey: ['tiers'] });
      qc.invalidateQueries({ queryKey: ['rules'] });
    },
  });
}

export function useSaveCatalogProduct(id?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { code: string; name: string; categoryId: string; unit?: string }) => {
      const { unit, ...productBody } = input;
      if (id) {
        return (await api.patch<CatalogProduct>(`/products/${id}`, productBody)).data;
      }
      const created = (await api.post<CatalogProduct>('/products', productBody)).data;
      if (unit) {
        await api.post('/skus', { code: `SKU-${created.code}`, productId: created.id, unit });
      }
      return created;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['catalog-products'] });
      qc.invalidateQueries({ queryKey: ['fulfillment-products'] });
    },
  });
}

export function useToggleProductActive(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (isActive: boolean) => (await api.patch<CatalogProduct>(`/products/${id}`, { isActive })).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['catalog-products'] });
      qc.invalidateQueries({ queryKey: ['fulfillment-products'] });
    },
  });
}

export function useSaveCatalogUnit(id?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { code: string; name: string }) =>
      (id ? await api.patch<CatalogUnit>(`/units/${id}`, input) : await api.post<CatalogUnit>('/units', input)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['catalog-units'] });
      qc.invalidateQueries({ queryKey: ['fulfillment-products'] });
    },
  });
}

export function useToggleUnitActive(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (isActive: boolean) => (await api.patch<CatalogUnit>(`/units/${id}`, { isActive })).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['catalog-units'] });
      qc.invalidateQueries({ queryKey: ['fulfillment-products'] });
    },
  });
}
