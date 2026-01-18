// ============================================================================
// QUICK SWITCH - Shared Constants
// ============================================================================

const QUICK_SWITCH = {
  // Extension info
  NAME: 'Quick Switch',
  VERSION: '1.0.0',

  // Storage keys
  STORAGE_KEYS: {
    SORT_BY: 'sortBy',
    AUTO_CLOSE: 'autoCloseAfterToggle',
    THEME: 'theme',
    PROFILES: 'profiles',
    ACTIVE_PROFILE_ID: 'activeProfileId',
    DEFAULT_PROFILE: 'defaultProfile'
  },

  // Default settings
  DEFAULTS: {
    sortBy: 'name',
    autoCloseAfterToggle: false,
    theme: 'auto'
  },

  // Sort options
  SORT_OPTIONS: {
    NAME: 'name',
    STATUS: 'status'
  },

  // Theme options
  THEMES: {
    AUTO: 'auto',
    LIGHT: 'light',
    DARK: 'dark'
  },

  // UI Constants
  UI: {
    POPUP_WIDTH: 400,
    POPUP_MAX_HEIGHT: 600,
    SEARCH_DEBOUNCE_MS: 100,
    ANIMATION_DURATION_MS: 150,
    AUTO_CLOSE_DELAY_MS: 150,
    STATUS_DISPLAY_MS: 3000
  },

  // Messages
  MESSAGES: {
    LOADING: 'Loading extensions...',
    NO_EXTENSIONS: 'No extensions installed',
    NO_RESULTS: 'No extensions match',
    TOGGLE_ERROR: 'Failed to toggle extension',
    SETTINGS_SAVED: 'Settings saved successfully!',
    SETTINGS_RESET: 'Settings reset to defaults',
    MANAGEMENT_API_ERROR: 'Management API not available'
  }
};

// Make available globally if not using modules
if (typeof window !== 'undefined') {
  window.QUICK_SWITCH = QUICK_SWITCH;
}

// Export for module usage
if (typeof module !== 'undefined' && module.exports) {
  module.exports = QUICK_SWITCH;
}
