/**
 * Upgrade path from the product's former name.
 *
 * The app was renamed to GitNext. The identifiers below are the only place the
 * former name survives: they let a first launch carry over data that earlier
 * releases wrote (data folder, settings keys, stored secrets, settings backups,
 * patch bundles, coding-agent hooks). Nothing else should reference them.
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export const LEGACY_PRODUCT_NAME = 'GitMap';
export const LEGACY_DATA_DIR = path.join(os.homedir(), '.gitmap');
export const LEGACY_PATCH_BUNDLE_FORMAT = 'gitmap-patch-bundle';
export const LEGACY_BACKUP_FORMAT = 'gitmap-backup-v1';
export const LEGACY_AGENT_HOOK_MARKERS = { start: '# BEGIN git-map-agent-hook', end: '# END git-map-agent-hook' };
export const LEGACY_MCP_SERVER_KEY = 'git-map';
export const LEGACY_CLIENT_STORAGE_PREFIX = 'gitmap.';

const LEGACY_KEY_PREFIXES = ['git-map.', LEGACY_CLIENT_STORAGE_PREFIX];
const KEY_PREFIX = 'gitnext.';

/** Maps a settings/storage key written under the former name to its GitNext key. */
export function migrateLegacyKey(key: string): string {
	for (const prefix of LEGACY_KEY_PREFIXES) {
		if (key.startsWith(prefix)) return KEY_PREFIX + key.substring(prefix.length);
	}
	return key;
}

/**
 * Returns a copy of `obj` with every legacy key renamed. A key already present
 * under its GitNext name wins over the legacy one.
 */
export function migrateLegacyKeys<T>(obj: Record<string, T>): { result: Record<string, T>, changed: boolean } {
	const result: Record<string, T> = {};
	let changed = false;
	for (const key of Object.keys(obj)) {
		if (migrateLegacyKey(key) === key) result[key] = obj[key];
	}
	for (const key of Object.keys(obj)) {
		const next = migrateLegacyKey(key);
		if (next === key) continue;
		changed = true;
		if (!Object.prototype.hasOwnProperty.call(result, next)) result[next] = obj[key];
	}
	return { result, changed };
}

/** Rewrites the keys of a JSON object file in place (settings.json, secrets.json). */
export function migrateLegacyKeysInJsonFile(filePath: string): void {
	try {
		if (!fs.existsSync(filePath)) return;
		const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
		const { result, changed } = migrateLegacyKeys(parsed);
		if (!changed) return;
		const mode = fs.statSync(filePath).mode & 0o777;
		const tmp = filePath + '.migrate-' + process.pid;
		fs.writeFileSync(tmp, JSON.stringify(result, null, 2), { mode });
		fs.renameSync(tmp, filePath);
	} catch (_) {
		/* leave the file untouched; the app falls back to defaults for unknown keys */
	}
}

/**
 * Moves the data written by an earlier release into `newDir` when `newDir`
 * does not exist yet, then renames legacy keys inside it.
 */
export function migrateLegacyDataDir(newDir: string, legacyDir: string = LEGACY_DATA_DIR): void {
	try {
		if (path.resolve(newDir) === path.resolve(legacyDir)) return;
		if (!fs.existsSync(newDir) && fs.existsSync(legacyDir) && fs.statSync(legacyDir).isDirectory()) {
			fs.mkdirSync(path.dirname(newDir), { recursive: true });
			try {
				fs.renameSync(legacyDir, newDir);
			} catch (_) {
				fs.cpSync(legacyDir, newDir, { recursive: true, preserveTimestamps: true });
			}
		}
	} catch (_) {
		/* a failed move leaves a fresh profile; the legacy folder is not touched */
	}
	migrateLegacyKeysInDataDir(newDir);
}

/** Renames legacy keys in the settings and secrets files of a data folder. */
export function migrateLegacyKeysInDataDir(dataDir: string): void {
	migrateLegacyKeysInJsonFile(path.join(dataDir, 'settings.json'));
	migrateLegacyKeysInJsonFile(path.join(dataDir, 'secrets.json'));
}
