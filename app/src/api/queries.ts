import { useQuery } from '@tanstack/react-query';
import * as api from './endpoints';
import type { CategoryId, OrderStatus } from './types';

export const queryKeys = {
  palettes: ['palettes'] as const,
  filaments: ['filaments'] as const,
  builder: ['builder'] as const,
  registry: (k: string) => ['admin', 'registry', k] as const,
  products: (p: { category?: CategoryId; q?: string; profession?: string }) => ['products', p] as const,
  professions: ['professions'] as const,
  product: (slug: string) => ['product', slug] as const,
  order: (id: string) => ['order', id] as const,
  adminOrders: (status?: OrderStatus) => ['admin', 'orders', status ?? 'todos'] as const,
  batches: ['admin', 'batches'] as const,
};

export const useFilaments = () =>
  useQuery({ queryKey: queryKeys.filaments, queryFn: ({ signal }) => api.getFilaments(signal), staleTime: 60_000 });

export const usePalettes = () =>
  useQuery({ queryKey: queryKeys.palettes, queryFn: ({ signal }) => api.getPalettes(signal), staleTime: 60_000 });

export const useBuilderOptions = () =>
  useQuery({ queryKey: queryKeys.builder, queryFn: ({ signal }) => api.getBuilderOptions(signal), staleTime: 60_000 });

export const useProfessions = () =>
  useQuery({ queryKey: queryKeys.professions, queryFn: ({ signal }) => api.getProfessions(signal), staleTime: 60_000 });

export const useProducts = (p: { category?: CategoryId; q?: string; profession?: string } = {}) =>
  useQuery({ queryKey: queryKeys.products(p), queryFn: ({ signal }) => api.getProducts(p, signal) });

export const useProduct = (slug: string) =>
  useQuery({ queryKey: queryKeys.product(slug), queryFn: ({ signal }) => api.getProduct(slug, signal) });

export const useOrder = (id: string) =>
  useQuery({ queryKey: queryKeys.order(id), queryFn: ({ signal }) => api.getOrder(id, signal) });

export const useAdminOrders = (status?: OrderStatus) =>
  useQuery({ queryKey: queryKeys.adminOrders(status), queryFn: ({ signal }) => api.getAdminOrders(status, signal) });

export const useProductionBatches = () =>
  useQuery({ queryKey: queryKeys.batches, queryFn: ({ signal }) => api.getProductionBatches(signal) });

export const usePublicQueue = () =>
  useQuery({ queryKey: ['queue', 'public'], queryFn: ({ signal }) => api.getPublicQueue(signal), refetchInterval: 60_000, staleTime: 30_000 });

export const useKits = () => useQuery({ queryKey: ['kits'], queryFn: ({ signal }) => api.getKits(signal), staleTime: 60_000 });
