import { create } from 'zustand';
import type { AuthUser, ParentChildSummary, Role } from '@/types/api';

export type PortalHomeRoute = '/(owner)/(tabs)' | '/(portal)/(tabs)' | '/(teacher)/(tabs)';

export function isPortalRoleSupported(role: Role): boolean {
  return role === 'OWNER' || role === 'STUDENT' || role === 'PARENT' || role === 'TEACHER';
}

export function getPortalHomeRoute(role: Role): PortalHomeRoute {
  if (role === 'OWNER') return '/(owner)/(tabs)';
  if (role === 'TEACHER') return '/(teacher)/(tabs)';
  return '/(portal)/(tabs)';
}

export function resolveActiveChild(
  children: ParentChildSummary[],
  selectedChildId: string | null
): ParentChildSummary | null {
  if (children.length === 0) return null;
  if (selectedChildId) {
    const matched = children.find((c) => c.id === selectedChildId);
    if (matched) return matched;
  }
  return children.find((c) => c.enrollmentStatus === 'ACTIVE') ?? children[0] ?? null;
}

export type DateRangePreset = '7D' | '30D' | '90D' | 'THIS_MONTH';

interface AuthState {
  initialized: boolean;
  isAuthenticated: boolean;
  user: AuthUser | null;
  selectedBranchId: string | 'ALL';
  selectedChildId: string | null;
  datePreset: DateRangePreset;
  setSession: (user: AuthUser) => void;
  clearSession: () => void;
  setInitialized: (initialized: boolean) => void;
  setSelectedBranchId: (branchId: string | 'ALL') => void;
  setSelectedChildId: (childId: string | null) => void;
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
  selectedChildId: null,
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
      selectedBranchId: 'ALL',
      selectedChildId: null
    }),
  setInitialized: (initialized) => set({ initialized }),
  setSelectedBranchId: (selectedBranchId) => set({ selectedBranchId }),
  setSelectedChildId: (selectedChildId) => set({ selectedChildId }),
  setDatePreset: (datePreset) => set({ datePreset })
}));
