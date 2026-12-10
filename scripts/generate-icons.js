const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'resources', 'icons');
fs.mkdirSync(OUT_DIR, { recursive: true });

function squircleFrame({ bgTop, bgBottom, border, innerGlow }) {
  return `
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bgTop}"/>
      <stop offset="100%" stop-color="${bgBottom}"/>
    </linearGradient>
    <linearGradient id="topSheen" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${innerGlow}" stop-opacity="0.22"/>
      <stop offset="45%" stop-color="${innerGlow}" stop-opacity="0"/>
    </linearGradient>
    <filter id="softShadow" x="-15%" y="-15%" width="130%" height="130%">
      <feDropShadow dx="0" dy="14" stdDeviation="18" flood-color="#000000" flood-opacity="0.22"/>
    </filter>
  </defs>
  <rect x="56" y="56" width="912" height="912" rx="206" ry="206" fill="url(#bgGrad)" stroke="${border}" stroke-width="14"/>
  <rect x="63" y="63" width="898" height="898" rx="199" ry="199" fill="url(#topSheen)" pointer-events="none"/>`;
}

/*
 * GitNext mark: a commit graph drawn as the letter "N". The left rail and the
 * branch curve form the first strokes; the right rail climbs on and ends in an
 * arrowhead, the next commit. Every style below draws that same glyph.
 */
function chevron(x, y, w, h) {
  return `M ${x - w} ${y + h} L ${x} ${y} L ${x + w} ${y + h}`;
}

function buildClassicSvg(mode) {
  const dark = mode === 'dark';
  const frame = squircleFrame(
    dark
      ? { bgTop: '#1d2433', bgBottom: '#0c1018', border: '#2f3b52', innerGlow: '#a5b4fc' }
      : { bgTop: '#ffffff', bgBottom: '#ecf0fb', border: '#cbd5e6', innerGlow: '#ffffff' }
  );
  const cBlue = dark ? '#58a6ff' : '#2563eb';
  const cViolet = dark ? '#a78bfa' : '#7c3aed';
  const cGreen = dark ? '#3fb950' : '#16a34a';
  const nodeFill = dark ? '#111827' : '#ffffff';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  ${frame}
  <g filter="url(#softShadow)" fill="none" stroke-width="58" stroke-linecap="round" stroke-linejoin="round">
    <line x1="330" y1="724" x2="330" y2="300" stroke="${cBlue}"/>
    <path d="M 330 300 C 330 520, 694 504, 694 724" stroke="${cViolet}"/>
    <line x1="694" y1="724" x2="694" y2="232" stroke="${cGreen}"/>
    <path d="${chevron(694, 220, 92, 96)}" stroke="${cGreen}"/>
  </g>
  <g filter="url(#softShadow)">
    <circle cx="330" cy="724" r="70" fill="${nodeFill}" stroke="${cBlue}" stroke-width="42"/>
    <circle cx="330" cy="300" r="78" fill="${nodeFill}" stroke="${cViolet}" stroke-width="44"/>
    <circle cx="694" cy="724" r="70" fill="${nodeFill}" stroke="${cGreen}" stroke-width="42"/>
  </g>
</svg>`;
}

function buildMetroSvg(mode) {
  const dark = mode === 'dark';
  const frame = squircleFrame(
    dark
      ? { bgTop: '#1b1c22', bgBottom: '#0d0e12', border: '#2e313d', innerGlow: '#e2e8f0' }
      : { bgTop: '#fffefb', bgBottom: '#f2ece1', border: '#dcd3c2', innerGlow: '#ffffff' }
  );
  const grid = dark ? '#262934' : '#e4ddd0';
  const lineBlue = dark ? '#38bdf8' : '#0284c7';
  const lineCoral = dark ? '#fb7185' : '#e11d48';
  const lineAmber = dark ? '#fbbf24' : '#d97706';
  const stationFill = dark ? '#14151a' : '#ffffff';
  const hubStroke = dark ? '#f8fafc' : '#1e293b';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  ${frame}
  <g stroke="${grid}" stroke-width="8" opacity="0.85">
    <line x1="160" y1="336" x2="864" y2="336"/>
    <line x1="160" y1="512" x2="864" y2="512"/>
    <line x1="160" y1="688" x2="864" y2="688"/>
    <line x1="336" y1="160" x2="336" y2="864"/>
    <line x1="512" y1="160" x2="512" y2="864"/>
    <line x1="688" y1="160" x2="688" y2="864"/>
  </g>
  <g filter="url(#softShadow)" fill="none" stroke-width="54" stroke-linecap="round" stroke-linejoin="round">
    <path d="M 316 708 L 316 316" stroke="${lineBlue}"/>
    <path d="M 316 316 L 708 708" stroke="${lineCoral}"/>
    <path d="M 708 708 L 708 236" stroke="${lineAmber}"/>
    <path d="${chevron(708, 224, 86, 86)}" stroke="${lineAmber}"/>
  </g>
  <g filter="url(#softShadow)">
    <circle cx="316" cy="708" r="40" fill="${stationFill}" stroke="${lineBlue}" stroke-width="26"/>
    <circle cx="512" cy="512" r="40" fill="${stationFill}" stroke="${lineCoral}" stroke-width="26"/>
    <circle cx="316" cy="316" r="64" fill="${stationFill}" stroke="${hubStroke}" stroke-width="32"/>
    <circle cx="316" cy="316" r="22" fill="${hubStroke}"/>
    <circle cx="708" cy="708" r="64" fill="${stationFill}" stroke="${hubStroke}" stroke-width="32"/>
    <circle cx="708" cy="708" r="22" fill="${hubStroke}"/>
  </g>
</svg>`;
}

