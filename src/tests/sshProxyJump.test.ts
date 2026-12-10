import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { AuthContext, Server as SshServer, utils as sshUtils } from 'ssh2';
import { hostBridge, InputBoxRequest } from '../platform/hostBridge';
import { SshManager } from '../remote/sshManager';

type AuthCheck = (ctx: AuthContext) => boolean;

interface TestServer {
  server: SshServer;
  port: number;
  /** Auth methods that succeeded on this server, in order. */
  accepted: string[];
}

/** Minimal SSH server: custom auth, `direct-tcpip` forwarding (so it can act as a jump host) and a canned exec reply. */
function startServer(authOk: AuthCheck, methods: Array<'password' | 'publickey'>): Promise<TestServer> {
  const hostKey = sshUtils.generateKeyPairSync('ed25519');
  const accepted: string[] = [];
  const server = new SshServer({ hostKeys: [hostKey.private] }, (client) => {
    client.on('error', () => {});
    client.on('authentication', (ctx) => {
      if (authOk(ctx)) {
        accepted.push(ctx.method);
        return ctx.accept();
      }
      ctx.reject(methods);
    });
    client.on('ready', () => {
      client.on('tcpip', (accept, reject, info) => {
        const upstream = net.connect(info.destPort, info.destIP);
        upstream.once('error', () => reject());
        upstream.once('connect', () => {
          const stream = accept();
          stream.pipe(upstream).pipe(stream);
          stream.on('close', () => upstream.destroy());
          upstream.on('close', () => stream.end());
        });
      });
      client.on('session', (acceptSession) => {
        const session = acceptSession();
        session.on('exec', (acceptExec) => {
          const stream = acceptExec();
          stream.write('/home/tester\ngit version 2.47.0\n');
          stream.exit(0);
          stream.end();
        });
      });
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: (server.address() as net.AddressInfo).port, accepted }));
  });
}

function memorySecrets() {
  const map = new Map<string, string>();
  return {
    map,
    get: async (k: string) => map.get(k),
    store: async (k: string, v: string) => {
      map.set(k, v);
    },
    delete: async (k: string) => {
      map.delete(k);
    },
    onDidChange: () => ({ dispose() {} })
  };
}

