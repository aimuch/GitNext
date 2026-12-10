import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { describe, it } from 'node:test';
import { upsertAgentHookScript, upsertGitNextMcpJson } from '../codingAgents';
import {
	LEGACY_AGENT_HOOK_MARKERS,
	LEGACY_BACKUP_FORMAT,
	LEGACY_CLIENT_STORAGE_PREFIX,
	LEGACY_MCP_SERVER_KEY,
	LEGACY_MIGRATION_MARKER,
	isProfileInUse,
	migrateLegacyDataDir,
	migrateLegacyKey,
	migrateLegacyKeys,
	migrateLegacyKeysInDataDir
} from '../legacyName';
import { parseBackupEnvelope } from '../server/settingsBackupService';

describe('rename to GitNext: legacy data carry-over', () => {
	it('maps both former key namespaces to gitnext.*', () => {
		assert.strictEqual(migrateLegacyKey('git-map.graph.style'), 'gitnext.graph.style');
		assert.strictEqual(migrateLegacyKey(LEGACY_CLIENT_STORAGE_PREFIX + 'app.theme'), 'gitnext.app.theme');
		assert.strictEqual(migrateLegacyKey('gitnext.app.theme'), 'gitnext.app.theme');
		assert.strictEqual(migrateLegacyKey('other.key'), 'other.key');
	});

	it('keeps an existing gitnext.* value over the legacy one', () => {
		const { result, changed } = migrateLegacyKeys({ 'git-map.a': 1, 'gitnext.a': 2, 'git-map.b': 3, x: 4 });
		assert.ok(changed);
		assert.deepStrictEqual(result, { 'gitnext.a': 2, x: 4, 'gitnext.b': 3 });
	});

	it('moves a legacy data folder and renames keys in settings and secrets', () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gitnext-legacy-'));
		const legacy = path.join(root, 'old');
		const next = path.join(root, 'new');
		fs.mkdirSync(legacy);
		fs.writeFileSync(path.join(legacy, 'settings.json'), JSON.stringify({ 'git-map.dateFormat': 'iso', [LEGACY_CLIENT_STORAGE_PREFIX + 'app.theme']: 'dark' }));
		fs.writeFileSync(path.join(legacy, 'secrets.json'), JSON.stringify({ [LEGACY_CLIENT_STORAGE_PREFIX + 'hosting.token.github.com']: 't' }));
		fs.writeFileSync(path.join(legacy, 'ssh-hosts.json'), '[]');
		migrateLegacyDataDir(next, legacy);
		assert.ok(!fs.existsSync(legacy));
		assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(next, 'settings.json'), 'utf8')), { 'gitnext.dateFormat': 'iso', 'gitnext.app.theme': 'dark' });
		assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(next, 'secrets.json'), 'utf8')), { 'gitnext.hosting.token.github.com': 't' });
		assert.strictEqual(fs.readFileSync(path.join(next, 'ssh-hosts.json'), 'utf8'), '[]');
	});

	it('merges into a folder Electron created before startup code ran, keeping its entries in a backup', () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gitnext-legacy-'));
		const legacy = path.join(root, 'GitMap');
		const next = path.join(root, 'GitNext');
		fs.mkdirSync(path.join(legacy, 'state'), { recursive: true });
		fs.mkdirSync(path.join(legacy, 'Local Storage'));
		fs.writeFileSync(path.join(legacy, 'state', 'settings.json'), '{"git-map.a":1}');
		fs.writeFileSync(path.join(legacy, 'Local Storage', 'old.ldb'), 'old');
		fs.symlinkSync('stale-host-123', path.join(legacy, 'SingletonLock'));
		// What a first launch of the renamed app leaves behind before the migration fix
		fs.mkdirSync(path.join(next, 'state'), { recursive: true });
		fs.mkdirSync(path.join(next, 'Local Storage'));
		fs.writeFileSync(path.join(next, 'state', 'global-state.json'), '{}');
		fs.writeFileSync(path.join(next, 'Local Storage', 'fresh.ldb'), 'fresh');
		fs.writeFileSync(path.join(next, 'Preferences'), '{}');

		migrateLegacyDataDir(next, legacy);
		migrateLegacyKeysInDataDir(path.join(next, 'state'));

		assert.ok(!fs.existsSync(legacy), 'legacy folder is removed once carried over');
		assert.strictEqual(fs.readFileSync(path.join(next, 'Local Storage', 'old.ldb'), 'utf8'), 'old');
		assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(next, 'state', 'settings.json'), 'utf8')), { 'gitnext.a': 1 });
		assert.ok(fs.existsSync(path.join(next, 'Preferences')), 'entries without a legacy counterpart stay');
		assert.ok(!fs.existsSync(path.join(next, 'SingletonLock')), 'stale lock files are not carried over');
		const backups = fs.readdirSync(next).filter((n) => n.startsWith('.before-gitmap-migration-'));
		assert.strictEqual(backups.length, 1);
		assert.strictEqual(fs.readFileSync(path.join(next, backups[0], 'Local Storage', 'fresh.ldb'), 'utf8'), 'fresh');
		assert.ok(fs.existsSync(path.join(next, backups[0], 'state', 'global-state.json')));
		assert.ok(fs.existsSync(path.join(next, LEGACY_MIGRATION_MARKER)));
	});

	it('waits while the old app is running, and migrates once its lock is stale', () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gitnext-legacy-'));
		const legacy = path.join(root, 'GitMap');
		const next = path.join(root, 'GitNext');
		fs.mkdirSync(legacy);
		fs.writeFileSync(path.join(legacy, 'Preferences'), '{}');
		// Running: the lock points at a live process on this machine (our parent, the test runner)
		fs.symlinkSync(`${os.hostname()}-${process.ppid}`, path.join(legacy, 'SingletonLock'));
		assert.ok(isProfileInUse(legacy));
		assert.strictEqual(migrateLegacyDataDir(next, legacy), 'legacy-in-use');
		assert.ok(fs.existsSync(path.join(legacy, 'Preferences')), 'nothing is moved while it runs');
		assert.ok(!fs.existsSync(path.join(next, LEGACY_MIGRATION_MARKER)));
		// Quit (or crashed): the lock now names a process that no longer exists
		fs.rmSync(path.join(legacy, 'SingletonLock'));
		fs.symlinkSync(`${os.hostname()}-999999`, path.join(legacy, 'SingletonLock'));
		assert.ok(!isProfileInUse(legacy));
		assert.strictEqual(migrateLegacyDataDir(next, legacy), 'migrated');
		assert.ok(fs.existsSync(path.join(next, 'Preferences')));
		assert.strictEqual(migrateLegacyDataDir(next, legacy), 'nothing-to-migrate');
	});

	it('migrates only once, even if the old app recreates its folder', () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gitnext-legacy-'));
		const legacy = path.join(root, 'old');
		const next = path.join(root, 'new');
		fs.mkdirSync(legacy);
		fs.writeFileSync(path.join(legacy, 'settings.json'), '{"git-map.a":1}');
		migrateLegacyDataDir(next, legacy);
		fs.writeFileSync(path.join(next, 'settings.json'), '{"gitnext.a":2}');
		fs.mkdirSync(legacy);
		fs.writeFileSync(path.join(legacy, 'settings.json'), '{"git-map.a":3}');
		migrateLegacyDataDir(next, legacy);
		assert.ok(fs.existsSync(path.join(legacy, 'settings.json')));
		assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(next, 'settings.json'), 'utf8')), { 'gitnext.a': 2 });
	});

	it('imports settings backups exported before the rename', () => {
		const env = { format: LEGACY_BACKUP_FORMAT, encrypted: false, payload: { schemaVersion: 1, exportedAt: '', appVersion: '1.3.4', settings: { 'git-map.dateFormat': 'iso' }, sshHosts: [], clientPrefs: { [LEGACY_CLIENT_STORAGE_PREFIX + 'lang']: 'zh' } } };
		const payload = parseBackupEnvelope(JSON.stringify(env));
		assert.deepStrictEqual(payload.settings, { 'gitnext.dateFormat': 'iso' });
		assert.deepStrictEqual(payload.clientPrefs, { 'gitnext.lang': 'zh' });
	});

	it('replaces agent hooks and MCP entries installed before the rename', () => {
		const oldHook = '#!/bin/sh\n' + LEGACY_AGENT_HOOK_MARKERS.start + ' (claude-code)\necho old\n' + LEGACY_AGENT_HOOK_MARKERS.end + '\n';
		assert.strictEqual(upsertAgentHookScript(oldHook, 'claude-code', false), '');
		const enabled = upsertAgentHookScript(oldHook, 'claude-code', true);
		assert.ok(!enabled.includes(LEGACY_AGENT_HOOK_MARKERS.start));
		assert.ok(enabled.includes('# BEGIN gitnext-agent-hook (claude-code)'));
		const mcp = JSON.parse(upsertGitNextMcpJson(JSON.stringify({ mcpServers: { [LEGACY_MCP_SERVER_KEY]: { command: 'node' } } }), 'claude-code', '/x/cli.js', '/repo', true));
		assert.deepStrictEqual(Object.keys(mcp.mcpServers), ['gitnext']);
	});
});
