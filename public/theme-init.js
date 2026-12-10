(function () {
  var pref = 'system';
  var iconStyle = 'classic';
  var iconTheme = 'auto';
  var iconColorStyle = 'monochrome';
  var liquidGlass = false;
  // One-time carry-over of preferences stored under the product's former name
  // (prefix kept only here and in src/legacyName.ts).
  try {
    var legacyPrefix = 'gitmap.';
    var legacyKeys = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf(legacyPrefix) === 0) legacyKeys.push(k);
    }
    legacyKeys.forEach(function (k) {
      var nextKey = 'gitnext.' + k.substring(legacyPrefix.length);
      if (localStorage.getItem(nextKey) === null) localStorage.setItem(nextKey, localStorage.getItem(k));
      localStorage.removeItem(k);
    });
  } catch (_) {}
  try {
    pref = localStorage.getItem('gitnext.theme') || 'system';
    iconStyle = localStorage.getItem('gitnext.iconStyle') || 'classic';
    iconTheme = localStorage.getItem('gitnext.iconTheme') || 'auto';
    iconColorStyle = localStorage.getItem('gitnext.iconColorStyle') === 'colorful' ? 'colorful' : 'monochrome';
    liquidGlass = localStorage.getItem('gitnext.liquidGlassResolved') === '1';
  } catch (_) {}
  var theme =
    pref === 'light' || pref === 'dark'
      ? pref
      : window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches
        ? 'light'
        : 'dark';
  if (document.body) {
    document.body.className = theme === 'light' ? 'vscode-light theme-light' : 'vscode-dark theme-dark';
    if (window.gitNextDesktop && window.gitNextDesktop.isElectron && window.gitNextDesktop.platform === 'darwin') {
      document.body.classList.add('darwin-desktop');
    }
    if (liquidGlass) {
      document.body.classList.add('liquid-glass');
    }
    document.body.dataset.iconStyle = iconColorStyle;
  }
  var validStyles = { classic: 1, metro: 1, neon: 1, compass: 1, isometric: 1, minimal: 1, original: 1 };
  if (!validStyles[iconStyle]) iconStyle = 'classic';
  var variant = iconTheme === 'light' || iconTheme === 'dark' ? iconTheme : theme;
  var fav = document.getElementById('appFavicon');
  if (fav) fav.href = '/resources/icons/' + iconStyle + '-' + variant + '.png';
})();
