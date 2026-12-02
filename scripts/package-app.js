const cp = require('child_process');
const path = require('path');

// `--release` is ours, not electron-builder's: it makes Developer ID signing + notarization mandatory.
const rawArgs = process.argv.slice(2);
const requireNotarizedMac = rawArgs.includes('--release') || process.env.GITNEXT_RELEASE_SIGNING === '1';
const extraArgs = rawArgs.filter((a) => a !== '--release');
const hasPublishFlag = extraArgs.some((a) => a === '-p' || a === '--publish' || a.startsWith('--publish='));
const finalArgs = hasPublishFlag ? extraArgs : [...extraArgs, '--publish', 'never'];

const env = Object.assign({}, process.env);

// CI passes unset secrets as empty strings; electron-builder must not mistake those for credentials.
for (const key of ['CSC_LINK', 'CSC_KEY_PASSWORD', 'CSC_NAME', 'APPLE_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'APPLE_TEAM_ID',
  'APPLE_API_KEY', 'APPLE_API_KEY_ID', 'APPLE_API_ISSUER', 'APPLE_KEYCHAIN', 'APPLE_KEYCHAIN_PROFILE']) {
  if (env[key] === '') delete env[key];
}

// Outside GitHub Actions, default to fast mirrors so local packaging in China doesn't fail on github.com TLS resets
if (!env.GITHUB_ACTIONS) {
  if (!env.ELECTRON_MIRROR) {
    env.ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/';
  }
  if (!env.ELECTRON_BUILDER_BINARIES_MIRROR) {
    env.ELECTRON_BUILDER_BINARIES_MIRROR = 'https://npmmirror.com/mirrors/electron-builder-binaries/';
  }
}

const buildsMac = process.platform === 'darwin' && (extraArgs.includes('--mac') || extraArgs.includes('-m') ||
  !extraArgs.some((a) => ['--win', '-w', '--linux', '-l'].includes(a)));

function keychainHasDeveloperId() {
  try {
    const out = cp.execFileSync('/usr/bin/security', ['find-identity', '-v', '-p', 'codesigning'], { encoding: 'utf8' });
    return /"Developer ID Application: /.test(out);
  } catch (_) {
    return false;
  }
}

function notarizeCredentialSource() {
  if (env.APPLE_API_KEY && env.APPLE_API_KEY_ID && env.APPLE_API_ISSUER) return 'App Store Connect API key';
  if (env.APPLE_ID && env.APPLE_APP_SPECIFIC_PASSWORD && env.APPLE_TEAM_ID) return 'Apple ID + app-specific password';
  if (env.APPLE_KEYCHAIN_PROFILE) return `notarytool keychain profile "${env.APPLE_KEYCHAIN_PROFILE}"`;
  return null;
}

if (buildsMac) {
  const hasDeveloperId = !!(env.CSC_LINK || env.CSC_NAME) || keychainHasDeveloperId();
  const notarizeVia = notarizeCredentialSource();

  if (requireNotarizedMac && (!hasDeveloperId || !notarizeVia)) {
    console.error('\n[package-app] --release needs a Developer ID certificate and notarization credentials:');
    if (!hasDeveloperId) console.error('  - no "Developer ID Application" identity in the keychain, and CSC_LINK / CSC_NAME are not set');
    if (!notarizeVia) console.error('  - set APPLE_API_KEY + APPLE_API_KEY_ID + APPLE_API_ISSUER, or APPLE_ID + APPLE_APP_SPECIFIC_PASSWORD + APPLE_TEAM_ID, or APPLE_KEYCHAIN_PROFILE');
    console.error('  See "macOS 签名与公证" in README.md.\n');
    process.exit(1);
  }

  if (hasDeveloperId) {
    console.log(`[package-app] macOS: Developer ID signing with Hardened Runtime; ${notarizeVia ? `notarizing via ${notarizeVia}` : 'NOT notarized (no notarization credentials)'}`);
    if (!notarizeVia) finalArgs.push('-c.mac.notarize=false');
  } else {
    // No certificate: keep the local ad-hoc build. Hardened Runtime is off because library validation
    // rejects ad-hoc signed frameworks (they carry no Team ID).
    console.log('[package-app] macOS: no Developer ID certificate found, building ad-hoc signed (not for distribution)');
    env.CSC_IDENTITY_AUTO_DISCOVERY = 'false';
    finalArgs.push('-c.mac.identity=-', '-c.mac.hardenedRuntime=false', '-c.mac.notarize=false');
  }
} else if (!env.CSC_LINK && typeof env.CSC_IDENTITY_AUTO_DISCOVERY === 'undefined') {
  env.CSC_IDENTITY_AUTO_DISCOVERY = 'false';
}

const builderCli = path.join(__dirname, '..', 'node_modules', 'electron-builder', 'cli.js');
const result = cp.spawnSync(process.execPath, [builderCli, ...finalArgs], {
  stdio: 'inherit',
  env
});

process.exit(result.status ?? 1);
