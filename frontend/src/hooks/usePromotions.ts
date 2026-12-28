'use client';

import { useState, useEffect, useCallback } from 'react';
import ApiClient, { ApiPromosi } from '@/lib/api';

interface UsePromotionsOptions {
  includeInactive?: boolean;
}

interface UsePromotionsResult {
  promotions: ApiPromosi[];
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

export function usePromotions(options?: UsePromotionsOptions): UsePromotionsResult {
  const includeInactive = Boolean(options?.includeInactive);
  const [promotions, setPromotions] = useState<ApiPromosi[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await ApiClient.getPromosis(
        includeInactive ? { all: true } : undefined
      );
      if (response.success && Array.isArray(response.data)) {
        setPromotions(response.data);
      } else {
        setError(response.message || 'Gagal memuat daftar promosi dari server.');
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Tidak dapat terhubung ke server promosi.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [includeInactive]);

  useEffect(() => {
    reload();
  }, [reload]);

  return {
    promotions,
    loading,
    error,
    reload,
  };
}
