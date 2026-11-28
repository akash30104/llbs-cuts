import { useEffect, useState } from 'react';
import { captureSnapshot, editEngine, pushHistorySnapshot } from '../editEngine';
import { useEditorStore } from '../store/useEditorStore';
import { clampCropMove, type CropHandle, resizeCropRect } from '../utils/crop';
import type { CropRect } from '../vite-env';

interface CropOverlayProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  disabled?: boolean;
}

const HANDLES: Array<{ id: CropHandle; editId: string; className: string }> = [
  { id: 'tl', editId: 'crop-corner-tl', className: '-left-1.5 -top-1.5 cursor-nwse-resize' },
  { id: 't', editId: 'crop-edge-t', className: 'left-1/2 -top-1.5 -translate-x-1/2 cursor-ns-resize' },
  { id: 'tr', editId: 'crop-corner-tr', className: '-right-1.5 -top-1.5 cursor-nesw-resize' },
  { id: 'r', editId: 'crop-edge-r', className: '-right-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize' },
  { id: 'br', editId: 'crop-corner-br', className: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
  { id: 'b', editId: 'crop-edge-b', className: 'bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 cursor-ns-resize' },
  { id: 'bl', editId: 'crop-corner-bl', className: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
  { id: 'l', editId: 'crop-edge-l', className: '-left-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize' },
];

export function CropOverlay({ videoRef, disabled = false }: CropOverlayProps) {
  const project = useEditorStore((s) => s.project);
  const cropAspect = useEditorStore((s) => s.cropAspect);

  const [displaySize, setDisplaySize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const updateSize = () => {
      const rect = video.getBoundingClientRect();
      setDisplaySize({ width: rect.width, height: rect.height });
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(video);
    video.addEventListener('loadedmetadata', updateSize);
    window.addEventListener('resize', updateSize);

    return () => {
      observer.disconnect();
      video.removeEventListener('loadedmetadata', updateSize);
      window.removeEventListener('resize', updateSize);
    };
  }, [videoRef, project.sourcePath]);

  if (!project.sourcePath || project.width <= 0 || project.height <= 0 || displaySize.width <= 0) {
    return null;
  }

  const activeCrop: CropRect = project.crop ?? {
    x: 0,
    y: 0,
    width: project.width,
    height: project.height,
  };

  const scaleX = displaySize.width / project.width;
  const scaleY = displaySize.height / project.height;

  const boxLeft = activeCrop.x * scaleX;
  const boxTop = activeCrop.y * scaleY;
  const boxWidth = activeCrop.width * scaleX;
  const boxHeight = activeCrop.height * scaleY;

  const startMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    if ((e.target as HTMLElement).dataset.cropHandle) return;
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    const initialCrop = { ...activeCrop };
    const snapshot = captureSnapshot();
    let raf = 0;
    let lastX = startX;
    let lastY = startY;

    const applyMove = (cx: number, cy: number) => {
      const dxSource = (cx - startX) / scaleX;
      const dySource = (cy - startY) / scaleY;
      const moved = clampCropMove(initialCrop, dxSource, dySource, project.width, project.height);
      editEngine.setCrop(moved, { recordHistory: false });
    };

    const onMove = (ev: PointerEvent) => {
      lastX = ev.clientX;
      lastY = ev.clientY;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        applyMove(lastX, lastY);
      });
    };

    const onUp = () => {
      if (raf) {
        cancelAnimationFrame(raf);
        applyMove(lastX, lastY);
      }
      pushHistorySnapshot(snapshot);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startResize = (handle: CropHandle, e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    const initialCrop = { ...activeCrop };
    const snapshot = captureSnapshot();
    let raf = 0;
    let lastX = startX;
    let lastY = startY;

    const applyResize = (cx: number, cy: number) => {
      const dxSource = (cx - startX) / scaleX;
      const dySource = (cy - startY) / scaleY;
      const next = resizeCropRect(
        initialCrop,
        handle,
        dxSource,
        dySource,
        project.width,
        project.height,
        cropAspect
      );
      editEngine.setCrop(next, { recordHistory: false });
    };

    const onMove = (ev: PointerEvent) => {
      lastX = ev.clientX;
      lastY = ev.clientY;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        applyResize(lastX, lastY);
      });
    };

    const onUp = () => {
      if (raf) {
        cancelAnimationFrame(raf);
        applyResize(lastX, lastY);
      }
      pushHistorySnapshot(snapshot);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      data-edit-id="crop-overlay"
      className="pointer-events-none absolute inset-0 overflow-hidden rounded"
    >
      <div
        data-edit-id="crop-box"
        onPointerDown={startMove}
        style={{
          left: `${boxLeft}px`,
          top: `${boxTop}px`,
          width: `${boxWidth}px`,
          height: `${boxHeight}px`,
          boxShadow: project.crop ? '0 0 0 9999px rgba(0, 0, 0, 0.62)' : undefined,
        }}
        className={`pointer-events-auto absolute border-2 transition-colors ${
          project.crop
            ? 'cursor-move border-indigo-400'
            : 'cursor-move border-dashed border-zinc-300/60 hover:border-indigo-400/80'
        }`}
      >
        {/* Rule of thirds grid when cropping */}
        {project.crop && (
          <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
            <div className="border-b border-r border-white/20" />
            <div className="border-b border-r border-white/20" />
            <div className="border-b border-white/20" />
            <div className="border-b border-r border-white/20" />
            <div className="border-b border-r border-white/20" />
            <div className="border-b border-white/20" />
            <div className="border-r border-white/20" />
            <div className="border-r border-white/20" />
            <div />
          </div>
        )}

        {/* 8 resize handles */}
        {HANDLES.map((h) => (
          <div
            key={h.id}
            data-crop-handle={h.id}
            data-edit-id={h.editId}
            onPointerDown={(e) => startResize(h.id, e)}
            className={`absolute h-3 w-3 rounded-sm border border-zinc-950 bg-white shadow ${h.className}`}
          />
        ))}
      </div>
    </div>
  );
}
