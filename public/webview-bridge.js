(function () {
  var STATE_KEY = 'gitnext.webview.state';
  var targetOrigin = window.location.origin || '*';

  function applyIconColorStyle(style) {
    if (!document.body) return;
    document.body.dataset.iconStyle = style === 'colorful' ? 'colorful' : 'monochrome';
  }

  function applyLiquidGlass(enabled) {
    if (!document.body) return;
    document.body.classList.toggle('gm-liquid-glass', !!enabled);
  }

  function applyTheme(theme) {
    if (!document.body) return;
    document.body.classList.add('gitnext-standalone');
    document.body.classList.remove('vscode-dark', 'vscode-light');
    document.body.classList.add(theme === 'light' ? 'vscode-light' : 'vscode-dark');
    try {
      applyIconColorStyle(localStorage.getItem('gitnext.iconColorStyle') || 'monochrome');
      applyLiquidGlass(localStorage.getItem('gitnext.liquidGlassResolved') === '1');
    } catch (_) {}
  }

  var initialTheme = 'system';
  try {
    initialTheme = localStorage.getItem('gitnext.theme') || 'system';
  } catch (_) {}
  if (initialTheme !== 'light' && initialTheme !== 'dark') {
    initialTheme = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }

  if (document.body) {
    applyTheme(initialTheme);
  } else {
    document.addEventListener('DOMContentLoaded', function () {
      applyTheme(initialTheme);
    });
  }

  window.addEventListener('message', function (ev) {
    if (window.location.origin && ev.origin && ev.origin !== window.location.origin) return;
    if (ev.data && ev.data.__gitnextTheme) {
      applyTheme(ev.data.__gitnextTheme);
      ev.stopImmediatePropagation();
    } else if (ev.data && typeof ev.data.__gitnextIconColorStyle === 'string') {
      applyIconColorStyle(ev.data.__gitnextIconColorStyle);
      window.dispatchEvent(new CustomEvent('gitnext-icon-style', { detail: { style: ev.data.__gitnextIconColorStyle } }));
      ev.stopImmediatePropagation();
    } else if (ev.data && typeof ev.data.__gitnextLiquidGlass === 'boolean') {
      applyLiquidGlass(ev.data.__gitnextLiquidGlass);
      ev.stopImmediatePropagation();
    } else if (ev.data && typeof ev.data.__gitnextOpenSettings === 'string') {
      window.dispatchEvent(new CustomEvent('gitnext-open-settings', { detail: { category: ev.data.__gitnextOpenSettings } }));
      ev.stopImmediatePropagation();
    } else if (ev.data && typeof ev.data.__gitnextOpenCdvActions === 'string') {
      window.dispatchEvent(new CustomEvent('gitnext-open-cdv-actions', { detail: { mode: ev.data.__gitnextOpenCdvActions } }));
      ev.stopImmediatePropagation();
    } else if (ev.data && ev.data.__gitnextRevealLastViewed) {
      window.dispatchEvent(new CustomEvent('gitnext-reveal-last-viewed', {
        detail: { filePath: typeof ev.data.filePath === 'string' ? ev.data.filePath : '' }
      }));
      ev.stopImmediatePropagation();
    } else if (ev.data && typeof ev.data.__gitnextFilterByFile === 'string') {
      window.dispatchEvent(new CustomEvent('gitnext-filter-by-file', { detail: { filePath: ev.data.__gitnextFilterByFile } }));
      ev.stopImmediatePropagation();
    }
  }, true);

  // Forward unhandled Escape & shell shortcuts to the parent window when focus is inside the iframe
  document.addEventListener('keydown', function (ev) {
    if (ev.defaultPrevented) return;
    var tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : '';
    var isEditable = tag === 'input' || tag === 'textarea' || (ev.target && ev.target.isContentEditable);
    if (ev.key === 'Escape' && window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'gitnext-shell-key', key: 'Escape' }, targetOrigin);
    } else if (!isEditable && !ev.metaKey && !ev.ctrlKey && !ev.altKey && ev.key === '?') {
      if (window.parent && window.parent !== window) {
        ev.preventDefault();
        window.parent.postMessage({ type: 'gitnext-shell-action', action: 'open-shortcuts' }, targetOrigin);
      }
    } else if ((ev.metaKey || ev.ctrlKey) && ev.shiftKey && !ev.altKey && (ev.key === 'f' || ev.key === 'F')) {
      if (window.parent && window.parent !== window) {
        ev.preventDefault();
        window.parent.postMessage({ type: 'gitnext-shell-action', action: 'open-content-search' }, targetOrigin);
      }
    } else if ((ev.metaKey || ev.ctrlKey) && (ev.key === 'k' || ev.key === 'K') && !ev.shiftKey) {
      if (window.parent && window.parent !== window) {
        ev.preventDefault();
        window.parent.postMessage({ type: 'gitnext-shell-action', action: 'focus-search' }, targetOrigin);
      }
    } else if ((ev.metaKey || ev.ctrlKey) && (ev.key === 'p' || ev.key === 'P')) {
      if (window.parent && window.parent !== window) {
        ev.preventDefault();
        window.parent.postMessage({ type: 'gitnext-shell-action', action: 'open-command-palette' }, targetOrigin);
      }
    } else if ((ev.metaKey || ev.ctrlKey) && !ev.shiftKey && !ev.altKey && (ev.key === 'e' || ev.key === 'E')) {
      if (window.parent && window.parent !== window) {
        ev.preventDefault();
        window.parent.postMessage({ type: 'gitnext-shell-action', action: 'open-repo-files' }, targetOrigin);
      }
    } else if ((ev.metaKey || ev.ctrlKey) && !ev.altKey && ev.key === '\\') {
      if (window.parent && window.parent !== window) {
        ev.preventDefault();
        window.parent.postMessage({ type: 'gitnext-shell-action', action: 'toggle-split-layout', shiftKey: !!ev.shiftKey }, targetOrigin);
      }
    }
  });

  window.acquireVsCodeApi = function () {
    return {
      postMessage: function (msg) {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: 'gitnext-webview-req', payload: msg }, targetOrigin);
        }
      },
      getState: function () {
        try {
          var raw = sessionStorage.getItem(STATE_KEY);
          return raw ? JSON.parse(raw) : null;
        } catch (_) {
          return null;
        }
      },
      setState: function (state) {
        try {
          sessionStorage.setItem(STATE_KEY, JSON.stringify(state));
        } catch (_) {}
      }
    };
  };
})();