function buildNeonSvg(mode) {
  const dark = mode === 'dark';
  const frame = squircleFrame(
    dark
      ? { bgTop: '#171332', bgBottom: '#090716', border: '#332d63', innerGlow: '#c4b5fd' }
      : { bgTop: '#fcfcff', bgBottom: '#ede9fe', border: '#c7d2fe', innerGlow: '#ffffff' }
  );
  const c1 = dark ? '#22d3ee' : '#0891b2';
  const c2 = dark ? '#818cf8' : '#4f46e5';
  const c3 = dark ? '#f472b6' : '#db2777';
  const centerFill = dark ? '#0f0c24' : '#ffffff';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  ${frame}
  <defs>
    <linearGradient id="auroraN" gradientUnits="userSpaceOnUse" x1="336" y1="812" x2="688" y2="220">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="50%" stop-color="${c2}"/>
      <stop offset="100%" stop-color="${c3}"/>
    </linearGradient>
    <radialGradient id="auroraGlow" cx="50%" cy="50%" r="46%">
      <stop offset="0%" stop-color="${c2}" stop-opacity="${dark ? '0.34' : '0.16'}"/>
      <stop offset="85%" stop-color="${c2}" stop-opacity="0"/>
      <stop offset="100%" stop-color="${c2}" stop-opacity="0"/>
    </radialGradient>
    <filter id="neonBloom" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="${dark ? 16 : 10}" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <circle cx="512" cy="512" r="380" fill="url(#auroraGlow)"/>
  <g filter="url(#neonBloom)" fill="none" stroke="url(#auroraN)" stroke-width="58" stroke-linecap="round" stroke-linejoin="round">
    <path d="M 336 724 L 336 300 C 336 520, 688 504, 688 724 L 688 232"/>
    <path d="${chevron(688, 220, 90, 94)}" stroke="${c3}"/>
  </g>
  <g filter="url(#softShadow)">
    <circle cx="336" cy="724" r="62" fill="${centerFill}" stroke="${c1}" stroke-width="38"/>
    <circle cx="336" cy="300" r="70" fill="${centerFill}" stroke="${c2}" stroke-width="40"/>
    <circle cx="688" cy="724" r="62" fill="${centerFill}" stroke="${c2}" stroke-width="38"/>
    <circle cx="336" cy="300" r="22" fill="${c3}"/>
  </g>
</svg>`;
}

function buildCompassSvg(mode) {
  const dark = mode === 'dark';
  const frame = squircleFrame(
    dark
      ? { bgTop: '#102733', bgBottom: '#07131a', border: '#21485a', innerGlow: '#7dd3fc' }
      : { bgTop: '#f8fdff', bgBottom: '#dff1fc', border: '#b6dcf2', innerGlow: '#ffffff' }
  );
  const ring = dark ? '#2a5a70' : '#93c5fd';
  const tick = '#64748b';
  const mainTeal = dark ? '#2dd4bf' : '#0d9488';
  const mainSky = dark ? '#38bdf8' : '#0284c7';
  const accent = dark ? '#fb923c' : '#ea580c';
  const hubBg = dark ? '#0b1c24' : '#ffffff';

  // The "N" doubles as the compass north mark; its arrow is the needle.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  ${frame}
  <circle cx="512" cy="512" r="334" fill="none" stroke="${ring}" stroke-width="18"/>
  <circle cx="512" cy="512" r="256" fill="none" stroke="${ring}" stroke-width="8" stroke-dasharray="18 22" opacity="0.75"/>
  <g stroke="${tick}" stroke-width="14" stroke-linecap="round">
    <line x1="512" y1="836" x2="512" y2="878"/>
    <line x1="146" y1="512" x2="188" y2="512"/>
    <line x1="836" y1="512" x2="878" y2="512"/>
  </g>
  <g filter="url(#softShadow)" fill="none" stroke-width="46" stroke-linecap="round" stroke-linejoin="round">
    <line x1="404" y1="636" x2="404" y2="388" stroke="${mainSky}"/>
    <path d="M 404 388 C 404 516, 620 508, 620 636" stroke="${mainTeal}"/>
    <line x1="620" y1="636" x2="620" y2="262" stroke="${accent}"/>
    <path d="${chevron(620, 196, 62, 66)}" stroke="${accent}"/>
  </g>
  <g filter="url(#softShadow)">
    <circle cx="404" cy="636" r="46" fill="${hubBg}" stroke="${mainSky}" stroke-width="28"/>
    <circle cx="404" cy="388" r="52" fill="${hubBg}" stroke="${mainTeal}" stroke-width="30"/>
    <circle cx="620" cy="636" r="46" fill="${hubBg}" stroke="${accent}" stroke-width="28"/>
  </g>
</svg>`;
}

