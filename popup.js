// Popup UI controller

document.addEventListener('DOMContentLoaded', async () => {
  const initialEl = document.getElementById('initial');
  const loadingEl = document.getElementById('loading');
  const resultsEl = document.getElementById('results');
  const errorEl = document.getElementById('error');
  const detectBtn = document.getElementById('detectBtn');
  const retryBtn = document.getElementById('retryBtn');
  const redetectBtn = document.getElementById('redetectBtn');
  const clearCacheBtn = document.getElementById('clearCacheBtn');

  let retryCount = 0;
  const MAX_RETRIES = 3;
  const RETRY_DELAY = 1000; // 1 second

  // Load cached results on popup open
  await loadCachedResults();

  // Detect button click handler
  detectBtn.addEventListener('click', () => {
    initialEl.classList.add('hidden');
    retryCount = 0;
    analyzeCurrentTab();
  });

  // Retry button click handler
  retryBtn.addEventListener('click', () => {
    errorEl.classList.add('hidden');
    retryCount = 0;
    analyzeCurrentTab();
  });

  // Re-detect button click handler
  redetectBtn.addEventListener('click', async () => {
    retryCount = 0;
    resultsEl.classList.add('hidden');
    await analyzeCurrentTab(true); // Skip cache
  });

  // Clear cache button click handler
  clearCacheBtn.addEventListener('click', async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab && tab.url) {
        const cacheKey = `analysis_${tab.url}`;
        await chrome.storage.local.remove(cacheKey);
        
        // Show feedback
        clearCacheBtn.innerHTML = `
          <svg class="btn-icon-small" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
          Cleared!
        `;
        
        setTimeout(() => {
          clearCacheBtn.innerHTML = `
            <svg class="btn-icon-small" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"></polyline>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
            </svg>
            Clear Cache
          `;
        }, 2000);
      }
    } catch (e) {
      console.error('Failed to clear cache:', e);
    }
  });

  async function loadCachedResults() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id) return;

      const cacheKey = `analysis_${tab.url}`;
      const cached = await chrome.storage.local.get(cacheKey);
      
      if (cached[cacheKey]) {
        const data = cached[cacheKey];
        const age = Date.now() - data.timestamp;
        
        // Show cached results if less than 5 minutes old
        if (age < 5 * 60 * 1000) {
          initialEl.classList.add('hidden');
          displayResults(data.results);
          resultsEl.classList.remove('hidden');
        }
      }
    } catch (e) {
      console.log('No cached results available');
    }
  }

  async function analyzeCurrentTab(skipCache = false) {
    try {
      // Show loading state
      loadingEl.classList.remove('hidden');
      resultsEl.classList.add('hidden');
      errorEl.classList.add('hidden');

      // Get current tab
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      
      if (!tab || !tab.id) {
        throw new Error('No active tab found');
      }

      // Check cache first unless skipCache is true
      if (!skipCache) {
        const cacheKey = `analysis_${tab.url}`;
        const cached = await chrome.storage.local.get(cacheKey);
        
        if (cached[cacheKey]) {
          const data = cached[cacheKey];
          const age = Date.now() - data.timestamp;
          
          // Use cached results if less than 5 minutes old
          if (age < 5 * 60 * 1000) {
            displayResults(data.results);
            loadingEl.classList.add('hidden');
            resultsEl.classList.remove('hidden');
            retryCount = 0;
            return;
          }
        }
      }

      // Inject content script if needed (for pages loaded before extension)
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['content.js']
        });
        // Wait a bit for script to initialize
        await new Promise(resolve => setTimeout(resolve, 100));
      } catch (e) {
        // Content script might already be injected
      }

      // Request analysis from content script with timeout
      const response = await Promise.race([
        chrome.tabs.sendMessage(tab.id, { action: 'analyze' }),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Analysis timeout')), 30000)
        )
      ]);

      if (response.error) {
        throw new Error(response.error);
      }

      // Get network requests from background
      const networkData = await chrome.runtime.sendMessage({
        action: 'getNetworkRequests',
        tabId: tab.id
      });

      // Enhance results with network data
      if (networkData && networkData.requests) {
        enhanceWithNetworkData(response, networkData.requests);
      }

      // Cache results
      const cacheKey = `analysis_${tab.url}`;
      await chrome.storage.local.set({
        [cacheKey]: {
          results: response,
          timestamp: Date.now()
        }
      });

      // Display results
      displayResults(response);

      // Hide loading, show results
      loadingEl.classList.add('hidden');
      resultsEl.classList.remove('hidden');

      // Reset retry count on success
      retryCount = 0;

    } catch (error) {
      console.error('Analysis error:', error);
      
      // Retry logic with exponential backoff
      if (retryCount < MAX_RETRIES) {
        retryCount++;
        const delay = RETRY_DELAY * Math.pow(2, retryCount - 1);
        console.log(`Retrying in ${delay}ms... (Attempt ${retryCount}/${MAX_RETRIES})`);
        
        await new Promise(resolve => setTimeout(resolve, delay));
        return analyzeCurrentTab(skipCache);
      }
      
      // Show error after all retries exhausted
      loadingEl.classList.add('hidden');
      errorEl.classList.remove('hidden');
      
      // Update error message with retry info
      const errorMsg = errorEl.querySelector('p');
      if (errorMsg) {
        errorMsg.textContent = `Analysis failed after ${MAX_RETRIES} attempts. Please try again.`;
      }
    }
  }

  function enhanceWithNetworkData(results, requests) {
    // Check network requests for AI service calls
    const aiServicePatterns = [
      { pattern: /api\.openai\.com/i, name: 'OpenAI API network call detected' },
      { pattern: /api\.anthropic\.com/i, name: 'Anthropic API network call detected' },
      { pattern: /api\.cohere\.ai/i, name: 'Cohere API network call detected' },
      { pattern: /generativelanguage\.googleapis\.com/i, name: 'Google AI API network call detected' }
    ];

    for (const request of requests) {
      for (const service of aiServicePatterns) {
        if (service.pattern.test(request.url)) {
          if (!results.signals.includes(service.name)) {
            results.signals.push(service.name);
          }
        }
      }
    }

    // Recalculate score if new signals were added
    if (results.signals.length > 0) {
      results.aiScore = calculateAIScore(results.signals);
    }
  }

  function calculateAIScore(signals) {
    if (signals.length === 0) return 0;

    let score = 0;

    for (const signal of signals) {
      if (/API|SDK|network call/i.test(signal)) {
        score += 25;
      } else if (/Built with.*AI/i.test(signal)) {
        score += 30;
      } else if (/repetitive layout/i.test(signal)) {
        score += 15;
      } else if (/placeholder|writing pattern/i.test(signal)) {
        score += 10;
      } else if (/metadata/i.test(signal)) {
        score += 20;
      } else {
        score += 12;
      }
    }

    return Math.min(100, score);
  }

  function displayResults(data) {
    // Display AI Score
    displayAIScore(data.aiScore);

    // Display Signals
    displaySignals(data.signals);

    // Display Tech Stack
    displayTechStack(data.stack);

    // Display Shopify Info
    if (data.shopify && data.shopify.isShopify) {
      displayShopify(data.shopify);
    }

    // Display Metadata
    displayMetadata(data.metadata);

    // Display Analysis Time
    if (data.analysisTime) {
      document.getElementById('analysisTime').textContent = 
        `Analysis completed in ${data.analysisTime}ms`;
    }
  }

  function displayAIScore(score) {
    const scoreCircle = document.getElementById('scoreCircle');
    const scoreValue = document.getElementById('scoreValue');
    const scoreLabel = document.getElementById('scoreLabel');

    // Ensure score is a number and within bounds
    score = Math.max(0, Math.min(100, Number(score) || 0));

    // Determine color based on score
    let color, label;
    if (score === 0) {
      color = '#10b981';
      label = 'No AI Detected';
    } else if (score < 30) {
      color = '#3b82f6';
      label = 'Low AI Confidence';
    } else if (score < 60) {
      color = '#f59e0b';
      label = 'Moderate AI Confidence';
    } else if (score < 80) {
      color = '#ef4444';
      label = 'High AI Confidence';
    } else {
      color = '#dc2626';
      label = 'Very High AI Confidence';
    }

    // Set CSS variables for styling - use percentage for conic-gradient
    scoreCircle.style.setProperty('--score', score);
    scoreCircle.style.setProperty('--score-color', color);

    // Animate score
    animateScore(scoreValue, score);
    scoreLabel.textContent = label;
  }

  function animateScore(element, target) {
    let current = 0;
    const increment = target / 30;
    const timer = setInterval(() => {
      current += increment;
      if (current >= target) {
        current = target;
        clearInterval(timer);
      }
      element.textContent = Math.round(current);
    }, 20);
  }

  function displaySignals(signals) {
    const signalsList = document.getElementById('signalsList');
    const signalsSection = document.getElementById('signalsSection');

    if (!signals || signals.length === 0) {
      signalsList.innerHTML = '<div class="no-signals">No AI signals detected</div>';
      return;
    }

    signalsSection.classList.remove('hidden');
    signalsList.innerHTML = signals
      .map(signal => `<div class="signal-item">• ${escapeHtml(signal)}</div>`)
      .join('');
  }

  function displayTechStack(stack) {
    const stackList = document.getElementById('stackList');
    const stackSection = document.getElementById('stackSection');

    if (!stack || stack.length === 0) {
      stackList.innerHTML = '<div class="no-stack">No tech stack detected</div>';
      return;
    }

    stackSection.classList.remove('hidden');
    stackList.innerHTML = stack
      .map(tech => `<div class="stack-item">${escapeHtml(tech)}</div>`)
      .join('');
  }

  function displayShopify(shopify) {
    const shopifySection = document.getElementById('shopifySection');
    const shopifyDetails = document.getElementById('shopifyDetails');

    shopifySection.classList.remove('hidden');

    let html = '<div class="shopify-row"><span class="shopify-label">Platform</span><span class="shopify-value">Shopify</span></div>';

    if (shopify.theme) {
      html += `<div class="shopify-row"><span class="shopify-label">Theme</span><span class="shopify-value">${escapeHtml(shopify.theme)}</span></div>`;
    }

    if (shopify.apps && shopify.apps.length > 0) {
      html += '<div class="shopify-row"><span class="shopify-label">Apps</span><div class="shopify-apps">';
      html += shopify.apps.map(app => `<span class="app-badge">${escapeHtml(app)}</span>`).join('');
      html += '</div></div>';
    }

    shopifyDetails.innerHTML = html;
  }

  function displayMetadata(metadata) {
    const metadataList = document.getElementById('metadataList');
    const metadataSection = document.getElementById('metadataSection');

    if (!metadata || Object.keys(metadata).length === 0) {
      metadataSection.classList.add('hidden');
      return;
    }

    metadataSection.classList.remove('hidden');

    let html = '';
    
    if (metadata.title) {
      html += `<div class="metadata-row"><div class="metadata-label">Title</div><div class="metadata-value">${escapeHtml(metadata.title)}</div></div>`;
    }

    if (metadata.generator) {
      html += `<div class="metadata-row"><div class="metadata-label">Generator</div><div class="metadata-value">${escapeHtml(metadata.generator)}</div></div>`;
    }

    if (metadata.description) {
      const truncated = metadata.description.length > 150 
        ? metadata.description.substring(0, 150) + '...' 
        : metadata.description;
      html += `<div class="metadata-row"><div class="metadata-label">Description</div><div class="metadata-value">${escapeHtml(truncated)}</div></div>`;
    }

    metadataList.innerHTML = html;
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
});
