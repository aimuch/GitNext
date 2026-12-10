/**
 * Bring a VPN up before connecting to an SSH host that needs one.
 *
 * Two kinds:
 * - `system`: a VPN service known to macOS (`scutil --nc`): IKEv2 / IPSec / L2TP set up in System Settings and
 *   Network Extension VPN apps (Tailscale, WireGuard, ...). Credentials and 2FA prompts stay with macOS / the app.
 * - `command`: any shell command, for clients that ship a CLI (AnyConnect, GlobalProtect, openconnect, sshuttle,
 *   `tailscale up`, ...). It may return once the VPN is up, or keep running in the foreground.
 *
 * Before starting anything the first SSH hop is probed: when it already answers with an SSH banner (office network,
 * VPN already on) nothing is started. A plain TCP connect is not enough, because proxy tools that capture traffic
 * (Surge, ClashX, ...) accept every connection and only fail later.
 */
import { ChildProcess, execFile, spawn } from 'child_process';
import * as net from 'net';

export type VpnMode = 'system' | 'command';

export interface HostVpnConfig {
  mode: VpnMode;
  /** System VPN: service ID from `scutil --nc list` (a name works too). */
  service?: string;
  /** System VPN: the service's name when it was chosen, shown in the UI and used if the ID no longer exists. */
  serviceName?: string;
  /** Custom: shell command that brings the VPN up. */
  command?: string;
  /** Custom: shell command that takes it down again (used with `disconnectWhenIdle`). */
  disconnectCommand?: string;
  /** Take the VPN down once no connected host needs it any more, if GitNext brought it up. */
  disconnectWhenIdle?: boolean;
}

export interface SystemVpnService {
  id: string;
  name: string;
  /** Connected, Disconnected, Connecting, Disconnecting, Invalid, ... */
  status: string;
  /** e.g. `VPN (io.tailscale.ipn.macsys)`, `IPSec`, `PPP (L2TP)` */
  kind: string;
  enabled: boolean;
}

export interface VpnReachTarget {
  host: string;
  port: number;
}

/** Validate a VPN setting from the UI, a stored file or a backup. Returns undefined for "no VPN". */
export function normalizeVpnConfig(input: unknown): HostVpnConfig | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const raw = input as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const disconnectWhenIdle = raw.disconnectWhenIdle === true;
  if (raw.mode === 'system') {
    const service = str(raw.service, 200);
    if (!service) return undefined;
    const serviceName = str(raw.serviceName, 200);
    return { mode: 'system', service, ...(serviceName ? { serviceName } : {}), ...(disconnectWhenIdle ? { disconnectWhenIdle } : {}) };
  }
  if (raw.mode === 'command') {
    const command = str(raw.command, 2000);
    if (!command) return undefined;
    const disconnectCommand = str(raw.disconnectCommand, 2000);
    return { mode: 'command', command, ...(disconnectCommand ? { disconnectCommand } : {}), ...(disconnectWhenIdle ? { disconnectWhenIdle } : {}) };
  }
  return undefined;
}

/** Parse `scutil --nc list`. */
export function parseScutilNcList(output: string): SystemVpnService[] {
  const services: SystemVpnService[] = [];
  const re = /^\s*(\*?)\s*\(([^)]*)\)\s+([0-9A-Fa-f-]{36})\s+(.*?)\s+"((?:[^"\\]|\\.)*)"/;
  for (const line of output.split(/\r?\n/)) {
    const m = line.match(re);
    if (!m) continue;
    services.push({ enabled: m[1] === '*', status: m[2].trim(), id: m[3], kind: m[4].trim(), name: m[5].replace(/\\(.)/g, '$1') });
  }
  return services;
}

/** Identity of a VPN: hosts with the same one share it (one start, one stop). */
export function vpnKey(cfg: HostVpnConfig): string {
  return cfg.mode === 'system' ? 'system:' + (cfg.service || '') : 'command:' + (cfg.command || '');
}

