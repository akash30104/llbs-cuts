import { type ChildProcess, execFileSync } from 'node:child_process';
import { logger } from './logger';

const activeChildren = new Set<ChildProcess>();

/**
 * Registers a spawned child process (ffmpeg, ffprobe, python) so it can be
 * terminated cleanly when the app quits.
 */
export function registerChildProcess<T extends ChildProcess>(proc: T): T {
  activeChildren.add(proc);
  const cleanup = () => {
    activeChildren.delete(proc);
  };
  proc.once('exit', cleanup);
  proc.once('close', cleanup);
  proc.once('error', cleanup);
  return proc;
}

/**
 * Terminates a child process and its entire process tree.
 * On Windows, SIGTERM does not kill child trees (e.g. python -> ffmpeg),
 * so taskkill /T /F is used.
 */
export function killProcessTree(proc: ChildProcess | null | undefined): void {
  if (!proc) return;
  const pid = proc.pid;
  if (!pid || proc.killed) {
    activeChildren.delete(proc);
    return;
  }

  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
        stdio: 'ignore',
        timeout: 3000,
      });
    } catch {
      try {
        proc.kill('SIGKILL');
      } catch {
        // already exited
      }
    }
  } else {
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {
      try {
        proc.kill('SIGTERM');
      } catch {
        // already exited
      }
    }
  }
  activeChildren.delete(proc);
}

/**
 * Kills all registered child processes (ffmpeg, ffprobe, python) synchronously
 * during app quit.
 */
export function killAllChildProcesses(): void {
  if (activeChildren.size === 0) return;
  logger.info(`Terminating ${activeChildren.size} active child process(es) on quit.`);
  for (const proc of Array.from(activeChildren)) {
    killProcessTree(proc);
  }
  activeChildren.clear();
}
