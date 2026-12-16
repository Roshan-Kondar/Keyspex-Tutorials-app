import { describe, expect, it } from 'vitest';
import {
  normalizeServerApiUrl,
  resolveApiBaseUrlFromContext
} from '../src/lib/resolveApiUrl';
import {
  getPortalHomeRoute,
  isPortalRoleSupported,
  resolveActiveChild,
  useAuthStore
} from '../src/store/authStore';
import type { ParentChildSummary } from '../src/types/api';
import { Brand, Palette } from '../src/theme/tokens';
import {
  formatDateShort,
  formatInrFromPaise,
  getDateRangeFromPreset,
  rupeesInputToPaise,
  sortUsersByLoginId
} from '../src/utils/format';

describe('Mobile Core — Theme, Formatting, URL Resolution & Session State', () => {
  it('enforces Keyspex Tutorials brand identity and Blue/White/Orange palette tokens', () => {
    expect(Brand.name).toBe('Keyspex Tutorials');
    expect(Palette.primaryBlue).toBe('#1769D2');
    expect(Palette.deepBlue).toBe('#124A9C');
    expect(Palette.orange).toBe('#FF9638');
    expect(Palette.white).toBe('#FFFFFF');
  });

  it('resolves API URL accurately across physical Android devices, emulators, and web', () => {
    // Physical Android phone on Wi-Fi via Expo Go hostUri
    expect(
      resolveApiBaseUrlFromContext({
        hostUri: '192.168.0.223:8081',
        platformOS: 'android',
        isDevice: true
      })
    ).toBe('http://192.168.0.223:4000/api/v1');

    // Android Studio Emulator
    expect(
      resolveApiBaseUrlFromContext({
        hostUri: 'localhost:8081',
        platformOS: 'android',
        isDevice: false
      })
    ).toBe('http://10.0.2.2:4000/api/v1');

    // Physical Android phone over USB adb reverse (localhost hostUri)
    expect(
      resolveApiBaseUrlFromContext({
        hostUri: 'localhost:8081',
        platformOS: 'android',
        isDevice: true
      })
    ).toBe('http://localhost:4000/api/v1');

    // Expo Tunnel does not masquerade as port 4000
    expect(
      resolveApiBaseUrlFromContext({
        hostUri: 'abc123.exp.direct:80',
        platformOS: 'android',
        isDevice: true
      })
    ).toBe('http://localhost:4000/api/v1');

    // Explicit env override always wins
    expect(
      resolveApiBaseUrlFromContext({
        envUrl: 'http://192.168.0.223:4000/api/v1',
        hostUri: '192.168.64.1:8081',
        platformOS: 'android',
        isDevice: true
      })
    ).toBe('http://192.168.0.223:4000/api/v1');

    // User-typed IP normalization
    expect(normalizeServerApiUrl('192.168.0.223')).toBe('http://192.168.0.223:4000/api/v1');
    expect(normalizeServerApiUrl('http://192.168.0.223:4000')).toBe(
      'http://192.168.0.223:4000/api/v1'
    );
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

  it('routes OWNER, STUDENT, and PARENT cleanly and resolves linked children', () => {
    expect(isPortalRoleSupported('OWNER')).toBe(true);
    expect(isPortalRoleSupported('STUDENT')).toBe(true);
    expect(isPortalRoleSupported('PARENT')).toBe(true);
    expect(isPortalRoleSupported('TEACHER')).toBe(true);
    expect(isPortalRoleSupported('SUPER_ADMIN')).toBe(false);

    expect(getPortalHomeRoute('OWNER')).toBe('/(owner)/(tabs)');
    expect(getPortalHomeRoute('TEACHER')).toBe('/(teacher)/(tabs)');
    expect(getPortalHomeRoute('STUDENT')).toBe('/(portal)/(tabs)');
    expect(getPortalHomeRoute('PARENT')).toBe('/(portal)/(tabs)');

    const store = useAuthStore.getState();
    store.clearSession();
    store.setSession({
      id: 'par-1',
      name: 'Rajesh Sharma',
      loginId: 'KSPX-P-0001',
      role: 'PARENT',
      instituteId: 'inst-1',
      instituteName: 'Keyspex Tutorials',
      currency: 'INR',
      mustChangePassword: false
    });
    store.setSelectedChildId('child-2');
    expect(useAuthStore.getState().selectedChildId).toBe('child-2');
    useAuthStore.getState().clearSession();
    expect(useAuthStore.getState().selectedChildId).toBeNull();

    const children: ParentChildSummary[] = [
      {
        id: 'c1',
        studentCode: 'KSPX-0001',
        fullName: 'Aarav',
        enrollmentStatus: 'INACTIVE',
        relationship: 'Father',
        branchId: 'b1',
        branchName: 'Main',
        classBatchId: 'cb1',
        classBatchName: 'Batch A'
      },
      {
        id: 'c2',
        studentCode: 'KSPX-0002',
        fullName: 'Ananya',
        enrollmentStatus: 'ACTIVE',
        relationship: 'Father',
        branchId: 'b1',
        branchName: 'Main',
        classBatchId: 'cb2',
        classBatchName: 'Batch B'
      }
    ];

    expect(resolveActiveChild([], null)).toBeNull();
    expect(resolveActiveChild(children, null)?.id).toBe('c2');
    expect(resolveActiveChild(children, 'c1')?.id).toBe('c1');
    expect(resolveActiveChild(children, 'missing')?.id).toBe('c2');
  });

  it('sorts users naturally by Login ID ascending and descending regardless of name order', () => {
    const sample = [
      { id: '1', name: 'Arjun Nair', loginId: 'KSPX-CLASS-2-002' },
      { id: '2', name: 'Zoya Khan', loginId: 'KSPX-CLASS-10-001' },
      { id: '3', name: 'Ira Patil', loginId: 'KSPX-CLASS-2-001' },
      { id: '4', name: 'No ID Parent', loginId: null }
    ];

    expect(sortUsersByLoginId(sample, 'asc').map((u) => u.loginId)).toEqual([
      'KSPX-CLASS-2-001',
      'KSPX-CLASS-2-002',
      'KSPX-CLASS-10-001',
      null
    ]);
    expect(sortUsersByLoginId(sample, 'desc').map((u) => u.loginId)).toEqual([
      'KSPX-CLASS-10-001',
      'KSPX-CLASS-2-002',
      'KSPX-CLASS-2-001',
      null
    ]);
  });
});
