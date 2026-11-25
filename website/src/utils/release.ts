import { SITE_CONFIG } from '../content';

export type VisitorOS = 'mac' | 'win' | 'other';

export interface ReleaseAssetInfo {
  name: string;
  url: string;
  sizeBytes: number;
}

export interface LatestReleaseInfo {
  version: string;
  publishedAt: string;
  releaseUrl: string;
  macAsset: ReleaseAssetInfo | null;
  winAsset: ReleaseAssetInfo | null;
  fromApi: boolean;
}

export function detectVisitorOS(): VisitorOS {
  if (typeof navigator === 'undefined') return 'other';
  const ua = `${navigator.userAgent} ${navigator.platform}`.toLowerCase();
  if (ua.includes('mac')) return 'mac';
  if (ua.includes('win')) return 'win';
  return 'other';
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(0)} MB`;
}

export async function fetchLatestRelease(): Promise<LatestReleaseInfo> {
  const releasesPage = `https://github.com/${SITE_CONFIG.githubRepo}/releases`;
  const fallback: LatestReleaseInfo = {
    version: SITE_CONFIG.fallbackVersion,
    publishedAt: SITE_CONFIG.fallbackDate,
    releaseUrl: releasesPage,
    macAsset: null,
    winAsset: null,
    fromApi: false,
  };

  try {
    const res = await fetch(
      `https://api.github.com/repos/${SITE_CONFIG.githubRepo}/releases/latest`,
      { headers: { Accept: 'application/vnd.github+json' } }
    );
    if (!res.ok) return fallback;

    const data = (await res.json()) as {
      tag_name?: string;
      published_at?: string;
      html_url?: string;
      assets?: Array<{ name: string; browser_download_url: string; size: number }>;
    };

    const assets = data.assets ?? [];
    const mac = assets.find((a) => a.name.toLowerCase().endsWith('.dmg')) ?? null;
    const win = assets.find((a) => a.name.toLowerCase().endsWith('.exe')) ?? null;

    return {
      version: (data.tag_name ?? SITE_CONFIG.fallbackVersion).replace(/^v/, ''),
      publishedAt: data.published_at ? data.published_at.slice(0, 10) : SITE_CONFIG.fallbackDate,
      releaseUrl: data.html_url ?? releasesPage,
      macAsset: mac ? { name: mac.name, url: mac.browser_download_url, sizeBytes: mac.size } : null,
      winAsset: win ? { name: win.name, url: win.browser_download_url, sizeBytes: win.size } : null,
      fromApi: true,
    };
  } catch {
    return fallback;
  }
}
