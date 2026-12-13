export interface ApiUrlResolutionContext {
  envUrl?: string;
  extraUrl?: string;
  hostUri?: string | null;
  linkingUri?: string | null;
  platformOS: string;
  isDevice: boolean;
  defaultPort?: number;
}

function extractHostFromUri(rawUri?: string | null): string | null {
  if (!rawUri || typeof rawUri !== 'string') return null;
  const trimmed = rawUri.trim();
  if (!trimmed) return null;

  // Strip scheme (exp://, http://, https://) and path, then split host:port
  const withoutScheme = trimmed.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, '');
  const hostPort = withoutScheme.split('/')[0] ?? '';
  const host = hostPort.split(':')[0]?.trim() ?? '';
  if (!host) return null;
  return host;
}

function isLocalhostOrLoopback(host: string): boolean {
  const lower = host.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '::1';
}

function isExpoTunnelHost(host: string): boolean {
  const lower = host.toLowerCase();
  return lower.endsWith('.exp.direct') || lower.endsWith('.ngrok.io') || lower.endsWith('.ngrok-free.app');
}

export function normalizeServerApiUrl(rawInput: string, defaultPort = 4000): string {
  let cleaned = rawInput.trim().replace(/\/+$/, '');
  if (!cleaned) return '';

  if (!/^https?:\/\//i.test(cleaned)) {
    cleaned = `http://${cleaned}`;
  }

  try {
    const parsed = new URL(cleaned);
    if (!parsed.port && !parsed.pathname.includes('/api')) {
      parsed.port = String(defaultPort);
    }
    const base = `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, '')}`;
    if (!parsed.pathname || parsed.pathname === '/') {
      return `${base}/api/v1`;
    }
    return base;
  } catch {
    return cleaned;
  }
}

/**
 * Resolves the backend API base URL across Android Emulators, physical Android/iOS
 * devices in Expo Go / dev builds, and web browsers without hardcoding 10.0.2.2
 * for physical phones.
 */
export function resolveApiBaseUrlFromContext(ctx: ApiUrlResolutionContext): string {
  const port = ctx.defaultPort ?? 4000;

  if (ctx.envUrl && ctx.envUrl.trim().length > 0) {
    return normalizeServerApiUrl(ctx.envUrl, port);
  }
  if (ctx.extraUrl && ctx.extraUrl.trim().length > 0) {
    return normalizeServerApiUrl(ctx.extraUrl, port);
  }

  const host =
    extractHostFromUri(ctx.hostUri) ?? extractHostFromUri(ctx.linkingUri);

  // If Expo Metro exposes the host PC's LAN IP (e.g. 192.168.0.223:8081),
  // physical Android and iOS devices can reach the Express API on the same LAN IP.
  if (host && !isLocalhostOrLoopback(host) && !isExpoTunnelHost(host)) {
    return `http://${host}:${port}/api/v1`;
  }

  if (ctx.platformOS === 'android' && !ctx.isDevice) {
    return `http://10.0.2.2:${port}/api/v1`;
  }

  return `http://localhost:${port}/api/v1`;
}
