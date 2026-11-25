import { beforeEach, describe, expect, it } from 'vitest';
import { clearProject, editEngine } from '../index';
import { useEditorStore } from '../../store/useEditorStore';
import { clampCropMove, resizeCropRect } from '../../utils/crop';
import { formatTime, parseTime } from '../../utils/time';

const mockProbe = async (sourcePath: string) => ({
  sourcePath,
  duration: 20,
  width: 1920,
  height: 1080,
  fps: 30,
  hasAudio: true,
});

describe('time utils', () => {
  it('formats and parses mm:ss.ms accurately', () => {
    expect(formatTime(5)).toBe('00:05.000');
    expect(formatTime(65.25)).toBe('01:05.250');
    expect(parseTime('00:05.000')).toBe(5);
    expect(parseTime('01:05.25')).toBe(65.25);
    expect(parseTime('12.5')).toBe(12.5);
    expect(parseTime('invalid')).toBeNull();
    expect(parseTime('00:65.000')).toBeNull();
  });
});

describe('editEngine trim, split, delete', () => {
  beforeEach(async () => {
    clearProject();
    await editEngine.loadVideo('/tmp/sample.mp4', mockProbe);
  });

  it('loads metadata and initializes single clip', () => {
    const state = useEditorStore.getState().project;
    expect(state.sourcePath).toBe('/tmp/sample.mp4');
    expect(state.duration).toBe(20);
    expect(state.width).toBe(1920);
    expect(state.height).toBe(1080);
    expect(state.clips).toEqual([{ id: 'clip-1', start: 0, end: 20 }]);
  });

  it('validates setTrim boundaries and 0.1s minimum gap', () => {
    const updated = editEngine.setTrim(5, 12);
    expect(updated.clips[0]).toEqual({ id: 'clip-1', start: 5, end: 12 });

    expect(() => editEngine.setTrim(-1, 12)).toThrow();
    expect(() => editEngine.setTrim(5, 25)).toThrow();
    expect(() => editEngine.setTrim(5, 5.05)).toThrow();
  });

  it('splits at playhead and deletes clips safely', () => {
    editEngine.setTrim(2, 18);
    let state = editEngine.splitAt(10);
    expect(state.clips).toHaveLength(2);
    expect(state.clips[0]).toMatchObject({ start: 2, end: 10 });
    expect(state.clips[1]).toMatchObject({ start: 10, end: 18 });

    state = editEngine.splitAt(14);
    expect(state.clips).toHaveLength(3);

    const middleId = state.clips[1].id;
    state = editEngine.deleteClip(middleId);
    expect(state.clips).toHaveLength(2);
    expect(state.clips[0]).toMatchObject({ start: 2, end: 10 });
    expect(state.clips[1]).toMatchObject({ start: 14, end: 18 });

    // Cannot delete last remaining clip
    editEngine.deleteClip(state.clips[0].id);
    expect(() => editEngine.deleteClip(useEditorStore.getState().project.clips[0].id)).toThrow();

    // Reset trim restores full clip
    const reset = editEngine.resetTrim();
    expect(reset.clips).toEqual([{ id: 'clip-1', start: 0, end: 20 }]);
  });
});

describe('editEngine crop and aspect ratios', () => {
  beforeEach(async () => {
    clearProject();
    await editEngine.loadVideo('/tmp/sample.mp4', mockProbe);
  });

  it('enforces even dimensions and stays within video bounds', () => {
    const state = editEngine.setCrop({ x: 100, y: 50, width: 605, height: 1079 });
    expect(state.crop).toBeTruthy();
    expect(state.crop!.width % 2).toBe(0);
    expect(state.crop!.height % 2).toBe(0);
    expect(state.crop!.x + state.crop!.width).toBeLessThanOrEqual(1920);
    expect(state.crop!.y + state.crop!.height).toBeLessThanOrEqual(1080);

    const clamped = editEngine.setCrop({ x: 1800, y: 900, width: 500, height: 500 });
    expect(clamped.crop!.x + clamped.crop!.width).toBeLessThanOrEqual(1920);
    expect(clamped.crop!.y + clamped.crop!.height).toBeLessThanOrEqual(1080);
  });

  it('computes 9:16 aspect crop centered inside 1920x1080 and resets cleanly', () => {
    const state = editEngine.setCropAspect('9:16');
    expect(state.crop).toEqual({ x: 657, y: 0, width: 606, height: 1080 });
    expect(useEditorStore.getState().cropAspect).toBe('9:16');

    const reset = editEngine.resetCrop();
    expect(reset.crop).toBeNull();
    expect(useEditorStore.getState().cropAspect).toBe('free');
  });

  it('keeps moved and resized crop boxes inside bounds', () => {
    const moved = clampCropMove({ x: 100, y: 100, width: 400, height: 400 }, 2000, -300, 1920, 1080);
    expect(moved).toEqual({ x: 1520, y: 0, width: 400, height: 400 });

    const resized = resizeCropRect(
      { x: 656, y: 0, width: 608, height: 1080 },
      'br',
      -200,
      -200,
      1920,
      1080,
      '9:16'
    );
    expect(resized.width % 2).toBe(0);
    expect(resized.height % 2).toBe(0);
    expect(Math.abs(resized.width / resized.height - 9 / 16)).toBeLessThan(0.02);
  });
});

describe('editEngine undo and redo', () => {
  beforeEach(async () => {
    clearProject();
    await editEngine.loadVideo('/tmp/sample.mp4', mockProbe);
  });

  it('reverses and reapplies edits cleanly in single steps', () => {
    editEngine.setTrim(5, 12);
    editEngine.setCropAspect('9:16');
    editEngine.splitAt(8);

    expect(useEditorStore.getState().project.clips).toHaveLength(2);
    expect(useEditorStore.getState().project.crop).toEqual({
      x: 657,
      y: 0,
      width: 606,
      height: 1080,
    });

    // Undo split
    editEngine.undo();
    expect(useEditorStore.getState().project.clips).toEqual([{ id: 'clip-1', start: 5, end: 12 }]);

    // Undo crop aspect
    editEngine.undo();
    expect(useEditorStore.getState().project.crop).toBeNull();
    expect(useEditorStore.getState().cropAspect).toBe('free');

    // Undo trim
    editEngine.undo();
    expect(useEditorStore.getState().project.clips).toEqual([{ id: 'clip-1', start: 0, end: 20 }]);
    expect(() => editEngine.undo()).toThrow();

    // Redo trim and crop
    editEngine.redo();
    expect(useEditorStore.getState().project.clips).toEqual([{ id: 'clip-1', start: 5, end: 12 }]);
    editEngine.redo();
    expect(useEditorStore.getState().cropAspect).toBe('9:16');
  });
});
