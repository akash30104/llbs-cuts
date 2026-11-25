import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { probeVideo } = require('../dist-electron/ffmpeg.js');
const ffmpegBin = require('ffmpeg-static');

const BRIDGE_FILE = path.join(os.homedir(), 'Library', 'Application Support', 'LLBS Cuts', 'mcp-bridge.json');
const PROJECT_DIR = path.resolve(import.meta.dirname, '..');

function runFfmpegSyncArgs(args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegBin, args, { stdio: 'ignore' });
    proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
    proc.on('error', reject);
  });
}

function waitForTcp(host, port, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const attempt = () => {
      const sock = net.createConnection({ host, port }, () => {
        sock.end();
        resolve();
      });
      sock.on('error', () => {
        sock.destroy();
        if (Date.now() - start > timeoutMs) {
          reject(new Error(`WebSocket port ${port} not ready within ${timeoutMs}ms`));
          return;
        }
        setTimeout(attempt, 150);
      });
    };
    attempt();
  });
}

async function waitForAppBridge(timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (fs.existsSync(BRIDGE_FILE)) {
      try {
        const info = JSON.parse(fs.readFileSync(BRIDGE_FILE, 'utf8'));
        if (typeof info.port === 'number' && info.token) {
          await waitForTcp('127.0.0.1', info.port, 3000);
          return info;
        }
      } catch {
        // retry
      }
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Timed out waiting for Electron WebSocket bridge.');
}

async function main() {
  if (fs.existsSync(BRIDGE_FILE)) {
    fs.unlinkSync(BRIDGE_FILE);
  }

  const electronBin = path.join(PROJECT_DIR, 'node_modules', '.bin', 'electron');
  const appProc = spawn(electronBin, ['.'], {
    cwd: PROJECT_DIR,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const cleanup = () => {
    if (appProc.pid) {
      try {
        process.kill(-appProc.pid, 'SIGTERM');
      } catch {
        // already exited
      }
    }
  };

  const hardTimeout = setTimeout(() => {
    console.error('FAIL: Live MCP test exceeded 60-second timeout');
    cleanup();
    process.exit(1);
  }, 60_000);

  let client;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'llbs-cuts-p3-'));
  const results = [];
  const record = (name, ok, detail = '') => {
    results.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}${detail ? ' — ' + detail : ''}`);
  };

  try {
    const info = await waitForAppBridge(15_000);
    record('app_startup_ws_ready', true, `port ${info.port}`);

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: ['dist-mcp/server.js'],
      cwd: PROJECT_DIR,
    });
    client = new Client({ name: 'phase3-e2e', version: '1.0.0' });
    await client.connect(transport);

    const list = await client.listTools();
    assert.strictEqual(list.tools.length, 19);
    record('list_tools', true, `${list.tools.length} tools`);

    const call = async (name, args = {}) => {
      const r = await client.callTool({ name, arguments: args });
      const text = r.content[0]?.text ?? '';
      return { isError: Boolean(r.isError), text, data: r.isError ? null : JSON.parse(text) };
    };

    await call('set_cursor_speed', { speed: 'fast' });

    // 1. list_presets
    let r = await call('list_presets');
    assert(!r.isError && r.data.length >= 6);
    record('list_presets', true, `${r.data.length} presets`);

    // 2. create_preset_from_reference
    let refVid = process.env.LLBS_TEST_REF_VIDEO;
    if (!refVid) {
      refVid = path.join(tmpDir, 'ref_9x16.mp4');
      await runFfmpegSyncArgs([
        '-y',
        '-f', 'lavfi', '-i', 'color=c=red:size=1080x1920:rate=30:duration=1.2',
        '-f', 'lavfi', '-i', 'color=c=blue:size=1080x1920:rate=30:duration=1.5',
        '-f', 'lavfi', '-i', 'color=c=green:size=1080x1920:rate=30:duration=1.2',
        '-f', 'lavfi', '-i', 'color=c=yellow:size=1080x1920:rate=30:duration=1.5',
        '-f', 'lavfi', '-i', 'color=c=purple:size=1080x1920:rate=30:duration=1.6',
        '-filter_complex', '[0:v][1:v][2:v][3:v][4:v]concat=n=5:v=1:a=0[v]',
        '-map', '[v]', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
        refVid,
      ]);
    }
    r = await call('create_preset_from_reference', { video_path: refVid, name: 'Fast Reel Test' });
    assert(!r.isError && r.data.crop.aspect === '9:16' && r.data.rhythm.shotLengths.length > 3);
    const newPresetId = r.data.id;
    record('create_preset_from_reference', true, `${r.data.name} (${r.data.rhythm.shotLengths.length} shots)`);

    // 3. get_preset
    r = await call('get_preset', { preset_id: newPresetId });
    assert(!r.isError && fs.existsSync(r.data.reference.thumbnailPath) && fs.existsSync(r.data.reference.previewPath));
    record('get_preset', true, 'thumbnail + preview verified');

    // 4. open_video & preview_preset
    let targetVid = process.env.LLBS_TEST_TARGET_VIDEO;
    if (!targetVid) {
      targetVid = path.join(tmpDir, 'target_940p.mp4');
      await runFfmpegSyncArgs([
        '-y', '-f', 'lavfi', '-i', 'testsrc=size=1672x940:rate=30:duration=4',
        '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', targetVid,
      ]);
    }
    r = await call('open_video', { path: targetVid });
    assert(!r.isError);
    r = await call('preview_preset', { preset_id: newPresetId });
    assert(!r.isError && r.data.plan.warnings.length > 0 && r.data.plan.targetCrop.width === 528);
    record('preview_preset', true, r.data.plan.summary);

    // 5. apply_preset (animated) + one-step undo
    r = await call('apply_preset', { preset_id: newPresetId });
    assert(!r.isError && r.data.crop.width === 528 && r.data.clips.length >= 2);
    record('apply_preset', true, `${r.data.clips.length} clips, crop ${r.data.crop.width}x${r.data.crop.height}`);

    r = await call('undo');
    assert(!r.isError && r.data.crop === null && r.data.clips.length === 1);
    record('undo_preset_single_step', true);

    // 6. Re-apply & export_video
    await call('apply_preset', { preset_id: newPresetId });
    const outPath = '/tmp/llbs_cuts_phase3_e2e.mp4';
    r = await call('export_video', { output_path: outPath });
    assert(!r.isError && fs.existsSync(outPath));
    const meta = await probeVideo(outPath);
    assert.strictEqual(meta.width, 528);
    assert.strictEqual(meta.height, 940);
    fs.unlinkSync(outPath);
    record('export_video', true, `${meta.width}x${meta.height}, ${meta.duration}s`);

    // 7. delete_preset protection + cleanup
    const badDel = await call('delete_preset', { preset_id: 'builtin-quick-15s-reel' });
    assert(badDel.isError);
    const goodDel = await call('delete_preset', { preset_id: newPresetId });
    assert(!goodDel.isError);
    record('delete_preset', true, 'built-in protected, custom deleted');
  } finally {
    clearTimeout(hardTimeout);
    if (client) {
      await client.close().catch(() => {});
    }
    cleanup();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('FAIL:', err instanceof Error ? err.stack : err);
  process.exit(1);
});