describe('SSH connections: ProxyJump chains and VPN', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gitnext-proxyjump-'));
  const savedEnv = { HOME: process.env.HOME, SSH_AUTH_SOCK: process.env.SSH_AUTH_SOCK };
  const servers: TestServer[] = [];
  const prompts: InputBoxRequest[] = [];
  let manager: SshManager;

  // Second hop authenticates with an encrypted key file whose passphrase is not saved (so it must be prompted)
  const hop2Key = sshUtils.generateKeyPairSync('ed25519', { passphrase: 'hop2-pass', cipher: 'aes256-ctr', rounds: 4 });
  const hop2PubKey = sshUtils.parseKey(hop2Key.public);
  const hop2KeyPath = path.join(tmp, 'hop2_id_ed25519');

  before(() => {
    // Keep the user's real ~/.ssh (config, keys, known_hosts) and agent out of the test
    process.env.HOME = path.join(tmp, 'home');
    fs.mkdirSync(process.env.HOME, { recursive: true });
    delete process.env.SSH_AUTH_SOCK;
    fs.writeFileSync(hop2KeyPath, hop2Key.private, { mode: 0o600 });
  });

  after(() => {
    manager?.disconnectAll();
    for (const s of servers) s.server.close();
    hostBridge.setHandlers({});
    if (savedEnv.HOME === undefined) delete process.env.HOME;
    else process.env.HOME = savedEnv.HOME;
    if (savedEnv.SSH_AUTH_SOCK !== undefined) process.env.SSH_AUTH_SOCK = savedEnv.SSH_AUTH_SOCK;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('runs the host\'s VPN command first and connects once the network is up', async () => {
    // The "VPN" is a command that makes the SSH server reachable: the server only listens after it has run
    const port = await new Promise<number>((resolve) => {
      const probe = net.createServer().listen(0, '127.0.0.1', () => {
        const p = (probe.address() as net.AddressInfo).port;
        probe.close(() => resolve(p));
      });
    });
    const flag = path.join(tmp, 'vpn-up.flag');
    const savedShell = process.env.SHELL;
    process.env.SHELL = '/bin/sh';
    let listening = false;
    const watcher = setInterval(() => {
      if (listening || !fs.existsSync(flag)) return;
      listening = true;
      const hostKey = sshUtils.generateKeyPairSync('ed25519');
      const server = new SshServer({ hostKeys: [hostKey.private] }, (client) => {
        client.on('error', () => {});
        client.on('authentication', (ctx) => (ctx.method === 'password' && ctx.password === 'vpn-pw' ? ctx.accept() : ctx.reject(['password'])));
        client.on('ready', () => {
          client.on('session', (accept) => {
            accept().on('exec', (acceptExec) => {
              const stream = acceptExec();
              stream.write('/home/vpn\n');
              stream.exit(0);
              stream.end();
            });
          });
        });
      });
      server.listen(port, '127.0.0.1');
      servers.push({ server, port, accepted: [] });
    }, 50);

    try {
      const toasts: string[] = [];
      hostBridge.setHandlers({ onToast: async (t) => void toasts.push(t.message) });
      if (!manager) {
        manager = new SshManager();
        manager.init(path.join(tmp, 'data'), memorySecrets() as any);
      }
      await manager.saveHost({ id: 'behind-vpn', name: 'behind-vpn', host: '127.0.0.1', port, user: 'v', authType: 'password', password: 'vpn-pw' });
      await manager.updateHostMeta('behind-vpn', '', [], { mode: 'command', command: `touch '${flag}'` });
      assert.deepEqual(manager.resolveProfile('behind-vpn').vpn, { mode: 'command', command: `touch '${flag}'` });

      const session = await manager.ensureConnected('behind-vpn');
      assert.equal(session.homeDir, '/home/vpn');
      assert.ok(fs.existsSync(flag), 'the VPN command ran');
      assert.ok(toasts.some((m) => /Connecting the VPN command for behind-vpn/.test(m)), 'the user is told a VPN is being started');
      manager.disconnect('behind-vpn');

      // Reachable now: connecting again does not run the command a second time
      fs.rmSync(flag);
      await manager.ensureConnected('behind-vpn');
      assert.ok(!fs.existsSync(flag));
      manager.disconnect('behind-vpn');
    } finally {
      clearInterval(watcher);
      if (savedShell === undefined) delete process.env.SHELL;
      else process.env.SHELL = savedShell;
    }
  });

  it('authenticates every hop with its own saved password, key file or prompted passphrase', async () => {
    const hop1 = await startServer((ctx) => ctx.method === 'password' && ctx.username === 'u1' && ctx.password === 'hop1-pw', ['password']);
    const hop2 = await startServer((ctx) => {
      if (ctx.method !== 'publickey' || ctx.username !== 'u2' || hop2PubKey instanceof Error) return false;
      if (!ctx.key.data.equals(hop2PubKey.getPublicSSH())) return false;
      // ssh2 first asks whether the key is acceptable (no signature), then sends the signed request
      return !ctx.signature || hop2PubKey.verify(ctx.blob!, ctx.signature, ctx.hashAlgo) === true;
    }, ['publickey']);
    const target = await startServer((ctx) => ctx.method === 'password' && ctx.username === 'u3' && ctx.password === 'target-pw', ['password']);
    servers.push(hop1, hop2, target);

    hostBridge.setHandlers({
      onInputBox: async (req) => {
        prompts.push(req);
        return /passphrase/i.test(req.prompt || '') ? 'hop2-pass' : undefined;
      }
    });

    const secrets = memorySecrets();
    manager = new SshManager();
    manager.init(path.join(tmp, 'data'), secrets as any);
    await manager.saveHost({ id: 'hop1', name: 'hop1', host: '127.0.0.1', port: hop1.port, user: 'u1', authType: 'password', password: 'hop1-pw' });
    await manager.saveHost({ id: 'hop2', name: 'hop2', host: '127.0.0.1', port: hop2.port, user: 'u2', authType: 'key', privateKeyPath: hop2KeyPath });
    await manager.saveHost({
      id: 'target',
      name: 'target',
      host: '127.0.0.1',
      port: target.port,
      user: 'u3',
      authType: 'password',
      password: 'target-pw',
      proxyJump: 'hop1,hop2'
    });

    const session = await manager.ensureConnected('target');
    assert.equal(session.homeDir, '/home/tester');
    assert.equal(session.hopClients.length, 1, 'the second hop is owned by the target session');
    assert.deepEqual(hop1.accepted, ['password']);
    assert.ok(hop2.accepted.includes('publickey'), 'second hop must accept the key file, not only an ssh-agent');
    assert.deepEqual(target.accepted, ['password']);
    assert.equal(prompts.length, 1, 'only the encrypted second-hop key should prompt');
    assert.match(prompts[0].prompt || '', /hop2_id_ed25519/);
  });
});
