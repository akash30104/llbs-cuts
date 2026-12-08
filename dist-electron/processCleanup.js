"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerChildProcess = registerChildProcess;
exports.killProcessTree = killProcessTree;
exports.killAllChildProcesses = killAllChildProcesses;
const node_child_process_1 = require("node:child_process");
const logger_1 = require("./logger");
const activeChildren = new Set();
/**
 * Registers a spawned child process (ffmpeg, ffprobe, python) so it can be
 * terminated cleanly when the app quits.
 */
function registerChildProcess(proc) {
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
function killProcessTree(proc) {
    if (!proc)
        return;
    const pid = proc.pid;
    if (!pid || proc.killed) {
        activeChildren.delete(proc);
        return;
    }
    if (process.platform === 'win32') {
        try {
            (0, node_child_process_1.execFileSync)('taskkill', ['/PID', String(pid), '/T', '/F'], {
                stdio: 'ignore',
                timeout: 3000,
            });
        }
        catch {
            try {
                proc.kill('SIGKILL');
            }
            catch {
                // already exited
            }
        }
    }
    else {
        try {
            process.kill(-pid, 'SIGTERM');
        }
        catch {
            try {
                proc.kill('SIGTERM');
            }
            catch {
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
function killAllChildProcesses() {
    if (activeChildren.size === 0)
        return;
    logger_1.logger.info(`Terminating ${activeChildren.size} active child process(es) on quit.`);
    for (const proc of Array.from(activeChildren)) {
        killProcessTree(proc);
    }
    activeChildren.clear();
}
//# sourceMappingURL=processCleanup.js.map