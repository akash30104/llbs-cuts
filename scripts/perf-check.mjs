import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  getFfmpegPath,
  probeVideo,
  startFfmpegExport,
  startThumbnailStripGeneration,
} = require('../dist-electron/ffmpeg.js');

const PROJECT_DIR = path.resolve(import.meta.dirname, '..');
const BRIDGE_FILE = path.join(os.homedir(), 'Library', 'Application Support', 'LLBS Cuts', 'mcp-bridge.json');

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const p = spawn(getFfmpegPath(), args);
    let err = '';
    p.stderr.on('data', (d) => {
      err += d.toString();
    });
    p.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exit ${code}: ${err.slice(-300)}`));
    });
  });
}

function waitForTcp(host, port, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const attempt = () => {
      const sock = net.createConnection({ host, port }, () => {
        sock.end();
        resolve();
      });
      sock.on('error', () => {
        sock.destroy();
        if (Date.now() - start > timeoutMs) reject(new Error('TCP timeout'));
        else setTimeout(attempt, 50);
      });
    };
    attempt();
  });
}

async function measureStartupAndMemory() {
  if (fs.existsSync(BRIDGE_FILE)) fs.unlinkSync(BRIDGE_FILE);
  const t0 = performance.now();
  const electronBin = path.join(PROJECT_DIR, 'node_modules', '.bin', 'electron');
  const proc = spawn(electronBin, ['.'], {
    cwd: PROJECT_DIR,
    detached: true,
    stdio: 'ignore',
  });

  try {
    let info = null;
    while (performance.now() - t0 < 15000) {
      if (fs.existsSync(BRIDGE_FILE)) {
        info = JSON.parse(fs.readFileSync(BRIDGE_FILE, 'utf8'));
        await waitForTcp('127.0.0.1', info.port, 3000);
        break;
      }
      await new Promise((r) => setTimeout(r, 40));
    }
    const startupMs = Math.round(performance.now() - t0);
    await new Promise((r) => setTimeout(r, 800));

    // Read RSS memory for the Electron process tree via ps
    const psOut = await new Promise((resolve) => {
      const ps = spawn('ps', ['-o', 'rss=,comm=', '-p', String(proc.pid)]);
      let out = '';
      ps.stdout.on('data', (d) => (out += d.toString()));
      ps.on('close', () => resolve(out));
    });
    const rssKb = Number(psOut.trim().split(/\s+/)[0] || 0);
    console.log(`STARTUP: ${startupMs} ms | MAIN RSS: ${Math.round(rssKb / 1024)} MB`);
    return { startupMs, mainRssMb: Math.round(rssKb / 1024) };
  } finally {
    if (proc.pid) {
      try {
        process.kill(-proc.pid, 'SIGTERM');
      } catch {}
    }
  }
}

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'llbs-cuts-perf-'));
  try {
    await measureStartupAndMemory();

    // Generate lightweight synthetic fixtures via ultrafast testsrc/concat
    const base1080 = path.join(tmpDir, 'base_1080_10s.mp4');
    await runFfmpeg([
      '-y', '-f', 'lavfi', '-i', 'testsrc=size=1920x1080:rate=30:duration=10',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=10',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '30', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', base1080,
    ]);

    const makeConcatCopy = async (copies, outFile) => {
      const listFile = path.join(tmpDir, `${path.basename(outFile)}.txt`);
      fs.writeFileSync(listFile, Array.from({ length: copies }, () => `file '${base1080}'`).join('\n'));
      await runFfmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', outFile]);
    };

    const file5m = path.join(tmpDir, '5min_1080p.mp4');
    const file30m = path.join(tmpDir, '30min_1080p.mp4');
    const file4k = path.join(tmpDir, '4k_4s.mp4');
    const fileNoAudio = path.join(tmpDir, 'no_audio_5s.mp4');
    const fileVertical = process.env.PERF_VERTICAL_VIDEO || path.join(tmpDir, 'vertical_1080x1920_6s.mp4');

    await makeConcatCopy(30, file5m); // 300s = 5 min
    await makeConcatCopy(180, file30m); // 1800s = 30 min
    await runFfmpeg([
      '-y', '-f', 'lavfi', '-i', 'testsrc=size=3840x2160:rate=30:duration=4',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '30', '-pix_fmt', 'yuv420p', file4k,
    ]);
    await runFfmpeg([
      '-y', '-f', 'lavfi', '-i', 'testsrc=size=1280x720:rate=30:duration=5',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28', '-pix_fmt', 'yuv420p', fileNoAudio,
    ]);
    if (!process.env.PERF_VERTICAL_VIDEO) {
      await runFfmpeg([
        '-y', '-f', 'lavfi', '-i', 'testsrc=size=1080x1920:rate=30:duration=6',
        '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '30', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', fileVertical,
      ]);
    }

    const cases = [
      { label: '5-min 1080p', path: file5m, trimEnd: 5, crop: { x: 657, y: 0, width: 606, height: 1080 } },
      { label: '30-min 1080p', path: file30m, trimEnd: 5, crop: { x: 657, y: 0, width: 606, height: 1080 } },
      { label: '4K UHD', path: file4k, trimEnd: 3, crop: { x: 1314, y: 0, width: 1212, height: 2160 } },
      { label: 'Vertical Phone (9:16)', path: fileVertical, trimEnd: 5, crop: null },
      { label: 'No Audio (720p)', path: fileNoAudio, trimEnd: 4, crop: { x: 280, y: 0, width: 720, height: 720 } },
    ];

    for (const c of cases) {
      const tProbe0 = performance.now();
      const meta = await probeVideo(c.path);
      const probeMs = Math.round(performance.now() - tProbe0);

      const tThumb0 = performance.now();
      const thumbDir = path.join(tmpDir, 'thumbs_' + c.label.replace(/\W+/g, '_'));
      const thumbs = await startThumbnailStripGeneration(c.path, meta.duration, thumbDir, 8).promise;
      const thumbMs = Math.round(performance.now() - tThumb0);

      const outPath = path.join(tmpDir, 'out_' + c.label.replace(/\W+/g, '_') + '.mp4');
      const tExp0 = performance.now();
      await startFfmpegExport(
        {
          sourcePath: meta.sourcePath,
          duration: meta.duration,
          width: meta.width,
          height: meta.height,
          fps: meta.fps,
          hasAudio: meta.hasAudio,
          clips: [{ id: 'clip-1', start: 0, end: c.trimEnd }],
          crop: c.crop,
        },
        outPath,
        () => {},
        { crf: 18, hardwareAcceleration: false }
      ).promise;
      const exportMs = Math.round(performance.now() - tExp0);
      const outMeta = await probeVideo(outPath);
      assert(Math.abs(outMeta.duration - c.trimEnd) < 0.25);

      console.log(
        `${c.label}: ${meta.width}x${meta.height}, dur=${Math.round(meta.duration)}s, audio=${meta.hasAudio} | probe=${probeMs}ms | thumbs(${thumbs.length})=${thumbMs}ms | export(${c.trimEnd}s)=${exportMs}ms`
      );
    }

    // Also test thumbnail cancellation
    const cancelDir = path.join(tmpDir, 'thumbs_cancel');
    const thumbCtrl = startThumbnailStripGeneration(file30m, 1800, cancelDir, 8);
    setTimeout(() => thumbCtrl.cancel(), 50);
    const cancelledRes = await thumbCtrl.promise;
    assert.strictEqual(cancelledRes.length, 0);
    console.log('THUMBNAIL CANCELLATION: PASS');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
