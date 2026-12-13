export const Brand = {
  name: 'Keyspex Tutorials',
  tagline: 'Institute & Multi-Branch Operations'
} as const;

export const Palette = {
  primaryBlue: '#1769D2',
  deepBlue: '#124A9C',
  softBlue: '#EBF3FE',
  blueBorder: '#C7DDF9',
  orange: '#FF9638',
  deepOrange: '#D97214',
  softOrange: '#FFF3E6',
  orangeBorder: '#FFD8B3',
  white: '#FFFFFF',
  background: '#F3F7FC',
  surfaceMuted: '#EDF3FA',
  textPrimary: '#172B4D',
  textSecondary: '#66758A',
  textMuted: '#8B99AC',
  border: '#E2EAF3',
  success: '#16865B',
  successSoft: '#E8F7F0',
  warning: '#D98A19',
  warningSoft: '#FEF6E6',
  error: '#D64545',
  errorSoft: '#FDECEC',
  glassSurface: 'rgba(255, 255, 255, 0.84)',
  glassBlueSurface: 'rgba(23, 105, 210, 0.10)',
  glassBorder: 'rgba(255, 255, 255, 0.72)'
} as const;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32
} as const;

export const Radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999
} as const;

export const Typography = {
  hero: { fontSize: 26, fontWeight: '700' as const, lineHeight: 32 },
  title: { fontSize: 20, fontWeight: '700' as const, lineHeight: 26 },
  section: { fontSize: 16, fontWeight: '600' as const, lineHeight: 22 },
  body: { fontSize: 14, fontWeight: '400' as const, lineHeight: 20 },
  bodyStrong: { fontSize: 14, fontWeight: '600' as const, lineHeight: 20 },
  caption: { fontSize: 12, fontWeight: '500' as const, lineHeight: 16 },
  micro: { fontSize: 11, fontWeight: '600' as const, lineHeight: 14 }
} as const;

export const Motion = {
  fastMs: 160,
  normalMs: 220,
  pressScale: 0.98
} as const;

export const Shadows = {
  card: {
    shadowColor: '#124A9C',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 2
  },
  elevated: {
    shadowColor: '#124A9C',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 4
  }
} as const;
