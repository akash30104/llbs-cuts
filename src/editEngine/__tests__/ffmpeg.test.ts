import { describe, expect, it } from 'vitest';
import { buildFfmpegArgs, parseFfmpegProgressTime } from '../../../electron/ffmpeg';

describe('buildFfmpegArgs', () => {
  it('builds single-clip trim + crop command accurately', () => {
    const args = buildFfmpegArgs(
      {
        sourcePath: '/videos/input.mp4',
        duration: 20,
        width: 1920,
        height: 1080,
        fps: 30,
        hasAudio: true,
        clips: [{ id: 'clip-1', start: 5, end: 12 }],
        crop: { x: 657, y: 0, width: 606, height: 1080 },
      },
      '/videos/out.mp4'
    );

    expect(args).toEqual([
      '-y',
      '-ss',
      '5.000',
      '-to',
      '12.000',
      '-i',
      '/videos/input.mp4',
      '-vf',
      'crop=606:1080:657:0',
      '-c:v',
      'libx264',
      '-crf',
      '18',
      '-preset',
      'medium',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-movflags',
      '+faststart',
      '/videos/out.mp4',
    ]);
  });

  it('builds multi-clip concat filter with crop', () => {
    const args = buildFfmpegArgs(
      {
        sourcePath: 'C:\\Videos\\in.mp4',
        duration: 30,
        width: 1920,
        height: 1080,
        fps: 30,
        hasAudio: true,
        clips: [
          { id: 'clip-1', start: 1, end: 5 },
          { id: 'clip-2', start: 10, end: 15 },
        ],
        crop: { x: 100, y: 100, width: 800, height: 800 },
      },
      'C:\\Videos\\out.mp4'
    );

    expect(args).toContain('-filter_complex');
    const fcIndex = args.indexOf('-filter_complex');
    expect(args[fcIndex + 1]).toBe(
      '[0:v][0:a][1:v][1:a]concat=n=2:v=1:a=1[vcat][aout];[vcat]crop=800:800:100:100[vout]'
    );
    expect(args[args.length - 1]).toBe('C:\\Videos\\out.mp4');
  });

  it('parses ffmpeg progress time', () => {
    expect(parseFfmpegProgressTime('frame=  120 fps=60 q=23.0 size=   512kB time=00:00:04.52 bitrate= 928.1kbits/s')).toBeCloseTo(4.52);
    expect(parseFfmpegProgressTime('no time here')).toBeNull();
  });
});