function buildIsometricSvg(mode) {
  const dark = mode === 'dark';
  const frame = squircleFrame(
    dark
      ? { bgTop: '#1c192b', bgBottom: '#0d0b15', border: '#342e4f', innerGlow: '#c4b5fd' }
      : { bgTop: '#ffffff', bgBottom: '#eef2ff', border: '#cbd5e1', innerGlow: '#ffffff' }
  );
  const topFace = dark ? '#3730a3' : '#e0e7ff';
  const leftFace = dark ? '#272262' : '#c7d2fe';
  const rightFace = dark ? '#1b1744' : '#a5b4fc';
  const edgeStroke = dark ? '#4f46e5' : '#818cf8';
  const traceA = dark ? '#34d399' : '#059669';
  const traceB = dark ? '#38bdf8' : '#0284c7';
  const traceHead = dark ? '#f472b6' : '#db2777';
  const nodeBg = dark ? '#131022' : '#ffffff';

  // Hex cube centered at (512, 520), R = 296 -> dx = 256, dy = 148.
  // The "N" is traced in perspective on the left face; the right rail runs on
  // up the front edge and across the top face to the back vertex.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  ${frame}
  <g filter="url(#softShadow)" stroke-linejoin="round">
    <polygon points="512,224 768,372 512,520 256,372" fill="${topFace}" stroke="${edgeStroke}" stroke-width="10"/>
    <polygon points="256,372 512,520 512,816 256,668" fill="${leftFace}" stroke="${edgeStroke}" stroke-width="10"/>
    <polygon points="768,372 512,520 512,816 768,668" fill="${rightFace}" stroke="${edgeStroke}" stroke-width="10"/>
  </g>
  <g fill="none" stroke-width="40" stroke-linecap="round" stroke-linejoin="round">
    <path d="M 256 668 L 256 372" stroke="${traceB}"/>
    <path d="M 256 372 L 512 816" stroke="${traceA}"/>
    <path d="M 512 816 L 512 300" stroke="${traceHead}"/>
    <path d="${chevron(512, 290, 64, 66)}" stroke="${traceHead}"/>
  </g>
  <g>
    <circle cx="256" cy="668" r="44" fill="${nodeBg}" stroke="${traceB}" stroke-width="26"/>
    <circle cx="256" cy="372" r="50" fill="${nodeBg}" stroke="${traceA}" stroke-width="28"/>
    <circle cx="512" cy="816" r="50" fill="${nodeBg}" stroke="${traceHead}" stroke-width="28"/>
  </g>
</svg>`;
}

function buildMinimalSvg(mode) {
  const dark = mode === 'dark';
  const frame = squircleFrame(
    dark
      ? { bgTop: '#24262b', bgBottom: '#121316', border: '#3a3d45', innerGlow: '#ffffff' }
      : { bgTop: '#ffffff', bgBottom: '#ecedf0', border: '#d1d5db', innerGlow: '#ffffff' }
  );
  const ink = dark ? '#f8fafc' : '#18181b';
  const bgCenter = dark ? '#18191d' : '#ffffff';
  const subtleAccent = dark ? '#a1a1aa' : '#52525b';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  ${frame}
  <g filter="url(#softShadow)" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M 340 312 C 340 520, 684 504, 684 712" stroke="${subtleAccent}" stroke-width="58"/>
    <line x1="340" y1="712" x2="340" y2="312" stroke="${ink}" stroke-width="64"/>
    <line x1="684" y1="712" x2="684" y2="240" stroke="${ink}" stroke-width="64"/>
    <path d="${chevron(684, 226, 90, 92)}" stroke="${ink}" stroke-width="64"/>
  </g>
  <g filter="url(#softShadow)">
    <circle cx="340" cy="312" r="74" fill="${ink}"/>
    <circle cx="340" cy="712" r="64" fill="${bgCenter}" stroke="${ink}" stroke-width="40"/>
    <circle cx="684" cy="712" r="64" fill="${bgCenter}" stroke="${ink}" stroke-width="40"/>
  </g>
</svg>`;
}

