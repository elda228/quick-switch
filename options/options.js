// ============================================================================
// QUICK SWITCH - Options Page Logic
// ============================================================================

const Options = (() => {
  // Default settings
  const defaults = {
    autoCloseAfterToggle: false,
    sortBy: 'name',
    theme: 'auto'
  };

  // DOM Elements
  const elements = {
    autoClose: null,
    sortBy: null,
    theme: null,
    saveBtn: null,
    resetBtn: null,
    statusEl: null,
    versionEl: null,
    shortcutsLink: null
  };

  // ========== INITIALIZATION ==========
  const init = () => {
    cacheElements();
    loadSettings();
    setupListeners();
    displayVersion();
    setupLinks();
  };

  // ========== CACHE DOM ELEMENTS ==========
  const cacheElements = () => {
    elements.autoClose = document.getElementById('auto-close');
    elements.sortBy = document.getElementById('sort-by');
    elements.theme = document.getElementById('theme');
    elements.saveBtn = document.getElementById('save');
    elements.resetBtn = document.getElementById('reset');
    elements.statusEl = document.getElementById('status');
    elements.versionEl = document.getElementById('version');
    elements.shortcutsLink = document.getElementById('shortcuts-link');
  };

  // ========== LOAD SETTINGS ==========
  const loadSettings = () => {
    if (!chrome?.storage?.local) {
      showStatus('Storage API not available', 'error');
      return;
    }

    chrome.storage.local.get(defaults, (settings) => {
      if (elements.autoClose) elements.autoClose.checked = settings.autoCloseAfterToggle;
      if (elements.sortBy) elements.sortBy.value = settings.sortBy;
      if (elements.theme) elements.theme.value = settings.theme;

      // Apply theme to options page
      applyTheme(settings.theme);
    });
  };

  // ========== SAVE SETTINGS ==========
  const saveSettings = () => {
    if (!elements.autoClose || !elements.sortBy || !elements.theme) {
      showStatus('Settings elements not found', 'error');
      return;
    }

    const settings = {
      autoCloseAfterToggle: elements.autoClose.checked,
      sortBy: elements.sortBy.value,
      theme: elements.theme.value
    };

    if (!chrome?.storage?.local) {
      showStatus('Storage API not available', 'error');
      return;
    }

    chrome.storage.local.set(settings, () => {
      if (chrome.runtime.lastError) {
        showStatus('Failed to save settings: ' + chrome.runtime.lastError.message, 'error');
        return;
      }

      showStatus('Settings saved successfully!', 'success');
      applyTheme(settings.theme);
    });
  };

  // ========== RESET SETTINGS ==========
  const resetSettings = () => {
    const confirmed = confirm('Reset all settings to defaults?');
    if (!confirmed) return;

    if (!chrome?.storage?.local) {
      showStatus('Storage API not available', 'error');
      return;
    }

    chrome.storage.local.set(defaults, () => {
      if (chrome.runtime.lastError) {
        showStatus('Failed to reset settings: ' + chrome.runtime.lastError.message, 'error');
        return;
      }

      // Update UI
      if (elements.autoClose) elements.autoClose.checked = defaults.autoCloseAfterToggle;
      if (elements.sortBy) elements.sortBy.value = defaults.sortBy;
      if (elements.theme) elements.theme.value = defaults.theme;

      showStatus('Settings reset to defaults', 'success');
      applyTheme(defaults.theme);
    });
  };

  // ========== SETUP EVENT LISTENERS ==========
  const setupListeners = () => {
    elements.saveBtn?.addEventListener('click', saveSettings);
    elements.resetBtn?.addEventListener('click', resetSettings);

    // Live theme preview
    elements.theme?.addEventListener('change', (e) => {
      applyTheme(e.target.value);
    });
  };

  // ========== DISPLAY VERSION ==========
  const displayVersion = () => {
    try {
      const manifest = chrome.runtime.getManifest();
      if (elements.versionEl && manifest) {
        elements.versionEl.textContent = manifest.version;
      }
    } catch (e) {
      if (elements.versionEl) {
        elements.versionEl.textContent = 'Unknown';
      }
    }
  };

  // ========== SETUP LINKS ==========
  const setupLinks = () => {
    // Shortcuts link
    elements.shortcutsLink?.addEventListener('click', (e) => {
      e.preventDefault();
      
      // Different URL for different browsers
      const isFirefox = typeof browser !== 'undefined';
      const isEdge = navigator.userAgent.includes('Edg/');
      
      let shortcutsUrl;
      if (isFirefox) {
        shortcutsUrl = 'about:addons';
      } else if (isEdge) {
        shortcutsUrl = 'edge://extensions/shortcuts';
      } else {
        shortcutsUrl = 'chrome://extensions/shortcuts';
      }
      
      // Try to open in new tab (may not work for chrome:// URLs)
      chrome.tabs.create({ url: shortcutsUrl }).catch(() => {
        // Fallback: show instructions
        alert(`To change keyboard shortcuts, navigate to:\n${shortcutsUrl}`);
      });
    });
  };

  // ========== APPLY THEME ==========
  const applyTheme = (theme) => {
    document.body.classList.remove('theme-light', 'theme-dark');
    if (theme === 'light') {
      document.body.classList.add('theme-light');
    } else if (theme === 'dark') {
      document.body.classList.add('theme-dark');
    }
  };

  // ========== SHOW STATUS ==========
  const showStatus = (message, type) => {
    if (!elements.statusEl) return;

    elements.statusEl.textContent = message;
    elements.statusEl.className = `status ${type}`;
    elements.statusEl.hidden = false;

    // Auto-hide after 3 seconds
    setTimeout(() => {
      elements.statusEl.hidden = true;
    }, 3000);
  };

  // ========== PUBLIC API ==========
  return { init };
})();

// Start when page loads
document.addEventListener('DOMContentLoaded', () => {
  Options.init();
});
