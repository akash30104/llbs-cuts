import { describe, expect, it } from 'vitest';
import { buildActionScript } from '../../mcp/actionScript';
import type { ProjectState } from '../../vite-env';

const sampleState: ProjectState = {
  sourcePath: '/tmp/video.mp4',
  duration: 20,
  width: 1920,
  height: 1080,
  fps: 30,
  clips: [{ id: 'clip-1', start: 0, end: 20 }],
  crop: null,
};

describe('buildActionScript', () => {
  it('builds handle drag steps for set_trim', () => {
    const steps = buildActionScript('set_trim', { start: 5, end: 12 }, sampleState);
    expect(steps).toEqual([
      { type: 'move', target: 'start-handle' },
      { type: 'drag', target: 'start-handle', toTime: 5 },
      { type: 'move', target: 'end-handle' },
      { type: 'drag', target: 'end-handle', toTime: 12 },
    ]);
  });

  it('builds timeline click + cut-button click for split_at', () => {
    const steps = buildActionScript('split_at', { time: 8.5 }, sampleState);
    expect(steps).toEqual([
      { type: 'clickTimeline', time: 8.5 },
      { type: 'move', target: 'cut-button' },
      { type: 'click', target: 'cut-button' },
    ]);
  });

  it('builds dragCrop from top-left to bottom-right in source pixels', () => {
    const steps = buildActionScript(
      'set_crop',
      { x: 100, y: 50, width: 600, height: 800 },
      sampleState
    );
    expect(steps).toEqual([
      { type: 'dragCrop', from: { x: 100, y: 50 }, to: { x: 700, y: 850 } },
    ]);
  });

  it('builds aspect ratio and export scripts', () => {
    expect(buildActionScript('set_crop_aspect', { ratio: '9:16' }, sampleState)).toEqual([
      { type: 'move', target: 'aspect-9:16' },
      { type: 'click', target: 'aspect-9:16' },
    ]);
    expect(buildActionScript('export_video', { output_path: '/tmp/out.mp4' }, sampleState)).toEqual([
      { type: 'move', target: 'export-button' },
      { type: 'click', target: 'export-button' },
      { type: 'waitExport' },
    ]);
  });
});
