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
    queryFn: () => getPaged<CatalogProduct>('/products', { includeInactive: includeInactive ? 'true' : 'false', limit: 100 }),
  });

export const useCatalogUnits = (includeInactive = false) =>
  useQuery({
    queryKey: ['catalog-units', includeInactive],
    queryFn: () => getPaged<CatalogUnit>('/units', { includeInactive: includeInactive ? 'true' : 'false', limit: 100 }),
  });

export const useCategories = () =>
  useQuery({
    queryKey: ['categories'],
    staleTime: 5 * 60_000,
    queryFn: async () => (await api.get<CatalogCategory[]>('/categories', { includeInactive: 'false', limit: 100 })).data,
  });

export function useSaveTier(id?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; maxDebt: number; isActive?: boolean }) =>
      (id ? await api.patch<DealerTier>(`/dealer-tiers/${id}`, input) : await api.post<DealerTier>('/dealer-tiers', input)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dealer-tiers'] });
      qc.invalidateQueries({ queryKey: ['tiers'] });
    },
  });
}

export function useDeactivateTier(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => (await api.patch<DealerTier>(`/dealer-tiers/${id}`, { isActive: false })).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dealer-tiers'] });
      qc.invalidateQueries({ queryKey: ['tiers'] });
    },
  });
}

export function useSaveCatalogProduct(id?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { code: string; name: string; categoryId?: string }) =>
      (id ? await api.patch<CatalogProduct>(`/products/${id}`, input) : await api.post<CatalogProduct>('/products', input)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['catalog-products'] }),
  });
}

export function useToggleProductActive(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (isActive: boolean) => (await api.patch<CatalogProduct>(`/products/${id}`, { isActive })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['catalog-products'] }),
  });
}

export function useSaveCatalogUnit(id?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { code: string; name: string }) =>
      (id ? await api.patch<CatalogUnit>(`/units/${id}`, input) : await api.post<CatalogUnit>('/units', input)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['catalog-units'] }),
  });
}

export function useToggleUnitActive(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (isActive: boolean) => (await api.patch<CatalogUnit>(`/units/${id}`, { isActive })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['catalog-units'] }),
  });
}
