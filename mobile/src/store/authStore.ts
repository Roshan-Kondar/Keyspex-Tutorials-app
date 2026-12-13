import { create } from 'zustand';
import type { AuthUser } from '@/types/api';

export type DateRangePreset = '7D' | '30D' | '90D' | 'THIS_MONTH';

interface AuthState {
  initialized: boolean;
  isAuthenticated: boolean;
  user: AuthUser | null;
  selectedBranchId: string | 'ALL';
  datePreset: DateRangePreset;
  setSession: (user: AuthUser) => void;
  clearSession: () => void;
  setInitialized: (initialized: boolean) => void;
  setSelectedBranchId: (branchId: string | 'ALL') => void;
  setDatePreset: (preset: DateRangePreset) => void;
}

/**
 * Holds lightweight session identity and active UI filter state only.
 * Server collections and entities live in TanStack Query, never duplicated here.
 */
export const useAuthStore = create<AuthState>((set) => ({
  initialized: false,
  isAuthenticated: false,
  user: null,
  selectedBranchId: 'ALL',
  datePreset: '30D',
  setSession: (user) =>
    set({
      initialized: true,
      isAuthenticated: true,
      user
    }),
  clearSession: () =>
    set({
      initialized: true,
      isAuthenticated: false,
      user: null,
      selectedBranchId: 'ALL'
    }),
  setInitialized: (initialized) => set({ initialized }),
  setSelectedBranchId: (selectedBranchId) => set({ selectedBranchId }),
  setDatePreset: (datePreset) => set({ datePreset })
}));
