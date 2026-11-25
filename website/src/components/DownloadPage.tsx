import { useEffect, useState } from 'react';
import { AlertCircle, Apple, Download, ExternalLink, Monitor } from 'lucide-react';
import { DOWNLOAD_CONTENT, SITE_CONFIG } from '../content';
import {
  detectVisitorOS,
  fetchLatestRelease,
  formatBytes,
  type LatestReleaseInfo,
} from '../utils/release';

export function DownloadPage() {
  const [os] = useState(() => detectVisitorOS());
  const [release, setRelease] = useState<LatestReleaseInfo>({
    version: SITE_CONFIG.fallbackVersion,
    publishedAt: SITE_CONFIG.fallbackDate,
    releaseUrl: `https://github.com/${SITE_CONFIG.githubRepo}/releases`,
    macAsset: null,
    winAsset: null,
    fromApi: false,
  });

  useEffect(() => {
    void fetchLatestRelease().then(setRelease);
  }, []);

  const macHref = release.macAsset?.url ?? release.releaseUrl;
  const winHref = release.winAsset?.url ?? release.releaseUrl;

  return (
    <div className="mx-auto max-w-4xl space-y-10 py-10">
      <div className="text-center">
        <h1 className="text-3xl font-extrabold tracking-tight text-zinc-900 dark:text-white sm:text-4xl">
          {DOWNLOAD_CONTENT.title}
        </h1>
        <p className="mt-2 text-base text-zinc-600 dark:text-zinc-400">
          {DOWNLOAD_CONTENT.subtitle}
        </p>
        <div className="mt-3 inline-flex items-center gap-3 rounded-full border border-zinc-200 bg-zinc-100 px-4 py-1 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
          <span className="font-mono font-semibold">v{release.version}</span>
          <span>•</span>
          <span>Released {release.publishedAt}</span>
        </div>
      </div>

      {/* OS Download Cards */}
      <div className="grid gap-6 md:grid-cols-2">
        {/* macOS */}
        <div
          className={`flex flex-col justify-between rounded-2xl border p-6 ${
            os === 'mac'
              ? 'border-indigo-500 bg-indigo-50/50 ring-2 ring-indigo-500/30 dark:bg-indigo-950/25'
              : 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70'
          }`}
        >
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Apple className="h-6 w-6 text-zinc-900 dark:text-white" />
                <h2 className="text-lg font-bold text-zinc-900 dark:text-white">macOS (.dmg)</h2>
              </div>
              {os === 'mac' && (
                <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                  Recommended for you
                </span>
              )}
            </div>
            <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
              {release.macAsset
                ? `${release.macAsset.name} (${formatBytes(release.macAsset.sizeBytes)})`
                : `LLBS-Cuts-${release.version}-arm64.dmg (Apple Silicon & Intel via GitHub Releases)`}
            </p>
            <ul className="mt-4 space-y-1 text-xs text-zinc-600 dark:text-zinc-400">
              {DOWNLOAD_CONTENT.requirements.mac.map((req) => (
                <li key={req}>• {req}</li>
              ))}
            </ul>
          </div>

          <a
            href={macHref}
            target="_blank"
            rel="noreferrer"
            className={`mt-6 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition ${
              os === 'mac'
                ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                : 'border border-zinc-300 bg-zinc-100 text-zinc-900 hover:bg-zinc-200 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700'
            }`}
          >
            <Download className="h-4 w-4" />
            <span>Download for macOS</span>
          </a>
        </div>

        {/* Windows */}
        <div
          className={`flex flex-col justify-between rounded-2xl border p-6 ${
            os === 'win'
              ? 'border-indigo-500 bg-indigo-50/50 ring-2 ring-indigo-500/30 dark:bg-indigo-950/25'
              : 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70'
          }`}
        >
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Monitor className="h-6 w-6 text-zinc-900 dark:text-white" />
                <h2 className="text-lg font-bold text-zinc-900 dark:text-white">Windows (.exe)</h2>
              </div>
              {os === 'win' && (
                <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                  Recommended for you
                </span>
              )}
            </div>
            <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">
              {release.winAsset
                ? `${release.winAsset.name} (${formatBytes(release.winAsset.sizeBytes)})`
                : `LLBS-Cuts-Setup-${release.version}.exe (Windows 64-bit NSIS via GitHub Releases)`}
            </p>
            <ul className="mt-4 space-y-1 text-xs text-zinc-600 dark:text-zinc-400">
              {DOWNLOAD_CONTENT.requirements.win.map((req) => (
                <li key={req}>• {req}</li>
              ))}
            </ul>
          </div>

          <a
            href={winHref}
            target="_blank"
            rel="noreferrer"
            className={`mt-6 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition ${
              os === 'win'
                ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                : 'border border-zinc-300 bg-zinc-100 text-zinc-900 hover:bg-zinc-200 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700'
            }`}
          >
            <Download className="h-4 w-4" />
            <span>Download for Windows</span>
          </a>
        </div>
      </div>

      {/* Fallback Releases link */}
      <div className="text-center">
        <a
          href={release.releaseUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
        >
          <span>View all releases & checksums on GitHub</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>

      {/* Unsigned build notice */}
      {SITE_CONFIG.isUnsignedBuild && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-50/70 p-5 text-xs dark:bg-amber-950/30">
          <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300">
            <AlertCircle className="h-4 w-4" />
            <span>{DOWNLOAD_CONTENT.unsignedSteps.title}</span>
          </div>
          <p className="mt-2 text-amber-900 dark:text-amber-100">
            {DOWNLOAD_CONTENT.unsignedSteps.mac}
          </p>
          <p className="mt-1 text-amber-900 dark:text-amber-100">
            {DOWNLOAD_CONTENT.unsignedSteps.win}
          </p>
        </div>
      )}
    </div>
  );
}
