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
	migrateLegacyDataDir,
	migrateLegacyKey,
	migrateLegacyKeys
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

	it('leaves an existing GitNext folder alone', () => {
		const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gitnext-legacy-'));
		const legacy = path.join(root, 'old');
		const next = path.join(root, 'new');
		fs.mkdirSync(legacy);
		fs.mkdirSync(next);
		fs.writeFileSync(path.join(legacy, 'settings.json'), '{"git-map.a":1}');
		migrateLegacyDataDir(next, legacy);
		assert.ok(fs.existsSync(path.join(legacy, 'settings.json')));
		assert.ok(!fs.existsSync(path.join(next, 'settings.json')));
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
