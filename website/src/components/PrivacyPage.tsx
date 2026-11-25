import { ShieldCheck } from 'lucide-react';
import { PRIVACY_CONTENT } from '../content';

export function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-8 py-10">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-zinc-900 dark:text-white">
            {PRIVACY_CONTENT.title}
          </h1>
          <p className="mt-1 text-base text-zinc-600 dark:text-zinc-400">
            {PRIVACY_CONTENT.subtitle}
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {PRIVACY_CONTENT.points.map((pt) => (
          <section
            key={pt.heading}
            className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/70"
          >
            <h2 className="text-base font-bold text-zinc-900 dark:text-white">{pt.heading}</h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {pt.body}
            </p>
          </section>
        ))}
      </div>
    </div>
  );
}
