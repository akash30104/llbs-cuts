import { useEffect, useState } from 'react';
import { Film, Mail, Menu, Moon, Sun, X } from 'lucide-react';
import { NAV_ITEMS, type PageId, SITE_CONFIG } from './content';
import { ChangelogPage } from './components/ChangelogPage';
import { DownloadPage } from './components/DownloadPage';
import { GuidePage } from './components/GuidePage';
import { HomePage } from './components/HomePage';
import { PrivacyPage } from './components/PrivacyPage';

function getInitialPage(): PageId {
  const hash = window.location.hash.replace('#', '') as PageId;
  return NAV_ITEMS.some((i) => i.id === hash) ? hash : 'home';
}

export default function App() {
  const [page, setPage] = useState<PageId>(getInitialPage);
  const [dark, setDark] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  useEffect(() => {
    const onHash = () => setPage(getInitialPage());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = (next: PageId) => {
    setPage(next);
    setMenuOpen(false);
    window.location.hash = next === 'home' ? '' : next;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 text-zinc-900 transition-colors dark:bg-zinc-950 dark:text-zinc-100">
      <header className="sticky top-0 z-40 border-b border-zinc-200 bg-white/85 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/85">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Film className="h-4 w-4" />
            </div>
            <span className="text-base font-bold tracking-tight">{SITE_CONFIG.appName}</span>
          </button>

          {/* Desktop nav */}
          <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                  page === item.id
                    ? 'bg-indigo-600/15 text-indigo-600 dark:text-indigo-300'
                    : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
              onClick={() => setDark((d) => !d)}
              className="rounded-lg border border-zinc-200 p-2 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              aria-label="Toggle navigation menu"
              onClick={() => setMenuOpen((o) => !o)}
              className="rounded-lg border border-zinc-200 p-2 text-zinc-700 md:hidden dark:border-zinc-800 dark:text-zinc-300"
            >
              {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile nav */}
        {menuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-zinc-200 bg-white px-4 py-3 md:hidden dark:border-zinc-800 dark:bg-zinc-950"
          >
            <div className="flex flex-col gap-1">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`rounded-lg px-3 py-2 text-left text-sm font-medium ${
                    page === item.id
                      ? 'bg-indigo-600/15 text-indigo-600 dark:text-indigo-300'
                      : 'text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 sm:px-6">
        {page === 'home' && <HomePage onNavigate={navigate} />}
        {page === 'download' && <DownloadPage />}
        {page === 'guide' && <GuidePage />}
        {page === 'privacy' && <PrivacyPage />}
        {page === 'changelog' && <ChangelogPage />}
      </main>

      <footer className="border-t border-zinc-200 bg-white py-8 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6">
          <div>
            © 2026 {SITE_CONFIG.appName} Contributors · MIT License · 100% Local
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('privacy')}
              className="hover:text-zinc-900 hover:underline dark:hover:text-white"
            >
              Privacy
            </button>
            <a
              href={`https://github.com/${SITE_CONFIG.githubRepo}/blob/main/LICENSE`}
              target="_blank"
              rel="noreferrer"
              className="hover:text-zinc-900 hover:underline dark:hover:text-white"
            >
              License (MIT)
            </a>
            <a
              href={`https://github.com/${SITE_CONFIG.githubRepo}/issues`}
              target="_blank"
              rel="noreferrer"
              className="hover:text-zinc-900 hover:underline dark:hover:text-white"
            >
              GitHub Feedback
            </a>
            <a
              href={`mailto:${SITE_CONFIG.contactEmail}?subject=LLBS%20Cuts%20Feedback`}
              className="inline-flex items-center gap-1 hover:text-zinc-900 hover:underline dark:hover:text-white"
            >
              <Mail className="h-3.5 w-3.5" />
              <span>Contact</span>
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
