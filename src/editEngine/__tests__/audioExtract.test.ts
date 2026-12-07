import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { getPath: () => os.tmpdir() },
}));

import {
  type AudioExtractOptions,
  buildAudioExtractFfmpegArgs,
  classifyAudioExtractError,
  expandDroppedPaths,
  getCopyExtension,
  getOutputExtension,
  isValidVideoUrl,
  parseFfmpegAudioProgressSeconds,
  parseYtdlpProgressPercent,
  resolveAudioTools,
  resolveUniqueOutputPath,
  sanitizeOutputStem,
  scanVideoFolder,
} from '../../../electron/audioExtract';
import { buildSrtFromSegments } from '../../../electron/audioTranscription';
import {
  loadSettings,
  saveSettings,
  setSettingsPathOverride,
} from '../../../electron/settings';

const BASE_OPTS: AudioExtractOptions = {
  format: 'wav',
  normalizeLoudness: false,
  monoMixdown: false,
  sampleRate: 'original',
  removeNoise: false,
  outputDir: '/out',
  conflictPolicy: 'ask',
};

describe('audioExtract command builder & utilities', () => {
  it('builds core ffmpeg command for 24-bit WAV default format', () => {
    const args = buildAudioExtractFfmpegArgs({
      inputPath: '/videos/clip 1.mp4',
      outputPath: '/out/clip 1.wav',
      options: BASE_OPTS,
    });
    expect(args).toContain('-y');
    expect(args).toContain('-vn');
    expect(args.slice(args.indexOf('-map'), args.indexOf('-map') + 2)).toEqual(['-map', '0:a:0']);
    expect(args.slice(args.indexOf('-c:a'), args.indexOf('-c:a') + 2)).toEqual(['-c:a', 'pcm_s24le']);
    expect(args[args.length - 1]).toBe('/out/clip 1.wav');
  });

  it('builds lossless FLAC, 320k MP3, 256k M4A, and Original stream-copy args', () => {
    const flac = buildAudioExtractFfmpegArgs({
      inputPath: '/in.mov',
      outputPath: '/out.flac',
      options: { ...BASE_OPTS, format: 'flac' },
    });
    expect(flac).toContain('flac');

    const mp3 = buildAudioExtractFfmpegArgs({
      inputPath: '/in.mov',
      outputPath: '/out.mp3',
      options: { ...BASE_OPTS, format: 'mp3' },
    });
    expect(mp3).toContain('libmp3lame');
    expect(mp3).toContain('320k');

    const m4a = buildAudioExtractFfmpegArgs({
      inputPath: '/in.mov',
      outputPath: '/out.m4a',
      options: { ...BASE_OPTS, format: 'm4a' },
    });
    expect(m4a).toContain('aac');
    expect(m4a).toContain('256k');
    expect(m4a).toContain('+faststart');

    const copy = buildAudioExtractFfmpegArgs({
      inputPath: '/in.mov',
      outputPath: '/out.m4a',
      options: {
        ...BASE_OPTS,
        format: 'copy',
        normalizeLoudness: true,
        monoMixdown: true,
        removeNoise: true,
        sampleRate: '16000',
      },
    });
    expect(copy).toContain('copy');
    // Stream copy must not pass re-encode audio filters or channel/sample-rate flags
    expect(copy).not.toContain('-af');
    expect(copy).not.toContain('-ac');
    expect(copy).not.toContain('-ar');
  });

  it('applies loudnorm (-16 LUFS), afftdn noise removal, mono mixdown, and 16kHz sample rate for Whisper', () => {
    const args = buildAudioExtractFfmpegArgs({
      inputPath: '/in.mp4',
      outputPath: '/out.wav',
      options: {
        ...BASE_OPTS,
        format: 'wav',
        normalizeLoudness: true,
        monoMixdown: true,
        sampleRate: '16000',
        removeNoise: true,
      },
    });
    const afIdx = args.indexOf('-af');
    expect(afIdx).toBeGreaterThan(-1);
    expect(args[afIdx + 1]).toContain('afftdn');
    expect(args[afIdx + 1]).toContain('loudnorm=I=-16');
    expect(args.slice(args.indexOf('-ac'), args.indexOf('-ac') + 2)).toEqual(['-ac', '1']);
    expect(args.slice(args.indexOf('-ar'), args.indexOf('-ar') + 2)).toEqual(['-ar', '16000']);
  });

  it('supports selected cut range (single clip and multi-clip concat)', () => {
    const single = buildAudioExtractFfmpegArgs({
      inputPath: '/in.mp4',
      outputPath: '/out.wav',
      options: BASE_OPTS,
      clips: [{ start: 4.5, end: 12.25 }],
    });
    expect(single).toContain('-ss');
    expect(single).toContain('4.500');
    expect(single).toContain('-to');
    expect(single).toContain('12.250');

    const multi = buildAudioExtractFfmpegArgs({
      inputPath: '/in.mp4',
      outputPath: '/out.wav',
      options: { ...BASE_OPTS, normalizeLoudness: true },
      clips: [
        { start: 1, end: 5 },
        { start: 8, end: 12 },
      ],
    });
    const fcIdx = multi.indexOf('-filter_complex');
    expect(fcIdx).toBeGreaterThan(-1);
    expect(multi[fcIdx + 1]).toContain('concat=n=2:v=0:a=1');
    expect(multi[fcIdx + 1]).toContain('loudnorm=I=-16');
  });

  it('maps codecs accurately for Original (copy) and all formats', () => {
    expect(getCopyExtension('aac')).toBe('.m4a');
    expect(getCopyExtension('mp3')).toBe('.mp3');
    expect(getCopyExtension('mp3float')).toBe('.mp3');
    expect(getCopyExtension('opus')).toBe('.opus');
    expect(getCopyExtension('vorbis')).toBe('.mka');
    expect(getCopyExtension('pcm_s16le')).toBe('.mka');
    expect(getCopyExtension('')).toBe('.mka');

    expect(getOutputExtension('wav')).toBe('.wav');
    expect(getOutputExtension('flac')).toBe('.flac');
    expect(getOutputExtension('mp3')).toBe('.mp3');
    expect(getOutputExtension('m4a')).toBe('.m4a');
    expect(getOutputExtension('copy', 'aac')).toBe('.m4a');
  });

  it('sanitizes filenames while preserving spaces and Tamil/Unicode characters', () => {
    expect(sanitizeOutputStem('Video: "Test"? / #1')).toBe('Video_ _Test__ _ #1');
    expect(sanitizeOutputStem('தமிழ் பாட்காஸ்ட் 01')).toBe('தமிழ் பாட்காஸ்ட் 01');
    expect(sanitizeOutputStem('***')).toBe('___');
    expect(sanitizeOutputStem('')).toBe('extracted-audio');
  });

  it('parses FFmpeg progress, yt-dlp progress, URLs, and errors cleanly', () => {
    expect(parseFfmpegAudioProgressSeconds('out_time_us=12500000\n')).toBeCloseTo(12.5);
    expect(parseFfmpegAudioProgressSeconds('size= 128kB time=00:01:05.50 bitrate=100k')).toBeCloseTo(65.5);
    expect(parseYtdlpProgressPercent('[download]  47.8% of 15.20MiB at 2.1MiB/s ETA 00:03')).toBeCloseTo(47.8);
    expect(isValidVideoUrl('https://www.youtube.com/watch?v=abc')).toBe(true);
    expect(isValidVideoUrl('ftp://invalid')).toBe(false);
    expect(classifyAudioExtractError("Stream map '0:a:0' matches no streams", 1)).toMatch(/no audio stream/i);
  });

  it('builds valid Tamil & Tanglish SRT captions from Whisper segments', () => {
    const srtTa = buildSrtFromSegments(
      [{ start: 0.5, end: 2.75, text: 'வணக்கம்', en_text: 'Vanakkam' }],
      'tamil'
    );
    expect(srtTa).toContain('00:00:00,500 --> 00:00:02,750');
    expect(srtTa).toContain('வணக்கம்');

    const srtEn = buildSrtFromSegments(
      [{ start: 0.5, end: 2.75, text: 'வணக்கம்', en_text: 'Vanakkam' }],
      'tanglish'
    );
    expect(srtEn).toContain('Vanakkam');
  });
});

