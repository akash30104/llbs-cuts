import { useEffect, useState } from 'react';
import { Film, X } from 'lucide-react';

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
}

export function AboutModal({ open, onClose }: AboutModalProps) {
  const [version, setVersion] = useState('1.0.0');

  useEffect(() => {
    if (!open) return;
    window.videoEditorAPI
      ?.getAppInfo?.()
      .then((info) => setVersion(info.version))
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-title"
      className="fixed inset-0 z-[9990] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div
        data-edit-id="about-modal"
        className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-900 p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Film className="h-4 w-4" />
            </div>
            <div>
              <h2 id="about-title" className="text-sm font-semibold text-zinc-100">
                LLBS Cuts
              </h2>
              <p className="font-mono text-[11px] text-zinc-400">Version {version}</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close about dialog"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 space-y-3 text-xs leading-relaxed text-zinc-300">
          <p>
            Local-first desktop app for trimming, cutting, cropping, reference presets,
            and AI-assisted editing via MCP. Videos never leave your computer.
          </p>

          <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
            <h3 className="font-semibold text-zinc-200">Open-Source Licenses</h3>
            <ul className="mt-2 space-y-1.5 text-[11px] text-zinc-400">
              <li>
                <strong className="text-zinc-200">LLBS Cuts:</strong> MIT License (see LICENSE).
              </li>
              <li>
                <strong className="text-zinc-200">FFmpeg / ffmpeg-static:</strong> FFmpeg is
                licensed under LGPL v2.1+ / GPL v2+ (v3 when built with{' '}
                <code>--enable-gpl --enable-version3</code>). Note: the default{' '}
                <code>ffmpeg-static@5.2.0</code> macOS binary includes{' '}
                <code>--enable-nonfree</code>; swap via <code>FFMPEG_BINARY</code> or a pure
                LGPL/GPL build before public binary redistribution.
              </li>
              <li>
                <strong className="text-zinc-200">Core Stack:</strong> Electron, React, Vite,
                Zustand, Tailwind CSS, Zod, Framer Motion, Lucide, MCP SDK (MIT / Apache-2.0 / ISC).
              </li>
            </ul>
          </div>

          <div className="flex items-center gap-4 pt-1 text-xs">
            <button
              type="button"
              onClick={() =>
                void window.videoEditorAPI?.openExternal?.(
                  'https://akash30104.github.io/llbs-cuts/#privacy'
                )
              }
              className="text-indigo-400 hover:underline"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() =>
                void window.videoEditorAPI?.openExternal?.(
                  'https://github.com/akash30104/llbs-cuts/blob/main/LICENSE'
                )
              }
              className="text-indigo-400 hover:underline"
            >
              MIT License
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