export function describeVpn(cfg: HostVpnConfig): string {
  return cfg.mode === 'system' ? `VPN "${cfg.serviceName || cfg.service}"` : 'the VPN command';
}

export interface VpnDeps {
  platform: NodeJS.Platform;
  exec(file: string, args: string[], timeoutMs: number): Promise<string>;
  /** Start a shell command; resolves with its exit code, or stays pending while it keeps running. */
  spawnShell(command: string): { exited: Promise<{ code: number | null; output: string }>; child: ChildProcess | null; stop(): void };
  /** True when `host:port` answers with an SSH banner within the timeout. */
  probeSsh(target: VpnReachTarget, timeoutMs: number): Promise<boolean>;
  sleep(ms: number): Promise<void>;
  now(): number;
}

const SCUTIL = '/usr/sbin/scutil';

export const VPN_TIMINGS = {
  /** First probe: is the host reachable without (another) VPN? */
  initialProbeMs: 2500,
  /** How long a VPN may take to come up (includes the user answering a credentials / 2FA prompt). */
  connectTimeoutMs: 45000,
  /** A system VPN that reports Disconnected this long after being started has failed. */
  systemStartGraceMs: 8000,
  pollMs: 500,
  /** After the VPN reports connected: wait this long for routes to the host to work. */
  reachableTimeoutMs: 10000,
  probeMs: 2000
};

function tail(text: string, max = 400): string {
  const t = text.trim();
  return t.length > max ? '…' + t.slice(-max) : t;
}

export const defaultVpnDeps: VpnDeps = {
  platform: process.platform,
  exec(file, args, timeoutMs) {
    return new Promise((resolve, reject) => {
      execFile(file, args, { timeout: timeoutMs, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
        if (err) reject(new Error(tail(String(stderr || '')) || err.message));
        else resolve(String(stdout));
      });
    });
  },
  spawnShell(command) {
    // A login shell, so the PATH from the user's profile applies (apps started from the Dock get a minimal PATH)
    const isWin = process.platform === 'win32';
    const shell = isWin ? 'cmd.exe' : process.env.SHELL || '/bin/sh';
    const args = isWin ? ['/d', '/s', '/c', command] : ['-l', '-c', command];
    let output = '';
    let child: ChildProcess | null = null;
    const exited = new Promise<{ code: number | null; output: string }>((resolve) => {
      try {
        child = spawn(shell, args, { stdio: ['ignore', 'pipe', 'pipe'], detached: !isWin, windowsHide: true });
      } catch (err) {
        resolve({ code: -1, output: err instanceof Error ? err.message : String(err) });
        return;
      }
      const collect = (chunk: Buffer) => {
        output = (output + chunk.toString('utf8')).slice(-4000);
      };
      child.stdout?.on('data', collect);
      child.stderr?.on('data', collect);
      child.on('error', (err) => resolve({ code: -1, output: output + err.message }));
      child.on('close', (code) => resolve({ code, output }));
    });
    return {
      exited,
      get child() {
        return child;
      },
      stop() {
        const c = child as ChildProcess | null;
        if (!c || c.exitCode !== null || c.pid === undefined) return;
        try {
          if (process.platform === 'win32') c.kill();
          else process.kill(-c.pid, 'SIGTERM');
        } catch (_) {
          try {
            c.kill();
          } catch (_) {}
        }
      }
    };
  },
  probeSsh(target, timeoutMs) {
    return new Promise((resolve) => {
      let done = false;
      let received = '';
      const socket = net.connect({ host: target.host, port: target.port });
      const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        socket.destroy();
        resolve(ok);
      };
      const timer = setTimeout(() => finish(false), timeoutMs);
      socket.on('data', (chunk) => {
        received += chunk.toString('latin1');
        if (received.includes('SSH-')) finish(true);
        else if (received.length > 8192) finish(false);
      });
      socket.on('error', () => finish(false));
      socket.on('close', () => finish(false));
    });
  },
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now()
};

