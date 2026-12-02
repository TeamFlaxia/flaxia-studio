// Flaxia Linux runtime on top of unkernel (TeamFlaxia/unkernel fork).
//
// No container2wasm, no WASI, no custom worker, no base64 sentinel sync, no
// one-shot fallback, no compatibility shims. The VM is a single persistent
// kernel; a real Linux kernel runs as wasm and only the aarch64 user space is
// emulated. The workspace is mounted at /workspace via unkernel MemoryFs
// (unkernel is source-of-truth inside the guest; we re-read the mount after
// each command to keep the editor workspace in sync).
//
// Requires JSPI + cross-origin isolation; browser lower bound is unkernel's
// (checkSupport()). No networking is passed: no server, offline by default.

import { checkSupport, createKernel, type KernelInstance, MemoryFs, type Subprocess } from 'unkernel/web';
import { bytesToBase64 } from '../fs/base64';
import type { Workspace } from '../fs/workspace';

/** NextraOS: Debian 13 aarch64 + gcc/git/python3, served same-origin. Built in TeamFlaxia/unkernel. */
export const NEXTRAOS_DISTRO_URL = `${import.meta.env.BASE_URL}nextra.erofs`;
const WORKSPACE_MOUNT = '/workspace'; // guest mount point; mem root '/' maps to it
const COMMAND_TIMEOUT_MS = 10 * 60 * 1000;

export type LinuxState = 'idle' | 'loading' | 'ready' | 'running' | 'error';

export interface LinuxProgress {
  phase: string;
  loaded: number;
  total: number;
}

export interface LinuxStatus {
  state: LinuxState;
  label: string;
  detail: string;
  progress: LinuxProgress | null;
}

export interface LinuxFile {
  path: string;
  content: string;
  binary?: boolean;
}

export interface LinuxRunResult {
  files: LinuxFile[];
  exitCode: number;
  durationMs: number;
}

export class LinuxRuntime {
  private vm: KernelInstance | null = null;
  private mem: MemoryFs | null = null;
  private state: LinuxState = 'idle';
  private label = 'NextraOS';
  private detail = 'Not booted';
  private progress: LinuxProgress | null = null;
  private readonly listeners = new Set<(status: LinuxStatus) => void>();

  subscribe(listener: (status: LinuxStatus) => void): () => void {
    this.listeners.add(listener);
    listener(this.status());
    return () => this.listeners.delete(listener);
  }

  status(): LinuxStatus {
    return { state: this.state, label: this.label, detail: this.detail, progress: this.progress };
  }

  isReady(): boolean {
    return this.state === 'ready' || this.state === 'running';
  }

  async boot(onOutput: (text: string) => void = () => {}, workspace?: Workspace): Promise<LinuxRunResult> {
    if (this.state === 'loading' || this.state === 'running') {
      throw new Error('Linux is already starting or running a command.');
    }
    if (this.vm) {
      return this.run('uname -a && echo ready', '', onOutput, workspace);
    }
    this.setState('loading', this.label, 'Checking support…');
    const support = await checkSupport();
    if (!support.ok) {
      const message = `unkernel unsupported: ${support.problems.join('; ')}`;
      this.setState('error', this.label, message);
      throw new Error(message);
    }
    try {
      this.setState('loading', this.label, 'Booting NextraOS…');
      const mem = new MemoryFs();
      this.mem = mem;
      if (workspace) await syncWorkspaceToGuest(mem, workspace);
      const vm = await createKernel({
        // kernel: default bundled unkernel.wasm (same-origin), handled by unkernel
        distro: NEXTRAOS_DISTRO_URL,
        mounts: { [WORKSPACE_MOUNT]: mem },
        // No `net`: no server, offline. CSP/JSPI are unkernel's requirements.
        onProgress: (p) => {
          this.progress = {
            phase: p.stage,
            loaded: 'loaded' in p ? p.loaded : 0,
            total: 'total' in p ? p.total : 0,
          };
          this.setState('loading', this.label, this.progress.phase);
        },
      });
      this.vm = vm;
      const result = await this.run('uname -a', '', onOutput, workspace);
      this.setState('ready', this.label, 'Ready · NextraOS');
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.dispose();
      this.setState('error', this.label, message);
      throw error;
    }
  }

