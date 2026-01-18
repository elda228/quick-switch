// ============================================================================
// QUICK SWITCH - Core Extension Management
// Adaptive popup: max 400x600, responsive cells based on extension count
// ============================================================================

// Load constants (with fallback)
const STORAGE_KEYS = (typeof window !== 'undefined' && window.QUICK_SWITCH?.STORAGE_KEYS) || {
  PROFILES: 'profiles',
  ACTIVE_PROFILE_ID: 'activeProfileId',
  DEFAULT_PROFILE: 'defaultProfile',
  SORT_BY: 'sortBy',
  AUTO_CLOSE: 'autoCloseAfterToggle',
  THEME: 'theme'
};

// Layout constants
const LAYOUT = {
  MAX_HEIGHT: 600,
  MAX_WIDTH: 400,
  HEADER_HEIGHT: 106, // 12px padding*2 + 36px select + 10px gap + 36px search
  FOOTER_HEIGHT: 60,  // 12px padding*2 + 36px buttons
  LIST_PADDING: 20,   // 10px padding * 2
  
  // Standard item sizes (for ≤5 extensions)
  MAX_ITEM_HEIGHT: 64,
  MIN_ITEM_HEIGHT: 40,
  ITEM_GAP: 8,
  
  // Icon and font sizes for scaling
  MAX_ICON_SIZE: 36,
  MIN_ICON_SIZE: 24,
  MAX_NAME_FONT: 13,
  MIN_NAME_FONT: 11,
  MAX_META_FONT: 12,
  MIN_META_FONT: 10,
  MAX_PADDING: 10,
  MIN_PADDING: 6,
  
  // Thresholds
  COMPACT_THRESHOLD: 5,   // More than 5 = start compacting
  SCROLL_THRESHOLD: 12    // More than this = enable scroll
};

// ========== PROFILE MANAGER ==========
const ProfileManager = (() => {
  const generateId = () => {
    return 'profile-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9);
  };

  const loadProfiles = () => {
    return new Promise(resolve => {
      if (!chrome?.storage?.local) {
        resolve([]);
        return;
      }
      chrome.storage.local.get([STORAGE_KEYS.PROFILES], (result) => {
        resolve(result[STORAGE_KEYS.PROFILES] || []);
      });
    });
  };

  const getActiveProfileId = () => {
    return new Promise(resolve => {
      if (!chrome?.storage?.local) {
        resolve(null);
        return;
      }
      chrome.storage.local.get([STORAGE_KEYS.ACTIVE_PROFILE_ID], (result) => {
        resolve(result[STORAGE_KEYS.ACTIVE_PROFILE_ID] || null);
      });
    });
  };

  const saveProfile = (profile) => {
    return new Promise((resolve, reject) => {
      if (!chrome?.storage?.local) {
        resolve(profile);
        return;
      }
      loadProfiles().then(profiles => {
        const existingIndex = profiles.findIndex(p => p.id === profile.id);
        if (existingIndex >= 0) {
          profiles[existingIndex] = { ...profile, updatedAt: Date.now() };
        } else {
          profiles.push(profile);
        }
        chrome.storage.local.set({ [STORAGE_KEYS.PROFILES]: profiles }, () => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
          } else {
            resolve(profile);
          }
        });
      });
    });
  };

  const deleteProfile = (profileId) => {
    return new Promise((resolve, reject) => {
      if (!chrome?.storage?.local) {
        resolve();
        return;
      }
      loadProfiles().then(profiles => {
        const filtered = profiles.filter(p => p.id !== profileId);
        chrome.storage.local.set({ [STORAGE_KEYS.PROFILES]: filtered }, () => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
          } else {
            getActiveProfileId().then(activeId => {
              if (activeId === profileId) {
                chrome.storage.local.set({ [STORAGE_KEYS.ACTIVE_PROFILE_ID]: null });
              }
            });
            resolve();
          }
        });
      });
    });
  };

  const setActiveProfile = (profileId) => {
    return new Promise((resolve, reject) => {
      if (!chrome?.storage?.local) {
        resolve();
        return;
      }
      chrome.storage.local.set({ [STORAGE_KEYS.ACTIVE_PROFILE_ID]: profileId }, () => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve();
        }
      });
    });
  };

  const createProfileFromCurrent = (name, extensions) => {
    const enabledExtensions = extensions
      .filter(ext => ext.enabled)
      .map(ext => ext.id);
    return {
      id: generateId(),
      name: name.trim(),
      enabledExtensions,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
  };

  const applyProfile = (profile, allExtensions) => {
    return new Promise((resolve, reject) => {
      if (!chrome?.management?.setEnabled) {
        reject(new Error('Management API not available'));
        return;
      }
      const promises = allExtensions.map(ext => {
        const shouldBeEnabled = profile.enabledExtensions.includes(ext.id);
        if (ext.enabled === shouldBeEnabled) {
          return Promise.resolve();
        }
        return new Promise((res, rej) => {
          chrome.management.setEnabled(ext.id, shouldBeEnabled, () => {
            if (chrome.runtime.lastError) {
              rej(new Error(chrome.runtime.lastError.message));
            } else {
              ext.enabled = shouldBeEnabled;
              res();
            }
          });
        });
      });
      Promise.all(promises)
        .then(() => resolve())
        .catch(err => reject(err));
    });
  };

  return {
    loadProfiles,
    getActiveProfileId,
    saveProfile,
    deleteProfile,
    setActiveProfile,
    createProfileFromCurrent,
    applyProfile
  };
})();

