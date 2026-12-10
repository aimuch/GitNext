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

/** Written into a data folder once the legacy folder has been carried over, so it happens only once. */
export const LEGACY_MIGRATION_MARKER = '.migrated-from-gitmap';

/** Chromium's single-instance lock files: they belong to the old app's last run and must not be carried over. */
const SKIPPED_LEGACY_ENTRIES = new Set(['SingletonLock', 'SingletonSocket', 'SingletonCookie']);

/**
 * True while the app that owns a Chromium profile folder is running on this machine: its SingletonLock is a
 * symlink to "<hostname>-<pid>" and that process is alive. A lock left behind by a crash points at a dead pid.
 */
export function isProfileInUse(dir: string): boolean {
	let target: string;
	try {
		target = fs.readlinkSync(path.join(dir, 'SingletonLock'));
	} catch (_) {
		return false;
	}
	const m = target.match(/^(.+)-(\d+)$/);
	if (!m || m[1] !== os.hostname()) return false;
	const pid = Number(m[2]);
	if (!pid || pid === process.pid) return false;
	try {
		process.kill(pid, 0);
		return true;
	} catch (err) {
		return (err as NodeJS.ErrnoException).code === 'EPERM';
	}
}

export type LegacyMigrationResult = 'migrated' | 'legacy-in-use' | 'nothing-to-migrate';

function pathExists(p: string): boolean {
	try {
		fs.lstatSync(p);
		return true;
	} catch (_) {
		return false;
	}
}

function moveEntry(from: string, to: string): void {
	try {
		fs.renameSync(from, to);
	} catch (_) {
		fs.cpSync(from, to, { recursive: true, preserveTimestamps: true });
		fs.rmSync(from, { recursive: true, force: true });
	}
}

/**
 * Moves the data written by an earlier release into `newDir`, then renames legacy keys inside it.
 *
 * `newDir` may already exist without holding any real data: Electron creates its userData folder before
 * any app code runs. So the legacy folder is carried over whenever it still exists and `newDir` has not
 * been migrated before. On a name clash the legacy entry wins; what `newDir` had is kept in a
 * `.before-gitmap-migration-*` folder inside it.
 *
 * While the old app is still running its files are open, so nothing is moved: the result is 'legacy-in-use' and
 * the migration happens on a later launch, once it has quit.
 */
export function migrateLegacyDataDir(newDir: string, legacyDir: string = LEGACY_DATA_DIR): LegacyMigrationResult {
	let result: LegacyMigrationResult = 'nothing-to-migrate';
	try {
		if (path.resolve(newDir) === path.resolve(legacyDir)) return result;
		const markerFile = path.join(newDir, LEGACY_MIGRATION_MARKER);
		if (fs.existsSync(legacyDir) && fs.statSync(legacyDir).isDirectory() && !fs.existsSync(markerFile)) {
			if (isProfileInUse(legacyDir)) {
				result = 'legacy-in-use';
				migrateLegacyKeysInDataDir(newDir);
				return result;
			}
			if (!fs.existsSync(newDir)) {
				fs.mkdirSync(path.dirname(newDir), { recursive: true });
				moveEntry(legacyDir, newDir);
			} else {
				const backupDir = path.join(newDir, '.before-gitmap-migration-' + Date.now());
				for (const name of fs.readdirSync(legacyDir)) {
					if (SKIPPED_LEGACY_ENTRIES.has(name)) continue;
					const target = path.join(newDir, name);
					if (pathExists(target)) {
						fs.mkdirSync(backupDir, { recursive: true });
						fs.renameSync(target, path.join(backupDir, name));
					}
					moveEntry(path.join(legacyDir, name), target);
				}
				fs.rmSync(legacyDir, { recursive: true, force: true });
			}
			fs.writeFileSync(markerFile, new Date().toISOString() + '\n');
			result = 'migrated';
		}
	} catch (_) {
		/* a failed move leaves the remaining legacy data in place; the app starts with what was moved */
	}
	migrateLegacyKeysInDataDir(newDir);
	return result;
}

/** Renames legacy keys in the settings and secrets files of a data folder. */
export function migrateLegacyKeysInDataDir(dataDir: string): void {
	migrateLegacyKeysInJsonFile(path.join(dataDir, 'settings.json'));
	migrateLegacyKeysInJsonFile(path.join(dataDir, 'secrets.json'));
}