  async run(
    command: string,
    cwd: string,
    onOutput: (text: string) => void,
    workspace?: Workspace,
  ): Promise<LinuxRunResult> {
    const vm = this.vm;
    const mem = this.mem;
    if (!vm || !mem) throw new Error('Boot Linux before running commands.');
    this.setState('running', this.label, `Running: ${command.slice(0, 48)}`);
    const startedAt = performance.now();
    await syncWorkspaceToGuest(mem, workspace);
    const dir = cwd ? `${WORKSPACE_MOUNT}/${cwd}` : WORKSPACE_MOUNT;
    let exitCode = 0;
    try {
      const sh: Subprocess = await vm.spawn('sh', ['-c', command], {
        pty: false,
        cwd: dir,
        user: 'root',
        timeout: COMMAND_TIMEOUT_MS,
      });
      await closeStdin(sh);
      await Promise.all([pump(sh.stdout, onOutput), pump(sh.stderr, onOutput)]);
      const end = await sh.ended;
      exitCode = end.type === 'exit' ? end.code : end.type === 'signal' ? 128 + end.signal : 1;
    } finally {
      this.setState('ready', this.label, 'Ready · NextraOS');
    }
    return {
      files: collectFiles(mem, '/'),
      exitCode,
      durationMs: Math.round(performance.now() - startedAt),
    };
  }

  dispose(): void {
    this.vm?.stop();
    this.vm = null;
    this.mem = null;
    this.progress = null;
    this.setState('idle', this.label, 'Not booted');
  }

  private setState(state: LinuxState, label: string, detail: string): void {
    this.state = state;
    this.label = label;
    this.detail = detail;
    const status = this.status();
    for (const listener of this.listeners) listener(status);
    window.dispatchEvent(new CustomEvent<LinuxStatus>('flaxia:linux-status', { detail: status }));
  }
}

async function closeStdin(sh: Subprocess): Promise<void> {
  try {
    await sh.stdin.close();
  } catch {
    // stdin may already be closed.
  }
}

async function pump(stream: ReadableStream<Uint8Array>, onOutput: (text: string) => void): Promise<void> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value?.byteLength) onOutput(decoder.decode(value, { stream: true }));
    }
  } finally {
    reader.releaseLock();
  }
}

async function syncWorkspaceToGuest(mem: MemoryFs, workspace?: Workspace): Promise<void> {
  for (const entry of mem.readdir('/')) mem.rm(`/${entry.name}`, { recursive: true, force: true });
  if (!workspace) return;
  for (const path of workspace.filePaths()) {
    const entry = workspace.get(path);
    if (entry?.type !== 'file') continue;
    const target = `/${path}`;
    if (entry.binary) {
      const bytes = await workspace.readBinary(path);
      mem.writeFile(target, bytes ?? new Uint8Array(0), { mode: 0o755 });
    } else {
      mem.writeFile(target, entry.content ?? '');
    }
  }
}

function collectFiles(mem: MemoryFs, root: string): LinuxFile[] {
  const files: LinuxFile[] = [];
  const walk = (dir: string, prefix: string): void => {
    let entries: ReturnType<MemoryFs['readdir']>;
    try {
      entries = mem.readdir(dir);
    } catch {
      return;
    }
    for (const entry of entries) {
      const name = entry.name;
      if (name === '.' || name === '..') continue;
      const full = `${dir}/${name}`;
      const rel = prefix ? `${prefix}/${name}` : name;
      if (rel === '.flaxia' || rel.startsWith('.flaxia/')) continue;
      if (entry.type === 'dir') walk(full, rel);
      else if (entry.type === 'file') {
        let bytes: Uint8Array;
        try {
          bytes = mem.readFile(full);
        } catch {
          continue;
        }
        if (isUtf8Text(bytes)) files.push({ path: rel, content: new TextDecoder().decode(bytes) });
        else files.push({ path: rel, content: bytesToBase64(bytes), binary: true });
      }
    }
  };
  walk(root, '');
  return files;
}

function isUtf8Text(bytes: Uint8Array): boolean {
  // Treat anything containing a NUL as binary; otherwise attempt strict UTF-8.
  if (bytes.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}