interface VpnUser {
  key: string;
  cfg: HostVpnConfig;
}

export class VpnManager {
  private readonly inFlight = new Map<string, Promise<void>>();
  /** VPNs GitNext brought up (and may take down again), by vpnKey. */
  private readonly startedByUs = new Set<string>();
  /** Foreground VPN commands still running, by vpnKey. */
  private readonly runningCommands = new Map<string, { stop(): void }>();
  /** Connected hosts that needed a VPN. */
  private readonly users = new Map<string, VpnUser>();

  constructor(private readonly deps: VpnDeps = defaultVpnDeps) {}

  public async listSystemServices(): Promise<SystemVpnService[]> {
    if (this.deps.platform !== 'darwin') return [];
    return parseScutilNcList(await this.deps.exec(SCUTIL, ['--nc', 'list'], 5000));
  }

  /**
   * Make sure the VPN is up, without tracking a user (e.g. before opening an external terminal).
   * `onStarting` is called only when a VPN actually has to be started.
   */
  public async ensureUp(cfg: HostVpnConfig, reach?: VpnReachTarget, onStarting?: (what: string) => void): Promise<void> {
    const key = vpnKey(cfg);
    let pending = this.inFlight.get(key);
    if (!pending) {
      pending = this.bringUp(cfg, key, reach, onStarting).finally(() => {
        if (this.inFlight.get(key) === pending) this.inFlight.delete(key);
      });
      this.inFlight.set(key, pending);
    }
    await pending;
    // Hosts sharing a VPN may sit behind different routes: give this host's own first hop a moment too
    if (reach) await this.waitReachable(reach, VPN_TIMINGS.reachableTimeoutMs);
  }

  /** ensureUp, and remember that `hostId` relies on the VPN until release(hostId). */
  public async acquire(hostId: string, cfg: HostVpnConfig, reach?: VpnReachTarget, onStarting?: (what: string) => void): Promise<void> {
    await this.ensureUp(cfg, reach, onStarting);
    this.users.set(hostId, { key: vpnKey(cfg), cfg });
  }

  /** `hostId` no longer needs its VPN: take the VPN down if nothing else uses it and the host asked for that. */
  public release(hostId: string): void {
    const user = this.users.get(hostId);
    if (!user) return;
    this.users.delete(hostId);
    for (const other of this.users.values()) if (other.key === user.key) return;
    if (!user.cfg.disconnectWhenIdle || !this.startedByUs.has(user.key)) return;
    this.startedByUs.delete(user.key);
    void this.takeDown(user.cfg, user.key).catch(() => {});
  }

  /** On quit: stop foreground VPN commands this app started when their hosts asked for it. */
  public releaseAll(): void {
    for (const hostId of Array.from(this.users.keys())) this.release(hostId);
  }

  public isTracked(hostId: string): boolean {
    return this.users.has(hostId);
  }

  private async takeDown(cfg: HostVpnConfig, key: string): Promise<void> {
    if (cfg.mode === 'system') {
      const service = await this.findService(cfg);
      if (service) await this.deps.exec(SCUTIL, ['--nc', 'stop', service.id], 10000);
      return;
    }
    const running = this.runningCommands.get(key);
    if (cfg.disconnectCommand) {
      const run = this.deps.spawnShell(cfg.disconnectCommand);
      await Promise.race([run.exited, this.deps.sleep(30000)]);
    }
    if (running) {
      running.stop();
      this.runningCommands.delete(key);
    }
  }

