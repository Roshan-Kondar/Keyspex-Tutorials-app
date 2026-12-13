import { describe, expect, it } from 'vitest';
import { useAuthStore } from '../src/store/authStore';
import { Brand, Palette } from '../src/theme/tokens';
import {
  formatDateShort,
  formatInrFromPaise,
  getDateRangeFromPreset,
  rupeesInputToPaise
} from '../src/utils/format';

describe('Mobile Core — Theme, Formatting & Session State', () => {
  it('enforces Keyspex Tutorials brand identity and Blue/White/Orange palette tokens', () => {
    expect(Brand.name).toBe('Keyspex Tutorials');
    expect(Palette.primaryBlue).toBe('#1769D2');
    expect(Palette.deepBlue).toBe('#124A9C');
    expect(Palette.orange).toBe('#FF9638');
    expect(Palette.white).toBe('#FFFFFF');
  });

  it('converts rupee strings to exact integer paise without floating-point drift', () => {
    expect(rupeesInputToPaise('1500')).toBe(150000);
    expect(rupeesInputToPaise('1,250.50')).toBe(125050);
    expect(rupeesInputToPaise('₹99.99')).toBe(9999);
    expect(rupeesInputToPaise('0.05')).toBe(5);
    expect(rupeesInputToPaise('-100')).toBeNull();
    expect(rupeesInputToPaise('12.345')).toBeNull();
    expect(rupeesInputToPaise('abc')).toBeNull();
  });

  it('formats paise into INR strings and resolves date presets deterministically', () => {
    expect(formatInrFromPaise(150000)).toContain('1,500');
    expect(formatInrFromPaise(12550)).toContain('125.50');
    expect(formatDateShort(null)).toBe('—');

    const range7 = getDateRangeFromPreset('7D');
    const diffMs = new Date(range7.toDate).getTime() - new Date(range7.fromDate).getTime();
    expect(diffMs).toBeGreaterThan(5 * 24 * 60 * 60 * 1000);
    expect(range7.label).toBe('Last 7 days');
  });

  it('manages Owner session and active branch/date filters in Zustand store', () => {
    const store = useAuthStore.getState();
    store.clearSession();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);

    store.setSession({
      id: 'u1',
      name: 'Owner Name',
      email: 'owner@keyspex.local',
      role: 'OWNER',
      instituteId: 'inst1',
      instituteName: 'Keyspex Tutorials',
      currency: 'INR',
      mustChangePassword: false
    });
    store.setSelectedBranchId('branch-1');
    store.setDatePreset('90D');

    const updated = useAuthStore.getState();
    expect(updated.isAuthenticated).toBe(true);
    expect(updated.user?.role).toBe('OWNER');
    expect(updated.selectedBranchId).toBe('branch-1');
    expect(updated.datePreset).toBe('90D');

    store.clearSession();
    expect(useAuthStore.getState().selectedBranchId).toBe('ALL');
    expect(useAuthStore.getState().user).toBeNull();
  });
});