const QuickSwitch = (() => {
  // State
  let extensions = [];
  let filteredExtensions = [];
  let profiles = [];
  let activeProfileId = null;
  let settings = {
    sortBy: 'name',
    autoCloseAfterToggle: false,
    theme: 'auto'
  };

  // DOM Elements
  const elements = {
    searchInput: null,
    extensionsList: null,
    settingsBtn: null,
    enableAllBtn: null,
    disableAllBtn: null,
    profileSelector: null,
    createProfileBtn: null,
    manageProfilesBtn: null,
    createProfileModal: null,
    manageProfilesModal: null,
    editProfileModal: null
  };

  // ========== INITIALIZATION ==========
  const init = async () => {
    try {
      cacheElements();
      settings = await getSettings();
      applyTheme(settings.theme);
      profiles = await ProfileManager.loadProfiles();
      activeProfileId = await ProfileManager.getActiveProfileId();
      extensions = await loadExtensions();
      filteredExtensions = [...extensions];
      renderProfileSelector();
      renderExtensions(filteredExtensions);
      setupListeners();
      setupProfileListeners();
      setupModalListeners();
      setupRealtimeListeners();
      elements.searchInput?.focus();
      } catch (err) {
        showError(`Failed to load: ${err.message}`);
      }
  };

  // ========== CACHE DOM ELEMENTS ==========
  const cacheElements = () => {
    elements.searchInput = document.getElementById('search');
    elements.extensionsList = document.getElementById('extensions-list');
    elements.settingsBtn = document.getElementById('settings-btn');
    elements.enableAllBtn = document.getElementById('enable-all');
    elements.disableAllBtn = document.getElementById('disable-all');
    elements.profileSelector = document.getElementById('profile-selector');
    elements.createProfileBtn = document.getElementById('create-profile-btn');
    elements.manageProfilesBtn = document.getElementById('manage-profiles-btn');
    elements.createProfileModal = document.getElementById('create-profile-modal');
    elements.manageProfilesModal = document.getElementById('manage-profiles-modal');
    elements.editProfileModal = document.getElementById('edit-profile-modal');
  };

  // ========== LOAD EXTENSIONS ==========
  const loadExtensions = () => {
    return new Promise((resolve, reject) => {
      if (!chrome?.management?.getAll) {
        reject(new Error('Management API not available'));
        return;
      }

      chrome.management.getAll((items) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        const filtered = items.filter(ext => {
          if (ext.id === chrome.runtime.id) return false;
          if (ext.type !== 'extension') return false;
          return true;
        });
        const sorted = sortExtensions(filtered, settings.sortBy);
        resolve(sorted);
      });
    });
  };

  // ========== SORT EXTENSIONS ==========
  const sortExtensions = (exts, sortBy) => {
    return [...exts].sort((a, b) => {
      switch (sortBy) {
        case 'status':
          if (a.enabled !== b.enabled) {
            return b.enabled - a.enabled;
          }
          return a.name.localeCompare(b.name);
        case 'name':
        default:
          return a.name.localeCompare(b.name);
      }
    });
  };

  // ========== CALCULATE ADAPTIVE LAYOUT ==========
  const calculateLayout = (count) => {
    const { 
      MAX_HEIGHT, HEADER_HEIGHT, FOOTER_HEIGHT, LIST_PADDING,
      MAX_ITEM_HEIGHT, MIN_ITEM_HEIGHT, ITEM_GAP,
      MAX_ICON_SIZE, MIN_ICON_SIZE,
      MAX_NAME_FONT, MIN_NAME_FONT,
      MAX_META_FONT, MIN_META_FONT,
      MAX_PADDING, MIN_PADDING,
      COMPACT_THRESHOLD, SCROLL_THRESHOLD 
    } = LAYOUT;
    
    // Available space for the list content
    const availableHeight = MAX_HEIGHT - HEADER_HEIGHT - FOOTER_HEIGHT - LIST_PADDING;
    
    // If no extensions or very few, use max sizes
    if (count <= 0) {
      return {
        itemHeight: MAX_ITEM_HEIGHT,
        itemPadding: MAX_PADDING,
        itemGap: ITEM_GAP,
        iconSize: MAX_ICON_SIZE,
        nameFontSize: MAX_NAME_FONT,
        metaFontSize: MAX_META_FONT,
        needsScroll: false,
        isCompact: false
      };
    }
    
    // Calculate the exact item height needed to fit all extensions
    // Formula: count * itemHeight + (count - 1) * gap = availableHeight
    // itemHeight = (availableHeight - (count - 1) * gap) / count
    const calculatedHeight = (availableHeight - (count - 1) * ITEM_GAP) / count;
    
    // Clamp to min/max
    let itemHeight = Math.floor(calculatedHeight);
    let needsScroll = false;
    
    // If calculated height is less than minimum, enable scroll
    if (itemHeight < MIN_ITEM_HEIGHT) {
      itemHeight = MIN_ITEM_HEIGHT;
      needsScroll = true;
    }
    
    // If calculated height is more than maximum, use maximum
    if (itemHeight > MAX_ITEM_HEIGHT) {
      itemHeight = MAX_ITEM_HEIGHT;
    }
    
    // Calculate scale factor (0 = minimum size, 1 = maximum size)
    const scale = (itemHeight - MIN_ITEM_HEIGHT) / (MAX_ITEM_HEIGHT - MIN_ITEM_HEIGHT);
    
    // Interpolate all sizes based on scale
    const iconSize = Math.round(MIN_ICON_SIZE + (MAX_ICON_SIZE - MIN_ICON_SIZE) * scale);
    const nameFontSize = Math.round(MIN_NAME_FONT + (MAX_NAME_FONT - MIN_NAME_FONT) * scale);
    const metaFontSize = Math.round(MIN_META_FONT + (MAX_META_FONT - MIN_META_FONT) * scale);
    const itemPadding = Math.round(MIN_PADDING + (MAX_PADDING - MIN_PADDING) * scale);
    
    const isCompact = count > COMPACT_THRESHOLD;
    
    return {
      itemHeight,
      itemPadding,
      itemGap: ITEM_GAP,
      iconSize,
      nameFontSize,
      metaFontSize,
      needsScroll,
      isCompact
    };
  };

  // ========== APPLY LAYOUT CSS VARIABLES ==========
  const applyLayout = (layout) => {
    const root = document.documentElement;
    root.style.setProperty('--item-height', `${layout.itemHeight}px`);
    root.style.setProperty('--item-padding', `${layout.itemPadding}px`);
    root.style.setProperty('--item-gap', `${layout.itemGap}px`);
    root.style.setProperty('--icon-size', `${layout.iconSize}px`);
    root.style.setProperty('--name-font-size', `${layout.nameFontSize}px`);
    root.style.setProperty('--meta-font-size', `${layout.metaFontSize}px`);
    
    const list = elements.extensionsList;
    if (list) {
      list.classList.toggle('compact', layout.isCompact);
      list.classList.toggle('has-scroll', layout.needsScroll);
    }
  };

  // ========== RENDER EXTENSIONS ==========
  const renderExtensions = (exts) => {
    const container = elements.extensionsList;
    if (!container) return;

    container.innerHTML = '';
    
    // Calculate and apply layout based on count
    const layout = calculateLayout(exts.length);
    applyLayout(layout);

    if (exts.length === 0) {
      const query = elements.searchInput?.value?.trim();
      if (query) {
        container.innerHTML = `
          <div class="empty">
            <svg class="empty-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"></path>
            </svg>
            <div>No extensions match "${escapeHtml(query)}"</div>
          </div>
        `;
      } else {
        container.innerHTML = `
          <div class="empty">
            <svg class="empty-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M20.5 11H19V7c0-1.1-.9-2-2-2h-4V3.5C13 2.12 11.88 1 10.5 1S8 2.12 8 3.5V5H4c-1.1 0-2 .9-2 2v4h1.5C4.88 11 6 12.12 6 13.5S4.88 16 3.5 16H2v4c0 1.1.9 2 2 2h4v-1.5C8 19.12 9.12 18 10.5 18s2.5 1.12 2.5 2.5V22h4c1.1 0 2-.9 2-2v-4h-1.5c-1.38 0-2.5-1.12-2.5-2.5S18.12 11 19.5 11h1z"></path>
            </svg>
            <div>No extensions installed</div>
          </div>
        `;
      }
      adjustPopupHeight(0);
      return;
    }

    const fragment = document.createDocumentFragment();
    exts.forEach((ext, index) => {
      const item = createExtensionItem(ext, index);
      fragment.appendChild(item);
    });
    container.appendChild(fragment);
    
    // Adjust popup height after render
    requestAnimationFrame(() => {
      adjustPopupHeight(exts.length);
    });
  };

  // ========== CREATE EXTENSION ITEM ==========
  const createExtensionItem = (ext, index) => {
    const div = document.createElement('div');
    div.className = `extension-item ${ext.enabled ? 'enabled' : 'disabled'}`;
    div.dataset.id = ext.id;
    div.style.animationDelay = `${index * 20}ms`;

    const iconUrl = getExtensionIcon(ext);

    div.innerHTML = `
      <img src="${iconUrl}" alt="" class="icon" onerror="this.src='../icons/default-extension.svg'">
      <div class="info">
        <div class="name" title="${escapeHtml(ext.name)}">${escapeHtml(ext.name)}</div>
        <div class="meta">
          <span class="version">v${escapeHtml(ext.version)}</span>
        </div>
      </div>
      <label class="toggle" title="${ext.enabled ? 'Click to disable' : 'Click to enable'}">
        <input type="checkbox" class="toggle-input" ${ext.enabled ? 'checked' : ''} aria-label="Toggle ${escapeHtml(ext.name)}">
        <span class="toggle-slider"></span>
      </label>
    `;

    const toggleInput = div.querySelector('.toggle-input');
    toggleInput.addEventListener('change', (e) => {
      handleToggle(ext.id, e.target.checked, div);
    });

    return div;
  };

  // ========== ADJUST POPUP HEIGHT ==========
  const adjustPopupHeight = (count) => {
    const popup = document.querySelector('.popup');
    const list = elements.extensionsList;
    if (!popup || !list) return;

    const layout = calculateLayout(count);
    const { MAX_HEIGHT, HEADER_HEIGHT, FOOTER_HEIGHT, LIST_PADDING } = LAYOUT;
    
    if (count === 0) {
      // Empty state - minimum height
      const minHeight = 200;
      document.body.style.height = `${minHeight}px`;
      document.documentElement.style.height = `${minHeight}px`;
      return;
    }
    
    // Calculate total content height
    const listContentHeight = count * layout.itemHeight + (count - 1) * layout.itemGap + LIST_PADDING;
    const totalHeight = HEADER_HEIGHT + listContentHeight + FOOTER_HEIGHT;
    
    // Clamp to max height
    const finalHeight = Math.min(totalHeight, MAX_HEIGHT);
    
    document.body.style.height = `${finalHeight}px`;
    document.documentElement.style.height = `${finalHeight}px`;
    popup.style.height = `${finalHeight}px`;
    
    // Set list max height for scroll mode
    if (layout.needsScroll) {
      const listMaxHeight = MAX_HEIGHT - HEADER_HEIGHT - FOOTER_HEIGHT;
      list.style.maxHeight = `${listMaxHeight}px`;
    } else {
      list.style.maxHeight = 'none';
    }
  };

  // ========== PROFILE FUNCTIONS ==========
  const renderProfileSelector = () => {
    const selector = elements.profileSelector;
    if (!selector) return;

    selector.innerHTML = '<option value="none">Current State</option>';
    
    profiles.forEach(profile => {
      const option = document.createElement('option');
      option.value = profile.id;
      option.textContent = profile.name;
      if (profile.id === activeProfileId) {
        option.selected = true;
      }
      selector.appendChild(option);
    });
  };

  const updateProfilePreview = () => {
    const previewList = document.getElementById('profile-preview-list');
    const previewCount = document.getElementById('profile-preview-count');
    if (!previewList || !previewCount) return;

    const enabled = extensions.filter(ext => ext.enabled);
    previewCount.textContent = enabled.length;

    previewList.innerHTML = '';
    enabled.forEach(ext => {
      const item = document.createElement('div');
      item.className = 'profile-preview-item';
      const iconUrl = getExtensionIcon(ext);
      item.innerHTML = `
        <img src="${iconUrl}" alt="" class="icon" onerror="this.src='../icons/default-extension.svg'">
        <span>${escapeHtml(ext.name)}</span>
      `;
      previewList.appendChild(item);
    });
  };

  const setupProfileListeners = () => {
    elements.profileSelector?.addEventListener('change', async (e) => {
      const profileId = e.target.value;
      
      if (profileId === 'none') {
        await ProfileManager.setActiveProfile(null);
        activeProfileId = null;
        return;
      }

      const profile = profiles.find(p => p.id === profileId);
      if (!profile) return;

      try {
        await ProfileManager.applyProfile(profile, extensions);
        await ProfileManager.setActiveProfile(profileId);
        activeProfileId = profileId;
        extensions = await loadExtensions();
        filteredExtensions = [...extensions];
        renderExtensions(filteredExtensions);
      } catch (err) {
        showError(`Failed to apply profile: ${err.message}`);
      }
    });

    elements.createProfileBtn?.addEventListener('click', () => {
      updateProfilePreview();
      elements.createProfileModal?.removeAttribute('hidden');
      const nameInput = document.getElementById('profile-name-input');
      if (nameInput) {
        nameInput.value = '';
        nameInput.focus();
      }
    });

    elements.manageProfilesBtn?.addEventListener('click', () => {
      renderProfilesList();
      elements.manageProfilesModal?.removeAttribute('hidden');
    });
  };

  const setupModalListeners = () => {
    const modals = [elements.createProfileModal, elements.manageProfilesModal, elements.editProfileModal];
    modals.forEach(modal => {
      if (!modal) return;
      const overlay = modal.querySelector('.modal-overlay');
      const closeBtn = modal.querySelector('.modal-close');
      
      overlay?.addEventListener('click', () => {
        modal.setAttribute('hidden', '');
      });
      
      closeBtn?.addEventListener('click', () => {
        modal.setAttribute('hidden', '');
      });
    });

    const createSaveBtn = document.getElementById('create-profile-save');
    const createCancelBtn = document.getElementById('create-profile-cancel');
    const profileNameInput = document.getElementById('profile-name-input');

    createSaveBtn?.addEventListener('click', async () => {
      const name = profileNameInput?.value?.trim();
      if (!name) {
        alert('Please enter a profile name');
        return;
      }

      if (profiles.some(p => p.name.toLowerCase() === name.toLowerCase())) {
        alert('A profile with this name already exists');
        return;
      }

      try {
        const profile = ProfileManager.createProfileFromCurrent(name, extensions);
        await ProfileManager.saveProfile(profile);
        profiles.push(profile);
        renderProfileSelector();
        elements.createProfileModal?.setAttribute('hidden', '');
      } catch (err) {
        showError(`Failed to create profile: ${err.message}`);
      }
    });

    createCancelBtn?.addEventListener('click', () => {
      elements.createProfileModal?.setAttribute('hidden', '');
    });

    const editSaveBtn = document.getElementById('edit-profile-save');
    const editCancelBtn = document.getElementById('edit-profile-cancel');
    const editNameInput = document.getElementById('edit-profile-name-input');
    let editingProfileId = null;

    editSaveBtn?.addEventListener('click', async () => {
      const name = editNameInput?.value?.trim();
      if (!name || !editingProfileId) return;

      if (profiles.some(p => p.id !== editingProfileId && p.name.toLowerCase() === name.toLowerCase())) {
        alert('A profile with this name already exists');
        return;
      }

      try {
        const profile = profiles.find(p => p.id === editingProfileId);
        if (profile) {
          profile.name = name;
          await ProfileManager.saveProfile(profile);
          renderProfileSelector();
          renderProfilesList();
          elements.editProfileModal?.setAttribute('hidden', '');
          editingProfileId = null;
        }
      } catch (err) {
        showError(`Failed to update profile: ${err.message}`);
      }
    });

    editCancelBtn?.addEventListener('click', () => {
      elements.editProfileModal?.setAttribute('hidden', '');
      editingProfileId = null;
    });

    window.openEditProfileModal = (profileId) => {
      const profile = profiles.find(p => p.id === profileId);
      if (profile && editNameInput) {
        editingProfileId = profileId;
        editNameInput.value = profile.name;
        elements.editProfileModal?.removeAttribute('hidden');
        editNameInput.focus();
      }
    };
  };

  const renderProfilesList = () => {
    const list = document.getElementById('profiles-list');
    const emptyState = list?.querySelector('.empty-profiles');
    if (!list) return;

    if (profiles.length === 0) {
      if (emptyState) emptyState.removeAttribute('hidden');
      list.innerHTML = '';
      list.appendChild(emptyState || createEmptyProfilesState());
      return;
    }

    if (emptyState) emptyState.setAttribute('hidden', '');
    list.innerHTML = '';

    profiles.forEach(profile => {
      const item = document.createElement('div');
      item.className = 'profile-item';
      const enabledCount = profile.enabledExtensions.length;
      const isActive = profile.id === activeProfileId;
      
      item.innerHTML = `
        <div class="profile-item-info">
          <div class="profile-item-name">
            ${escapeHtml(profile.name)}
            ${isActive ? ' <span class="badge" aria-label="Active profile">Active</span>' : ''}
          </div>
          <div class="profile-item-meta">${enabledCount} extension${enabledCount !== 1 ? 's' : ''} enabled</div>
        </div>
        <div class="profile-item-actions">
          <button class="profile-item-btn btn-apply" title="Apply profile" aria-label="Apply profile" data-action="apply" data-id="${profile.id}">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M9 16.2l-3.5-3.5L4 14.2l5 5 12-12-1.4-1.4z"></path>
            </svg>
          </button>
          <button class="profile-item-btn" title="Rename profile" aria-label="Rename profile" data-action="edit" data-id="${profile.id}">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1.003 1.003 0 0 0 0-1.42l-2.34-2.34a1.003 1.003 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.84-1.82z"></path>
            </svg>
          </button>
          <button class="profile-item-btn btn-danger" title="Delete profile" aria-label="Delete profile" data-action="delete" data-id="${profile.id}">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"></path>
            </svg>
          </button>
        </div>
      `;

      const applyBtn = item.querySelector('[data-action="apply"]');
      const editBtn = item.querySelector('[data-action="edit"]');
      const deleteBtn = item.querySelector('[data-action="delete"]');

      applyBtn?.addEventListener('click', async () => {
        try {
          await ProfileManager.applyProfile(profile, extensions);
          await ProfileManager.setActiveProfile(profile.id);
          activeProfileId = profile.id;
          renderProfileSelector();
          extensions = await loadExtensions();
          filteredExtensions = [...extensions];
          renderExtensions(filteredExtensions);
          elements.manageProfilesModal?.setAttribute('hidden', '');
        } catch (err) {
          showError(`Failed to apply profile: ${err.message}`);
        }
      });

      editBtn?.addEventListener('click', () => {
        window.openEditProfileModal(profile.id);
      });

      deleteBtn?.addEventListener('click', async () => {
        if (!confirm(`Delete profile "${profile.name}"?`)) return;
        
        try {
          await ProfileManager.deleteProfile(profile.id);
          profiles = profiles.filter(p => p.id !== profile.id);
          if (activeProfileId === profile.id) {
            activeProfileId = null;
            await ProfileManager.setActiveProfile(null);
          }
          renderProfileSelector();
          renderProfilesList();
        } catch (err) {
          showError(`Failed to delete profile: ${err.message}`);
        }
      });

      list.appendChild(item);
    });

    const createFromCurrentBtn = document.getElementById('create-from-current-btn');
    if (createFromCurrentBtn) {
      createFromCurrentBtn.addEventListener('click', () => {
        elements.manageProfilesModal?.setAttribute('hidden', '');
        updateProfilePreview();
        elements.createProfileModal?.removeAttribute('hidden');
        const nameInput = document.getElementById('profile-name-input');
        if (nameInput) {
          nameInput.value = '';
          nameInput.focus();
        }
      });
    }
  };

  const createEmptyProfilesState = () => {
    const div = document.createElement('div');
    div.className = 'empty-profiles';
    div.innerHTML = `
      <svg class="empty-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="currentColor" d="M17 3H7c-1.1 0-2 .9-2 2v16l7-3 7 3V5c0-1.1-.9-2-2-2z"></path>
      </svg>
      <div>No profiles created yet</div>
      <button id="create-from-current-btn" class="btn btn-primary" style="margin-top: 16px;">Create from Current State</button>
    `;
    return div;
  };

  const autoSaveActiveProfile = async () => {
    if (!activeProfileId) return;

    const profile = profiles.find(p => p.id === activeProfileId);
    if (!profile) return;

    profile.enabledExtensions = extensions
      .filter(ext => ext.enabled)
      .map(ext => ext.id);
    profile.updatedAt = Date.now();

    try {
      await ProfileManager.saveProfile(profile);
    } catch (err) {
      // Silently fail - profile will be saved on next manual save
    }
  };

  // ========== HANDLE TOGGLE ==========
  const handleToggle = async (extensionId, enabled, itemElement) => {
    if (!chrome?.management?.setEnabled) {
      showError('Management API not available');
      return;
    }

    itemElement.classList.toggle('enabled', enabled);
    itemElement.classList.toggle('disabled', !enabled);

    chrome.management.setEnabled(extensionId, enabled, () => {
      if (chrome.runtime.lastError) {
        itemElement.classList.toggle('enabled', !enabled);
        itemElement.classList.toggle('disabled', enabled);
        const checkbox = itemElement.querySelector('.toggle-input');
        if (checkbox) checkbox.checked = !enabled;
        showError(`Failed to toggle: ${chrome.runtime.lastError.message}`);
        return;
      }

      const ext = extensions.find(e => e.id === extensionId);
      if (ext) ext.enabled = enabled;

      const toggle = itemElement.querySelector('.toggle');
      if (toggle) toggle.title = enabled ? 'Click to disable' : 'Click to enable';

      autoSaveActiveProfile();

      if (settings.autoCloseAfterToggle) {
        setTimeout(() => window.close(), 150);
      }
    });
  };

  // ========== UPDATE EXTENSION ITEM ==========
  const updateExtensionItem = (extensionId, enabled) => {
    const item = document.querySelector(`[data-id="${extensionId}"]`);
    if (item) {
      item.classList.toggle('enabled', enabled);
      item.classList.toggle('disabled', !enabled);
      
      const checkbox = item.querySelector('.toggle-input');
      if (checkbox) checkbox.checked = enabled;

      const toggle = item.querySelector('.toggle');
      if (toggle) toggle.title = enabled ? 'Click to disable' : 'Click to enable';
    }

    const ext = extensions.find(e => e.id === extensionId);
    if (ext) ext.enabled = enabled;
  };

  // ========== SETUP EVENT LISTENERS ==========
  const setupListeners = () => {
    let searchTimeout;
    elements.searchInput?.addEventListener('input', (e) => {
      clearTimeout(searchTimeout);
      searchTimeout = setTimeout(() => {
        const query = e.target.value.toLowerCase().trim();
        if (query) {
          filteredExtensions = extensions.filter(ext =>
            ext.name.toLowerCase().includes(query)
          );
        } else {
          filteredExtensions = [...extensions];
        }
        renderExtensions(filteredExtensions);
      }, 100);
    });

    elements.searchInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (e.target.value) {
          e.target.value = '';
          filteredExtensions = [...extensions];
          renderExtensions(filteredExtensions);
        } else {
          window.close();
        }
      }
    });

    elements.settingsBtn?.addEventListener('click', () => {
      if (chrome?.runtime?.openOptionsPage) {
        chrome.runtime.openOptionsPage(() => {
          if (chrome.runtime.lastError) {
            console.error('Failed to open options page:', chrome.runtime.lastError.message);
          }
        });
      } else {
        showError('Options page not available');
      }
    });

    elements.enableAllBtn?.addEventListener('click', () => {
      bulkToggle(true);
    });

    elements.disableAllBtn?.addEventListener('click', () => {
      bulkToggle(false);
    });
  };

  // ========== BULK TOGGLE ==========
  const bulkToggle = (enabled) => {
    const targetExtensions = filteredExtensions.filter(ext => ext.enabled !== enabled);
    
    if (targetExtensions.length === 0) {
      return;
    }

    const count = targetExtensions.length;
    const confirmed = confirm(`${enabled ? 'Enable' : 'Disable'} ${count} extension${count > 1 ? 's' : ''}?`);

    if (!confirmed) return;

    if (!chrome?.management?.setEnabled) {
      showError('Management API not available');
      return;
    }

    let completed = 0;
    const total = targetExtensions.length;

    targetExtensions.forEach(ext => {
      chrome.management.setEnabled(ext.id, enabled, () => {
        if (chrome.runtime.lastError) {
          showError(`Failed to toggle ${ext.name}: ${chrome.runtime.lastError.message}`);
        } else {
          updateExtensionItem(ext.id, enabled);
        }

        completed++;
        if (completed === total) {
          autoSaveActiveProfile();
        }
      });
    });
  };

  // ========== REAL-TIME UPDATES ==========
  const setupRealtimeListeners = () => {
    if (!chrome?.management) return;

    chrome.management.onEnabled.addListener((ext) => {
      updateExtensionItem(ext.id, true);
    });

    chrome.management.onDisabled.addListener((ext) => {
      updateExtensionItem(ext.id, false);
    });

    chrome.management.onInstalled.addListener(async (ext) => {
      if (ext.type === 'extension' && ext.id !== chrome.runtime.id) {
        extensions = await loadExtensions();
        const query = elements.searchInput?.value?.toLowerCase().trim();
        if (query) {
          filteredExtensions = extensions.filter(e => 
            e.name.toLowerCase().includes(query)
          );
        } else {
          filteredExtensions = [...extensions];
        }
        renderExtensions(filteredExtensions);
      }
    });

    chrome.management.onUninstalled.addListener((extId) => {
      const item = document.querySelector(`[data-id="${extId}"]`);
      if (item) {
        item.style.opacity = '0';
        item.style.transform = 'translateX(-20px)';
        setTimeout(() => item.remove(), 150);
      }

      extensions = extensions.filter(e => e.id !== extId);
      filteredExtensions = filteredExtensions.filter(e => e.id !== extId);

      if (filteredExtensions.length === 0) {
        renderExtensions([]);
      } else {
        requestAnimationFrame(() => {
          adjustPopupHeight(filteredExtensions.length);
        });
      }
    });
  };

  // ========== HELPER FUNCTIONS ==========
  const getExtensionIcon = (ext) => {
    if (ext.icons && ext.icons.length > 0) {
      const sortedIcons = [...ext.icons].sort((a, b) => b.size - a.size);
      return sortedIcons[0].url;
    }
    return '../icons/default-extension.svg';
  };

  const escapeHtml = (str) => {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  };

  const showError = (msg) => {
    const container = elements.extensionsList;
    if (container) {
      container.innerHTML = `
        <div class="error">
          <svg class="empty-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="currentColor" d="M1 21h22L12 2 1 21zM13 18h-2v-2h2v2zm0-4h-2v-4h2v4z"></path>
          </svg>
          <div>${escapeHtml(msg)}</div>
        </div>
      `;
    }
  };

  const getSettings = () => {
    return new Promise(resolve => {
      if (!chrome?.storage?.local) {
        resolve({
          sortBy: 'name',
          autoCloseAfterToggle: false,
          theme: 'auto'
        });
        return;
      }

      chrome.storage.local.get({
        sortBy: 'name',
        autoCloseAfterToggle: false,
        theme: 'auto'
      }, (result) => {
        resolve(result);
      });
    });
  };

  const applyTheme = (theme) => {
    document.body.classList.remove('theme-light', 'theme-dark');
    if (theme === 'light') {
      document.body.classList.add('theme-light');
    } else if (theme === 'dark') {
      document.body.classList.add('theme-dark');
    }
  };

  // ========== PUBLIC API ==========
  return { init };
})();

// Start when popup opens
document.addEventListener('DOMContentLoaded', () => {
  QuickSwitch.init();
});
