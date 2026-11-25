import { Bot, Check, Clock, Crop, Download, Play, Scissors, Sparkles } from 'lucide-react';
import { HOME_CONTENT, type PageId } from '../content';

interface HomePageProps {
  onNavigate: (page: PageId) => void;
}

export function HomePage({ onNavigate }: HomePageProps) {
  const icons = [Clock, Scissors, Crop];

  return (
    <div className="space-y-20 py-10">
      {/* Hero */}
      <section className="mx-auto max-w-4xl text-center">
        <span className="inline-flex items-center rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-600 dark:text-indigo-300">
          {HOME_CONTENT.badge}
        </span>

        <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-zinc-900 dark:text-white sm:text-6xl">
          {HOME_CONTENT.subheadline}
        </h1>

        <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-zinc-600 dark:text-zinc-400 sm:text-lg">
          {HOME_CONTENT.description}
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('download')}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/20 transition hover:bg-indigo-500"
          >
            <Download className="h-4 w-4" />
            <span>{HOME_CONTENT.primaryCta}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('guide')}
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-white px-5 py-3 text-sm font-semibold text-zinc-800 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
          >
            <Bot className="h-4 w-4 text-indigo-500" />
            <span>{HOME_CONTENT.secondaryCta}</span>
          </button>
        </div>

        {/* Looping Demo Slot */}
        <div className="mt-12 overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-100 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2 border-b border-zinc-200 px-4 py-2.5 dark:border-zinc-800">
            <span className="h-2.5 w-2.5 rounded-full bg-red-400" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
            <span className="ml-2 font-mono text-xs text-zinc-500">LLBS Cuts — Preview</span>
          </div>
          <div className="relative flex aspect-video flex-col items-center justify-center bg-gradient-to-br from-zinc-900 via-indigo-950/60 to-zinc-950 p-8 text-center text-white">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600/90 shadow-lg">
              <Play className="h-6 w-6 translate-x-0.5" />
            </div>
            <p className="text-sm font-medium text-indigo-200">Interactive Demo Video Slot</p>
            <p className="mt-1 max-w-md text-xs text-zinc-400">{HOME_CONTENT.demoCaption}</p>
          </div>
        </div>
      </section>

      {/* 3 Core Features */}
      <section aria-labelledby="features-heading" className="mx-auto max-w-5xl">
        <h2 id="features-heading" className="sr-only">
          Core Features
        </h2>
        <div className="grid gap-6 md:grid-cols-3">
          {HOME_CONTENT.features.map((feat, i) => {
            const Icon = icons[i];
            return (
              <div
                key={feat.title}
                className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/70"
              >
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600/15 text-indigo-600 dark:text-indigo-400">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold text-zinc-900 dark:text-white">{feat.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  {feat.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* AI Cursor + Presets */}
      <section className="mx-auto grid max-w-5xl gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-indigo-500/30 bg-indigo-50/60 p-7 dark:bg-indigo-950/25">
          <div className="mb-3 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            <Bot className="h-4 w-4" />
            <span>Antigravity MCP</span>
          </div>
          <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
            {HOME_CONTENT.aiBlock.title}
          </h2>
          <p className="mt-1 text-sm font-medium text-indigo-700 dark:text-indigo-300">
            {HOME_CONTENT.aiBlock.subtitle}
          </p>
          <p className="mt-3 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
            {HOME_CONTENT.aiBlock.description}
          </p>
          <ul className="mt-4 space-y-2 text-xs text-zinc-700 dark:text-zinc-300">
            {HOME_CONTENT.aiBlock.bullets.map((b) => (
              <li key={b} className="flex items-center gap-2">
                <Check className="h-4 w-4 shrink-0 text-emerald-500" />
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-7 dark:border-zinc-800 dark:bg-zinc-900/70">
          <div className="mb-3 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            <Sparkles className="h-4 w-4" />
            <span>Reference Engine</span>
          </div>
          <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
            {HOME_CONTENT.presetsBlock.title}
          </h2>
          <p className="mt-1 text-sm font-medium text-zinc-700 dark:text-zinc-300">
            {HOME_CONTENT.presetsBlock.subtitle}
          </p>
          <p className="mt-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            {HOME_CONTENT.presetsBlock.description}
          </p>
          <div className="mt-5 flex flex-wrap gap-2 text-xs">
            {['9:16 Reels', 'YouTube Short', '1:1 Square', '4:5 Portrait', '16:9', '15s Quick'].map(
              (chip) => (
                <span
                  key={chip}
                  className="rounded-full border border-zinc-200 bg-zinc-100 px-3 py-1 font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                >
                  {chip}
                </span>
              )
            )}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section aria-labelledby="faq-heading" className="mx-auto max-w-3xl">
        <h2
          id="faq-heading"
          className="text-center text-2xl font-bold text-zinc-900 dark:text-white"
        >
          Frequently Asked Questions
        </h2>
        <div className="mt-6 space-y-3">
          {HOME_CONTENT.faq.map((item) => (
            <div
              key={item.q}
              className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/60"
            >
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">{item.q}</h3>
              <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">{item.a}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
