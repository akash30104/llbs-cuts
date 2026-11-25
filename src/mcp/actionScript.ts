import type { ProjectState } from '../vite-env';

export type ActionStep =
  | { type: 'move'; target: string }
  | { type: 'click'; target: string }
  | { type: 'hover'; target: string; durationMs: number }
  | { type: 'clickTimeline'; time: number }
  | { type: 'drag'; target: 'start-handle' | 'end-handle'; toTime: number }
  | { type: 'type'; target: string; value: string }
  | { type: 'dragCrop'; from: { x: number; y: number }; to: { x: number; y: number } }
  | { type: 'waitExport' };

export function buildActionScript(
  toolName: string,
  args: Record<string, unknown>,
  _state: ProjectState
): ActionStep[] {
  switch (toolName) {
    case 'open_video':
      return [{ type: 'move', target: 'open-button' }, { type: 'click', target: 'open-button' }];

    case 'set_trim': {
      const start = Number(args.start);
      const end = Number(args.end);
      return [
        { type: 'move', target: 'start-handle' },
        { type: 'drag', target: 'start-handle', toTime: start },
        { type: 'move', target: 'end-handle' },
        { type: 'drag', target: 'end-handle', toTime: end },
      ];
    }

    case 'split_at': {
      const time = Number(args.time);
      return [
        { type: 'clickTimeline', time },
        { type: 'move', target: 'cut-button' },
        { type: 'click', target: 'cut-button' },
      ];
    }

    case 'delete_clip': {
      const clipId = String(args.clip_id ?? '');
      return [
        { type: 'move', target: `clip-${clipId}` },
        { type: 'click', target: `clip-${clipId}` },
        { type: 'move', target: 'delete-clip-button' },
        { type: 'click', target: 'delete-clip-button' },
      ];
    }

    case 'set_crop': {
      const x = Number(args.x);
      const y = Number(args.y);
      const width = Number(args.width);
      const height = Number(args.height);
      return [
        {
          type: 'dragCrop',
          from: { x, y },
          to: { x: x + width, y: y + height },
        },
      ];
    }

    case 'set_crop_aspect': {
      const ratio = String(args.ratio ?? 'free');
      const target = `aspect-${ratio}`;
      return [{ type: 'move', target }, { type: 'click', target }];
    }

    case 'reset_trim':
      return [
        { type: 'move', target: 'reset-trim-button' },
        { type: 'click', target: 'reset-trim-button' },
      ];

    case 'reset_crop':
      return [
        { type: 'move', target: 'reset-crop-button' },
        { type: 'click', target: 'reset-crop-button' },
      ];

    case 'undo':
      return [{ type: 'move', target: 'undo-button' }, { type: 'click', target: 'undo-button' }];

    case 'redo':
      return [{ type: 'move', target: 'redo-button' }, { type: 'click', target: 'redo-button' }];

    case 'export_video':
      return [
        { type: 'move', target: 'export-button' },
        { type: 'click', target: 'export-button' },
        { type: 'waitExport' },
      ];

    default:
      return [];
  }
}
