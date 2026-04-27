// Background service worker for network monitoring and coordination

const networkRequests = new Map();

// Monitor network requests for AI service detection
chrome.webRequest.onBeforeRequest.addListener(
  (details) => {
    const tabId = details.tabId;
    if (tabId < 0) return; // Skip non-tab requests
    
    if (!networkRequests.has(tabId)) {
      networkRequests.set(tabId, []);
    }
    
    networkRequests.get(tabId).push({
      url: details.url,
      type: details.type,
      timestamp: Date.now()
    });
    
    // Keep only last 100 requests per tab
    const requests = networkRequests.get(tabId);
    if (requests.length > 100) {
      requests.shift();
    }
  },
  { urls: ["<all_urls>"] }
);

// Clean up when tab is closed
chrome.tabs.onRemoved.addListener((tabId) => {
  networkRequests.delete(tabId);
});

// Handle messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'getNetworkRequests') {
    const requests = networkRequests.get(request.tabId) || [];
    sendResponse({ requests });
  }
  return true;
});
