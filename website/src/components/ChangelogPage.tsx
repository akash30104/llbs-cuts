import { parseChangelog } from '../utils/changelog';

export function ChangelogPage() {
  const releases = parseChangelog();

  return (
    <div className="mx-auto max-w-3xl space-y-8 py-10">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
          Changelog
        </h1>
        <p className="mt-2 text-base text-zinc-600 dark:text-zinc-400">
          Generated directly from <code>CHANGELOG.md</code>.
        </p>
      </div>

      <div className="space-y-6">
        {releases.map((rel) => (
          <article
            key={rel.version}
            className="rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900/70"
          >
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3 dark:border-zinc-800">
              <h2 className="font-mono text-lg font-bold text-zinc-900 dark:text-white">
                v{rel.version}
              </h2>
              {rel.date && <span className="text-xs text-zinc-500">{rel.date}</span>}
            </div>

            <div className="mt-4 space-y-4">
              {rel.sections.map((sec) => (
                <div key={sec.heading}>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    {sec.heading}
                  </h3>
                  <ul className="mt-2 space-y-2 text-sm text-zinc-700 dark:text-zinc-300">
                    {sec.items.map((item) => (
                      <li key={item} className="leading-relaxed">
                        • {item.replace(/\*\*/g, '')}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
