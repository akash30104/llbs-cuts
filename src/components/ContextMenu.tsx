import { useEffect, useRef } from 'react';

export interface ContextMenuItem {
  id: string;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}

interface ContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}

export function ContextMenu({ x, y, items, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [onClose]);

  const clampedX = typeof window !== 'undefined' ? Math.min(x, window.innerWidth - 230) : x;
  const clampedY = typeof window !== 'undefined' ? Math.min(y, window.innerHeight - items.length * 36 - 16) : y;

  return (
    <div
      ref={menuRef}
      data-edit-id="context-menu"
      role="menu"
      style={{ left: Math.max(8, clampedX), top: Math.max(8, clampedY) }}
      className="fixed z-[9995] min-w-[205px] rounded-xl border border-zinc-700 bg-zinc-900 p-1 text-xs text-zinc-100 shadow-2xl"
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          data-edit-id={`context-menu-${item.id}`}
          disabled={item.disabled}
          onClick={() => {
            if (item.disabled) return;
            onClose();
            item.onClick();
          }}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left font-medium text-zinc-200 transition hover:bg-indigo-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
}