describe('audioExtract filesystem, conflicts & settings persistence', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'llbs-audio-test-'));
    setSettingsPathOverride(path.join(tmpDir, 'settings.json'));
  });

  afterEach(() => {
    setSettingsPathOverride(null);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('generates auto-renamed unique output filenames on collision', () => {
    const base = path.join(tmpDir, 'clip.wav');
    fs.writeFileSync(base, 'a');
    const first = resolveUniqueOutputPath(base);
    expect(path.basename(first)).toBe('clip (1).wav');
    fs.writeFileSync(first, 'b');
    const second = resolveUniqueOutputPath(base);
    expect(path.basename(second)).toBe('clip (2).wav');
  });

  it('scans folders and expands dropped files & folders filtering supported extensions', () => {
    const sub = path.join(tmpDir, 'batch');
    fs.mkdirSync(sub, { recursive: true });
    fs.writeFileSync(path.join(sub, 'a.mp4'), '1');
    fs.writeFileSync(path.join(sub, 'b.MOV'), '2');
    fs.writeFileSync(path.join(sub, 'c.avi'), '3');
    fs.writeFileSync(path.join(sub, 'd.m4v'), '4');
    fs.writeFileSync(path.join(sub, 'note.txt'), 'skip');

    const scanned = scanVideoFolder(sub);
    expect(scanned).toHaveLength(4);

    const dropped = expandDroppedPaths([sub, path.join(sub, 'note.txt')]);
    expect(dropped.files).toHaveLength(4);
    expect(dropped.skipped).toEqual(['note.txt']);
  });

  it('detects bundled/system ffmpeg & ffprobe cleanly', () => {
    const tools = resolveAudioTools();
    expect(tools.ffmpegAvailable).toBe(true);
    expect(tools.ffprobeAvailable).toBe(true);
    expect(tools.ffmpegPath).toBeTruthy();
    expect(tools.ffprobePath).toBeTruthy();
  });

  it('persists last used Audio Extract format, options, and output folder', () => {
    saveSettings({
      audioExtract: {
        format: 'flac',
        normalizeLoudness: true,
        monoMixdown: true,
        sampleRate: '16000',
        removeNoise: true,
        outputFolder: tmpDir,
        conflictPolicy: 'rename',
        timelineScope: 'cut',
      },
    });
    const reloaded = loadSettings();
    expect(reloaded.settings.audioExtract).toEqual({
      format: 'flac',
      normalizeLoudness: true,
      monoMixdown: true,
      sampleRate: '16000',
      removeNoise: true,
      outputFolder: tmpDir,
      conflictPolicy: 'rename',
      timelineScope: 'cut',
    });
  });
});
