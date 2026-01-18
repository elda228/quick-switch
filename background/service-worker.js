// ============================================================================
// QUICK SWITCH - Background Service Worker
// ============================================================================

// Handle keyboard shortcut command
// Note: The _execute_action command automatically opens the popup,
// so we don't need to handle it manually in most cases.
// This is kept for potential custom command handling in the future.

chrome.commands.onCommand.addListener((command) => {
  // Handle custom commands if needed
  // The default _execute_action command opens the popup automatically
});

// Listen for extension install/update
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    // Set default settings on first install
    if (chrome.storage?.local) {
      chrome.storage.local.set({
        sortBy: 'name',
        autoCloseAfterToggle: false,
        theme: 'auto'
      });
    }
  }
});

// Handle messages from popup if needed
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Handle different message types
  switch (message.type) {
    case 'ping':
      sendResponse({ status: 'ok' });
      break;
    default:
      sendResponse({ error: 'Unknown message type' });
  }
  
  return true; // Keep message channel open for async response
});