/** Small tab / command glyphs: the same "N" mark at 24 px and 16 px. */
function smallGlyph(size, colors) {
  const s = size / 24;
  const n = (v) => +(v * s).toFixed(2);
  const sw = n(2.2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
<g fill="none" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
<path d="M ${n(5)} ${n(18)} L ${n(5)} ${n(6)}" stroke="${colors.left}"/>
<path d="M ${n(5)} ${n(6)} C ${n(5)} ${n(12.5)}, ${n(19)} ${n(11.5)}, ${n(19)} ${n(18)}" stroke="${colors.curve}"/>
<path d="M ${n(19)} ${n(18)} L ${n(19)} ${n(2.5)} M ${n(15.5)} ${n(6)} L ${n(19)} ${n(2.5)} L ${n(22.5)} ${n(6)}" stroke="${colors.right}"/>
</g>
<circle cx="${n(5)}" cy="${n(18)}" r="${n(2.6)}" fill="${colors.left}"/>
<circle cx="${n(5)}" cy="${n(6)}" r="${n(2.6)}" fill="${colors.curve}"/>
<circle cx="${n(19)}" cy="${n(18)}" r="${n(2.6)}" fill="${colors.right}"/>
</svg>
`;
}

/*
 * The icon used before the rename (three branch lanes, no "N"). Kept as an opt-in style for people who
 * prefer it; the default stays the N mark above.
 */
function buildOriginalSvg(mode) {
  const dark = mode === 'dark';
  const frame = squircleFrame(
    dark
      ? { bgTop: '#1e2636', bgBottom: '#0e131c', border: '#31405a', innerGlow: '#93c5fd' }
      : { bgTop: '#ffffff', bgBottom: '#eaf1fb', border: '#cbd6e6', innerGlow: '#ffffff' }
  );
  const cGray = dark ? '#8b949e' : '#94a3b8';
  const cBlue = dark ? '#58a6ff' : '#2563eb';
  const cPink = dark ? '#f778ba' : '#db2777';
  const cGreen = dark ? '#3fb950' : '#16a34a';
  const nodeFill = dark ? '#111827' : '#ffffff';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  ${frame}
  <g filter="url(#softShadow)">
    <line x1="304" y1="196" x2="304" y2="828" stroke="${cGray}" stroke-width="58" stroke-linecap="round"/>
    <line x1="304" y1="500" x2="304" y2="828" stroke="${cBlue}" stroke-width="58" stroke-linecap="round"/>
    <line x1="512" y1="260" x2="512" y2="828" stroke="${cPink}" stroke-width="58" stroke-linecap="round"/>
    <path d="M 304 500 C 304 640, 720 572, 720 732" fill="none" stroke="${cGreen}" stroke-width="58" stroke-linecap="round"/>
    <circle cx="304" cy="500" r="78" fill="${nodeFill}" stroke="${cBlue}" stroke-width="44"/>
    <circle cx="512" cy="268" r="78" fill="${nodeFill}" stroke="${cPink}" stroke-width="44"/>
    <circle cx="720" cy="732" r="78" fill="${nodeFill}" stroke="${cGreen}" stroke-width="44"/>
  </g>
</svg>`;
}

const SMALL_ICONS = {
  'webview-icon.svg': smallGlyph(24, { left: '#0085d9', curve: '#8b5cf6', right: '#00b30a' }),
  'webview-icon-dark.svg': smallGlyph(24, { left: '#b5b5b5', curve: '#a5a5a5', right: '#c5c5c5' }),
  'webview-icon-light.svg': smallGlyph(24, { left: '#656565', curve: '#858585', right: '#525252' }),
  'cmd-icon-dark.svg': smallGlyph(16, { left: '#b5b5b5', curve: '#a5a5a5', right: '#c5c5c5' }),
  'cmd-icon-light.svg': smallGlyph(16, { left: '#525252', curve: '#656565', right: '#424242' })
};

const BUILDERS = {
  classic: buildClassicSvg,
  metro: buildMetroSvg,
  neon: buildNeonSvg,
  compass: buildCompassSvg,
  isometric: buildIsometricSvg,
  minimal: buildMinimalSvg,
  original: buildOriginalSvg
};

for (const [style, fn] of Object.entries(BUILDERS)) {
  for (const mode of ['dark', 'light']) {
    const svgPath = path.join(OUT_DIR, `${style}-${mode}.svg`);
    const pngPath = path.join(OUT_DIR, `${style}-${mode}.png`);
    const svg = fn(mode);
    fs.writeFileSync(svgPath, svg, 'utf8');
    cp.execFileSync('rsvg-convert', ['-w', '512', '-h', '512', svgPath, '-o', pngPath]);
  }
}

// Keep top-level resources/icon.svg & 1024x1024 resources/icon.png updated for electron-builder bundle icon
const defaultSvg = buildClassicSvg('dark');
const mainSvgPath = path.join(ROOT, 'resources', 'icon.svg');
const mainPngPath = path.join(ROOT, 'resources', 'icon.png');
fs.writeFileSync(mainSvgPath, defaultSvg, 'utf8');
cp.execFileSync('rsvg-convert', ['-w', '1024', '-h', '1024', mainSvgPath, '-o', mainPngPath]);

for (const [name, svg] of Object.entries(SMALL_ICONS)) {
  fs.writeFileSync(path.join(ROOT, 'resources', name), svg, 'utf8');
}

console.log('Generated 14 icon variants (7 styles x dark/light) in resources/icons/ + resources/icon.png + tab/command glyphs');