  private async bringUp(cfg: HostVpnConfig, key: string, reach: VpnReachTarget | undefined, onStarting?: (what: string) => void): Promise<void> {
    if (cfg.mode === 'system') {
      if (this.deps.platform !== 'darwin') throw new Error('System VPN services can only be controlled on macOS. Use a VPN command instead.');
      const service = await this.findService(cfg);
      if (!service) {
        throw new Error(`${describeVpn(cfg)} was not found. Check System Settings → VPN, or choose another VPN for this host.`);
      }
      if (service.status === 'Connected') return;
      if (reach && (await this.deps.probeSsh(reach, VPN_TIMINGS.initialProbeMs))) return;
      onStarting?.(`VPN "${service.name}"`);
      await this.deps.exec(SCUTIL, ['--nc', 'start', service.id], 10000);
      this.startedByUs.add(key);
      await this.waitSystemConnected(service);
      return;
    }

    const running = this.runningCommands.get(key);
    if (running) {
      // A foreground command we started earlier is still up: just wait for the host below
      return;
    }
    if (reach && (await this.deps.probeSsh(reach, VPN_TIMINGS.initialProbeMs))) return;
    onStarting?.('the VPN command');
    const run = this.deps.spawnShell(cfg.command || '');
    this.startedByUs.add(key);
    const deadline = this.deps.now() + VPN_TIMINGS.connectTimeoutMs;
    let exitResult: { code: number | null; output: string } | null = null;
    void run.exited.then((r) => {
      exitResult = r;
    });
    while (this.deps.now() < deadline) {
      if (exitResult) {
        const r = exitResult as { code: number | null; output: string };
        if (r.code !== 0) {
          this.startedByUs.delete(key);
          throw new Error(`The VPN command failed (exit code ${r.code}).${r.output.trim() ? '\n' + tail(r.output) : ''}`);
        }
        return; // returned successfully: the VPN runs on its own now
      }
      // Still running: a foreground client (sshuttle, openconnect, ...) is up once the host answers
      if (reach && (await this.deps.probeSsh(reach, VPN_TIMINGS.probeMs))) {
        this.runningCommands.set(key, run);
        void run.exited.then(() => {
          if (this.runningCommands.get(key) === run) this.runningCommands.delete(key);
        });
        return;
      }
      await this.deps.sleep(VPN_TIMINGS.pollMs);
    }
    run.stop();
    this.startedByUs.delete(key);
    throw new Error(`The VPN command did not bring the network up within ${Math.round(VPN_TIMINGS.connectTimeoutMs / 1000)} s.`);
  }

  private async findService(cfg: HostVpnConfig): Promise<SystemVpnService | undefined> {
    const services = await this.listSystemServices();
    return services.find((s) => s.id === cfg.service) || services.find((s) => s.name === (cfg.serviceName || cfg.service));
  }

  private async systemStatus(id: string): Promise<string> {
    const out = await this.deps.exec(SCUTIL, ['--nc', 'status', id], 5000);
    return (out.split(/\r?\n/)[0] || '').trim();
  }

  private async waitSystemConnected(service: SystemVpnService): Promise<void> {
    const started = this.deps.now();
    let status = '';
    while (this.deps.now() - started < VPN_TIMINGS.connectTimeoutMs) {
      status = await this.systemStatus(service.id).catch(() => status);
      if (status === 'Connected') return;
      if (status === 'Disconnected' && this.deps.now() - started > VPN_TIMINGS.systemStartGraceMs) {
        throw new Error(`VPN "${service.name}" could not connect (it is Disconnected again). Check its settings or credentials.`);
      }
      await this.deps.sleep(VPN_TIMINGS.pollMs);
    }
    throw new Error(`VPN "${service.name}" did not connect within ${Math.round(VPN_TIMINGS.connectTimeoutMs / 1000)} s (status: ${status || 'unknown'}).`);
  }

  /** Best effort: wait for the host's SSH port to answer, so the first SSH attempt doesn't race the VPN's routes. */
  private async waitReachable(reach: VpnReachTarget, timeoutMs: number): Promise<boolean> {
    const deadline = this.deps.now() + timeoutMs;
    while (true) {
      if (await this.deps.probeSsh(reach, VPN_TIMINGS.probeMs)) return true;
      if (this.deps.now() >= deadline) return false;
      await this.deps.sleep(VPN_TIMINGS.pollMs);
    }
  }
}

export const vpnManager = new VpnManager();
