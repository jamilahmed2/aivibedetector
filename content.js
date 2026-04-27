// Content script - runs in page context to analyze DOM and gather signals

(function() {
  'use strict';

  // Listen for analysis requests from popup
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'analyze') {
      performAnalysis().then(results => {
        sendResponse(results);
      }).catch(error => {
        sendResponse({ error: error.message });
      });
      return true; // Keep channel open for async response
    }
  });

  async function performAnalysis() {
    const startTime = performance.now();
    
    const results = {
      aiScore: 0,
      signals: [],
      stack: [],
      shopify: {
        isShopify: false,
        theme: null,
        apps: []
      },
      metadata: {}
    };

    // Run all detections in parallel with deep analysis
    await Promise.all([
      detectAISignals(results),
      detectTechStack(results),
      detectShopify(results),
      detectMetadata(results),
      deepDOMAnalysis(results),
      analyzeScriptContent(results),
      analyzeStylePatterns(results)
    ]);

    // Calculate AI score based on detected signals
    results.aiScore = calculateAIScore(results.signals);

    const endTime = performance.now();
    results.analysisTime = Math.round(endTime - startTime);

    return results;
  }

  // Deep DOM Analysis - dig into structure
  async function deepDOMAnalysis(results) {
    const signals = [];

    // Analyze shadow DOM
    const shadowHosts = document.querySelectorAll('*');
    for (const host of shadowHosts) {
      if (host.shadowRoot) {
        const shadowContent = host.shadowRoot.innerHTML;
        if (/ai|gpt|claude|anthropic|openai/i.test(shadowContent)) {
          signals.push('AI references found in Shadow DOM');
          break;
        }
      }
    }

    // Check for data attributes with AI indicators
    const elementsWithData = document.querySelectorAll('[data-ai], [data-gpt], [data-generated], [data-model]');
    if (elementsWithData.length > 0) {
      signals.push(`AI-related data attributes found (${elementsWithData.length} elements)`);
    }

    // Analyze iframe content
    const iframes = document.querySelectorAll('iframe');
    for (const iframe of iframes) {
      try {
        const src = iframe.src || '';
        if (/ai|gpt|openai|anthropic|cohere|huggingface/i.test(src)) {
          signals.push('AI service iframe detected');
          break;
        }
      } catch (e) {
        // Cross-origin iframe, skip
      }
    }

    // Check for Web Workers (might be doing AI processing)
    if (window.Worker && document.querySelector('script[type="text/worker"]')) {
      signals.push('Web Worker detected (possible AI processing)');
    }

    // Check for WebAssembly (might be running AI models)
    if (window.WebAssembly) {
      const scripts = document.querySelectorAll('script');
      for (const script of scripts) {
        if (script.src && /\.wasm/i.test(script.src)) {
          signals.push('WebAssembly module detected (possible local AI model)');
          break;
        }
      }
    }

    // Analyze form patterns (AI chat interfaces)
    const forms = document.querySelectorAll('form');
    for (const form of forms) {
      const inputs = form.querySelectorAll('input, textarea');
      for (const input of inputs) {
        const placeholder = input.placeholder || '';
        const name = input.name || '';
        if (/ask.*ai|chat|prompt|message.*ai/i.test(placeholder + name)) {
          signals.push('AI chat interface detected');
          break;
        }
      }
    }

    if (signals.length > 0) {
      results.signals.push(...signals);
    }
  }

  // Analyze inline script content
  async function analyzeScriptContent(results) {
    const signals = [];
    const inlineScripts = document.querySelectorAll('script:not([src])');
    
    let scriptContent = '';
    for (const script of inlineScripts) {
      scriptContent += script.textContent + ' ';
    }

    // Check for AI-related function names and variables
    const aiPatterns = [
      /openai|anthropic|cohere|huggingface/i,
      /gpt-?[34]|claude|llama|mistral/i,
      /completion|embedding|chat.*model/i,
      /api.*key.*ai|ai.*api.*key/i,
      /generateText|generateImage|generateCode/i,
      /prompt.*engineering|system.*prompt/i
    ];

    for (const pattern of aiPatterns) {
      if (pattern.test(scriptContent)) {
        signals.push('AI-related code patterns found in scripts');
        break;
      }
    }

    // Check for ML/AI libraries
    const mlLibraries = [
      /tensorflow\.js|tfjs/i,
      /brain\.js/i,
      /ml5\.js/i,
      /onnx/i,
      /transformers\.js/i
    ];

    for (const lib of mlLibraries) {
      if (lib.test(scriptContent)) {
        signals.push('Machine Learning library detected in page');
        break;
      }
    }

    if (signals.length > 0) {
      results.signals.push(...signals);
    }
  }

  // Analyze CSS patterns
  async function analyzeStylePatterns(results) {
    const signals = [];
    
    // Check for AI-related CSS classes
    const allElements = document.querySelectorAll('*');
    const classNames = new Set();
    
    for (const el of allElements) {
      if (el.className && typeof el.className === 'string') {
        el.className.split(' ').forEach(cls => classNames.add(cls.toLowerCase()));
      }
    }

    const aiClassPatterns = [
      /ai-/i,
      /gpt-/i,
      /chat-?bot/i,
      /assistant/i,
      /generated/i
    ];

    for (const pattern of aiClassPatterns) {
      for (const className of classNames) {
        if (pattern.test(className)) {
          signals.push('AI-related CSS classes detected');
          break;
        }
      }
    }

    if (signals.length > 0) {
      results.signals.push(...signals);
    }
  }

  // AI Signal Detection
  async function detectAISignals(results) {
    const signals = [];

    // Check page title and description for AI keywords
    const title = document.title.toLowerCase();
    const metaDesc = document.querySelector('meta[name="description"]');
    const description = metaDesc ? metaDesc.getAttribute('content').toLowerCase() : '';
    const pageContent = document.body ? document.body.innerText.toLowerCase() : '';

    // Strong AI indicators in title/description
    if (/\b(ai website builder|ai.*builder|built.*with.*ai|ai.*design|ai.*generator)\b/i.test(title + ' ' + description)) {
      signals.push('AI website builder platform detected in metadata');
    }

    if (/\b(chatgpt|gpt-[34]|claude|anthropic|openai|ai.*powered|ai.*generated)\b/i.test(title + ' ' + description)) {
      signals.push('AI technology explicitly mentioned in page metadata');
    }

    // Check for AI service API calls in scripts
    const scripts = Array.from(document.querySelectorAll('script[src]'));
    const scriptSources = scripts.map(s => s.src).join(' ');
    
    // Known AI service domains
    const aiServices = [
      { pattern: /openai\.com|api\.openai\.com/i, name: 'OpenAI API' },
      { pattern: /anthropic\.com|api\.anthropic\.com/i, name: 'Anthropic API' },
      { pattern: /cohere\.ai|api\.cohere\.ai/i, name: 'Cohere API' },
      { pattern: /huggingface\.co/i, name: 'HuggingFace' },
      { pattern: /replicate\.com/i, name: 'Replicate API' },
      { pattern: /ai\.google\.dev|generativelanguage\.googleapis\.com/i, name: 'Google AI' }
    ];

    for (const service of aiServices) {
      if (service.pattern.test(scriptSources) || service.pattern.test(document.documentElement.innerHTML)) {
        signals.push(`${service.name} detected in page resources`);
      }
    }

    // Check for AI builder platforms
    const aiBuilders = [
      { pattern: /framer\.com|framerusercontent\.com/i, name: 'Framer (AI-assisted builder)' },
      { pattern: /webflow\.com|webflow\.io/i, name: 'Webflow' },
      { pattern: /wix\.com|wixstatic\.com/i, name: 'Wix (AI builder features)' },
      { pattern: /squarespace\.com/i, name: 'Squarespace' },
      { pattern: /durable\.co/i, name: 'Durable AI' },
      { pattern: /10web\.io/i, name: '10Web AI Builder' },
      { pattern: /mixo\.io/i, name: 'Mixo AI' }
    ];

    for (const builder of aiBuilders) {
      if (builder.pattern.test(scriptSources) || builder.pattern.test(document.documentElement.outerHTML)) {
        signals.push(`Built with ${builder.name}`);
      }
    }

    // Detect repetitive card/grid patterns (common in AI-generated layouts)
    const cardPatterns = detectRepetitiveLayouts();
    if (cardPatterns.score > 0) {
      signals.push(`Highly repetitive layout pattern detected (${cardPatterns.count} similar elements)`);
    }

    // Check for generic AI placeholder text patterns
    const placeholderPatterns = detectPlaceholderText();
    if (placeholderPatterns.length > 0) {
      signals.push(`Generic placeholder text detected: ${placeholderPatterns.join(', ')}`);
    }

    // Check for AI content generation metadata
    const metaTags = Array.from(document.querySelectorAll('meta'));
    for (const meta of metaTags) {
      const name = meta.getAttribute('name') || meta.getAttribute('property') || '';
      const content = meta.getAttribute('content') || '';
      
      if (/ai-generated|gpt|chatgpt|claude|generated-by-ai/i.test(name + content)) {
        signals.push(`AI generation metadata found: ${name}`);
      }
    }

    // Check for common AI writing patterns in headings
    const aiWritingPatterns = detectAIWritingPatterns();
    if (aiWritingPatterns.length > 0) {
      signals.push(`AI writing patterns detected in ${aiWritingPatterns.length} headings`);
    }

    // Check for Vercel AI SDK or similar
    if (window.ai || window.AI || document.querySelector('[data-ai]')) {
      signals.push('AI SDK integration detected in page');
    }

    // Check page content for AI-related terms (high concentration)
    const aiTermCount = (pageContent.match(/\b(ai|artificial intelligence|machine learning|neural network|gpt|chatbot|llm|large language model)\b/gi) || []).length;
    const wordCount = pageContent.split(/\s+/).length;
    
    if (wordCount > 100 && aiTermCount / wordCount > 0.02) { // More than 2% AI terms
      signals.push(`High concentration of AI-related terms (${aiTermCount} mentions)`);
    }

    results.signals = signals;
  }

  // Detect repetitive layout patterns
  function detectRepetitiveLayouts() {
    const elements = document.querySelectorAll('div, section, article');
    const layoutSignatures = new Map();
    
    for (const el of elements) {
      // Create a signature based on structure
      const signature = `${el.children.length}-${el.className}-${el.tagName}`;
      const count = layoutSignatures.get(signature) || 0;
      layoutSignatures.set(signature, count + 1);
    }

    let maxRepetition = 0;
    let repetitionCount = 0;
    
    for (const [sig, count] of layoutSignatures) {
      if (count > maxRepetition && count >= 6) { // At least 6 similar elements
        maxRepetition = count;
        repetitionCount = count;
      }
    }

    return {
      score: maxRepetition >= 6 ? 1 : 0,
      count: repetitionCount
    };
  }

  // Detect generic placeholder text
  function detectPlaceholderText() {
    const placeholders = [];
    const text = document.body.innerText.toLowerCase();
    
    const patterns = [
      { regex: /lorem ipsum/i, name: 'Lorem Ipsum' },
      { regex: /\[your (company|business|brand|name)\]/i, name: 'Template placeholders' },
      { regex: /click here to (edit|replace|customize)/i, name: 'Edit prompts' },
      { regex: /sample (text|content|heading)/i, name: 'Sample content markers' }
    ];

    for (const pattern of patterns) {
      if (pattern.regex.test(text)) {
        placeholders.push(pattern.name);
      }
    }

    return placeholders;
  }

  // Detect AI writing patterns
  function detectAIWritingPatterns() {
    const headings = Array.from(document.querySelectorAll('h1, h2, h3'));
    const aiPatterns = [];
    
    // Common AI-generated heading patterns
    const patterns = [
      /^(unlock|discover|transform|revolutionize|elevate|boost|maximize)/i,
      /^(the ultimate guide to|everything you need to know about)/i,
      /^(why|how|what) (you need|you should|every)/i,
      /(in \d{4}|this year)$/i,
      /^(\d+) (ways|tips|strategies|secrets|reasons)/i
    ];

    for (const heading of headings) {
      const text = heading.textContent.trim();
      for (const pattern of patterns) {
        if (pattern.test(text)) {
          aiPatterns.push(text);
          break;
        }
      }
    }

    return aiPatterns;
  }

  // Tech Stack Detection
  async function detectTechStack(results) {
    const stack = new Set();

    // Get all scripts and links
    const scripts = Array.from(document.querySelectorAll('script[src], link[href]'));
    const sources = scripts.map(s => s.src || s.href).join(' ').toLowerCase();
    
    // Get page HTML content
    const htmlContent = document.documentElement.outerHTML.toLowerCase();
    const pageText = document.body ? document.body.innerText.toLowerCase() : '';
    
    // Backend Framework Detection via cookies
    const cookies = document.cookie.toLowerCase();
    
    // Get current URL
    const currentUrl = window.location.href.toLowerCase();
    const currentHostname = window.location.hostname.toLowerCase();

    // Helper function to check if tech exists
    const checkTech = (patterns) => {
      for (const pattern of patterns) {
        if (typeof pattern === 'string') {
          if (sources.includes(pattern.toLowerCase()) || htmlContent.includes(pattern.toLowerCase())) {
            return true;
          }
        } else if (pattern instanceof RegExp) {
          if (pattern.test(sources) || pattern.test(htmlContent) || pattern.test(currentUrl)) {
            return true;
          }
        }
      }
      return false;
    };

    // JavaScript Frameworks
    if (window.React || document.querySelector('[data-reactroot], [data-reactid]') || checkTech([/react(-dom)?\..*\.js/i])) {
      stack.add('React');
    }
    
    if (window.__NEXT_DATA__ || document.getElementById('__next') || checkTech([/_next\/static/i])) {
      stack.add('Next.js');
    }
    
    if (window.__NUXT__ || document.getElementById('__nuxt') || checkTech([/_nuxt\//i])) {
      stack.add('Nuxt.js');
    }
    
    if (window.Vue || document.querySelector('[data-v-]') || checkTech([/vue\..*\.js/i])) {
      stack.add('Vue.js');
    }
    
    if (window.angular || document.querySelector('[ng-version]') || checkTech([/@angular/i])) {
      stack.add('Angular');
    }
    
    if (document.querySelector('[data-svelte]') || checkTech([/svelte/i])) {
      stack.add('Svelte');
    }

    if (window.Ember || document.querySelector('[data-ember-action]')) {
      stack.add('Ember.js');
    }

    if (document.querySelector('[x-data]') || checkTech([/alpine/i])) {
      stack.add('Alpine.js');
    }

    if (window.jQuery || (window.$ && window.$.fn && window.$.fn.jquery)) {
      stack.add('jQuery');
    }
    
    // PHP Detection
    if (currentUrl.includes('.php') || cookies.includes('phpsessid')) {
      stack.add('PHP');
    }

    // Laravel Detection
    if (cookies.includes('laravel_session') || cookies.includes('xsrf-token') || 
        document.querySelector('meta[name="csrf-token"]') || checkTech([/laravel/i])) {
      stack.add('Laravel');
    }

    // Django Detection
    if (cookies.includes('csrftoken') || cookies.includes('sessionid') || 
        document.querySelector('input[name="csrfmiddlewaretoken"]') || checkTech([/django/i])) {
      stack.add('Django');
    }

    // Flask Detection
    if (cookies.includes('session') && checkTech([/flask/i])) {
      stack.add('Flask');
    }

    // Ruby on Rails Detection
    if (cookies.includes('_session') || cookies.includes('_csrf_token') ||
        document.querySelector('meta[name="csrf-param"]') || checkTech([/rails/i])) {
      stack.add('Ruby on Rails');
    }

    // ASP.NET Detection
    if (cookies.includes('asp.net_sessionid') || document.getElementById('__VIEWSTATE') ||
        checkTech([/aspnet/i, /\.axd/i])) {
      stack.add('ASP.NET');
    }

    // Express.js Detection
    if (cookies.includes('connect.sid') || checkTech([/express/i])) {
      stack.add('Express.js');
    }

    // Spring Boot Detection
    if (cookies.includes('jsessionid') || checkTech([/spring/i])) {
      stack.add('Spring Boot');
    }

    // Symfony Detection
    if (cookies.includes('symfony') || cookies.includes('sf_redirect') || checkTech([/symfony/i])) {
      stack.add('Symfony');
    }

    // CodeIgniter Detection
    if (cookies.includes('ci_session') || checkTech([/codeigniter/i])) {
      stack.add('CodeIgniter');
    }

    // CakePHP Detection
    if (cookies.includes('cakephp') || checkTech([/cakephp/i])) {
      stack.add('CakePHP');
    }

    // Yii Detection - more specific
    if ((cookies.includes('yii') || cookies.includes('_csrf')) &&
        (checkTech([/yii/i]) || document.querySelector('meta[name="csrf-name"]'))) {
      stack.add('Yii');
    }

    // FastAPI Detection
    if (checkTech([/fastapi/i])) {
      stack.add('FastAPI');
    }

    // Hosting/CDN detection
    if (checkTech([/vercel/i, /_next\/static/i]) || currentHostname.includes('vercel.app')) {
      stack.add('Vercel');
    }
    
    if (checkTech([/netlify/i]) || currentHostname.includes('netlify.app')) {
      stack.add('Netlify');
    }
    
    if (checkTech([/cloudflare/i, /cf-assets/i, /cdnjs\.cloudflare/i])) {
      stack.add('Cloudflare');
    }
    
    if (checkTech([/amazonaws\.com/i, /cloudfront\.net/i])) {
      stack.add('AWS');
    }

    if (checkTech([/azurewebsites\.net/i, /azure\.com/i])) {
      stack.add('Azure');
    }

    if (checkTech([/heroku/i]) || currentHostname.includes('herokuapp.com')) {
      stack.add('Heroku');
    }

    if (checkTech([/digitalocean/i])) {
      stack.add('DigitalOcean');
    }

    if (currentHostname.includes('github.io')) {
      stack.add('GitHub Pages');
    }

    // Analytics detection
    if (window.gtag || window.ga || checkTech([/google-analytics/i, /googletagmanager/i, /gtag\/js/i])) {
      stack.add('Google Analytics');
    }

    if (window.google_tag_manager || window.dataLayer || checkTech([/googletagmanager\.com/i])) {
      stack.add('Google Tag Manager');
    }
    
    if (window.plausible || checkTech([/plausible\.io/i])) {
      stack.add('Plausible');
    }
    
    if (window.mixpanel || checkTech([/mixpanel\.com/i])) {
      stack.add('Mixpanel');
    }

    if (window._paq || checkTech([/matomo/i, /piwik/i])) {
      stack.add('Matomo');
    }

    if (window.hj || checkTech([/hotjar\.com/i])) {
      stack.add('Hotjar');
    }

    if (checkTech([/segment\.com/i, /segment\.io/i])) {
      stack.add('Segment');
    }

    // UI Libraries - More strict detection to avoid false positives
    const allClasses = document.documentElement.className.toLowerCase() + ' ' + htmlContent;
    const classCount = (allClasses.match(/class=/gi) || []).length;
    
    // Tailwind CSS - check for multiple utility classes
    const tailwindClasses = (allClasses.match(/\b(flex|grid|hidden|block|text-|bg-|border-|rounded-|shadow-|p-\d|m-\d|w-\d|h-\d)/g) || []).length;
    if (tailwindClasses > 20 || checkTech([/tailwindcss/i, /tailwind\.css/i])) {
      stack.add('Tailwind CSS');
    }
    
    // Bootstrap - check for specific Bootstrap classes
    const bootstrapClasses = (allClasses.match(/\b(container|row|col-\d|col-sm|col-md|col-lg|btn-primary|btn-secondary|navbar|modal|alert)/g) || []).length;
    if (window.bootstrap || bootstrapClasses > 5 || checkTech([/bootstrap\.min\.js/i, /bootstrap\.min\.css/i])) {
      stack.add('Bootstrap');
    }

    // Material-UI / MUI - check for Mui prefix
    if (/\bMui[A-Z]/i.test(allClasses) || checkTech([/material-ui/i, /@mui/i])) {
      stack.add('Material-UI');
    }

    // Ant Design
    if (/\bant-btn|ant-card|ant-table/i.test(allClasses) || checkTech([/antd\.min/i, /ant-design/i])) {
      stack.add('Ant Design');
    }

    // Chakra UI
    if (/\bchakra-/i.test(allClasses) || checkTech([/chakra-ui/i])) {
      stack.add('Chakra UI');
    }

    // Vuetify
    if (/\bv-application|v-btn|v-card/i.test(allClasses) || checkTech([/vuetify\.min/i])) {
      stack.add('Vuetify');
    }

    // Element UI
    if (/\bel-button|el-card|el-table/i.test(allClasses) || checkTech([/element-ui/i])) {
      stack.add('Element UI');
    }

    // Semantic UI
    if (/\bui\s+(button|card|menu|segment)/i.test(allClasses) || checkTech([/semantic\.min\.js/i])) {
      stack.add('Semantic UI');
    }

    // Bulma - check for specific Bulma classes
    const bulmaClasses = (allClasses.match(/\b(column|columns|button|box|card|panel|navbar|hero|section)/g) || []).length;
    if (bulmaClasses > 10 && /bulma/i.test(htmlContent)) {
      stack.add('Bulma');
    }

    // Foundation - check for specific Foundation classes
    const foundationClasses = (allClasses.match(/\b(grid-container|grid-x|cell|callout|orbit|reveal)/g) || []).length;
    if (foundationClasses > 5 || checkTech([/foundation\.min\.js/i])) {
      stack.add('Foundation');
    }

    // CMS Detection
    if (window.wp || checkTech([/wp-content/i, /wp-includes/i]) ||
        document.querySelector('meta[name="generator"][content*="WordPress"]')) {
      stack.add('WordPress');
    }

    if (window.Drupal || checkTech([/drupal/i]) ||
        document.querySelector('meta[name="Generator"][content*="Drupal"]')) {
      stack.add('Drupal');
    }

    if (checkTech([/joomla/i]) ||
        document.querySelector('meta[name="generator"][content*="Joomla"]')) {
      stack.add('Joomla');
    }

    if (checkTech([/contentful/i])) {
      stack.add('Contentful');
    }

    if (checkTech([/strapi/i])) {
      stack.add('Strapi');
    }

    if (document.querySelector('meta[name="generator"][content*="Ghost"]')) {
      stack.add('Ghost');
    }

    if (checkTech([/webflow/i]) || document.querySelector('[data-wf-page]')) {
      stack.add('Webflow');
    }

    if (checkTech([/wix\.com/i, /wixstatic\.com/i]) || document.querySelector('[data-wix-]')) {
      stack.add('Wix');
    }

    if (checkTech([/squarespace/i])) {
      stack.add('Squarespace');
    }

    // E-commerce Platforms
    if (window.Shopify || window.ShopifyAnalytics || checkTech([/cdn\.shopify\.com/i, /shopifycdn\.com/i])) {
      stack.add('Shopify');
    }

    if (window.wc_add_to_cart_params || checkTech([/woocommerce/i])) {
      stack.add('WooCommerce');
    }

    if (window.Mage || cookies.includes('mage-cache-storage') || checkTech([/magento/i])) {
      stack.add('Magento');
    }

    if (cookies.includes('prestashop') || 
        document.querySelector('meta[name="generator"][content*="PrestaShop"]')) {
      stack.add('PrestaShop');
    }

    if (checkTech([/bigcommerce/i])) {
      stack.add('BigCommerce');
    }

    // Build Tools
    if (window.webpackJsonp || window.__webpack_require__ || checkTech([/webpack/i])) {
      stack.add('Webpack');
    }

    if (window.__vite__ || checkTech([/@vite/i, /vite/i])) {
      stack.add('Vite');
    }

    if (checkTech([/parcel/i])) {
      stack.add('Parcel');
    }

    if (checkTech([/rollup/i])) {
      stack.add('Rollup');
    }

    // Database hints
    if (checkTech([/mongodb/i])) {
      stack.add('MongoDB');
    }

    if (window.firebase || checkTech([/firebase/i])) {
      stack.add('Firebase');
    }

    if (checkTech([/supabase/i])) {
      stack.add('Supabase');
    }

    if (checkTech([/prisma/i])) {
      stack.add('Prisma');
    }

    // Fonts
    if (checkTech([/fonts\.googleapis\.com/i, /fonts\.gstatic\.com/i])) {
      stack.add('Google Fonts');
    }

    if (/\bfa-/i.test(htmlContent) || checkTech([/fontawesome/i, /font-awesome/i])) {
      stack.add('Font Awesome');
    }

    if (checkTech([/typekit\.net/i, /use\.typekit\.net/i])) {
      stack.add('Adobe Fonts');
    }

    // Payment
    if (window.Stripe || checkTech([/stripe\.com/i])) {
      stack.add('Stripe');
    }

    if (window.paypal || checkTech([/paypal\.com/i])) {
      stack.add('PayPal');
    }

    if (checkTech([/squareup\.com/i])) {
      stack.add('Square');
    }

    // CDN
    if (checkTech([/cdn\.jsdelivr\.net/i])) {
      stack.add('jsDelivr');
    }

    if (checkTech([/unpkg\.com/i])) {
      stack.add('unpkg');
    }

    // SEO
    if (document.querySelector('meta[property="og:title"]')) {
      stack.add('Open Graph');
    }

    if (document.querySelector('meta[name="twitter:card"]')) {
      stack.add('Twitter Cards');
    }

    if (document.querySelector('[itemtype*="schema.org"]') || 
        document.querySelector('script[type="application/ld+json"]')) {
      stack.add('Schema.org');
    }

    results.stack = Array.from(stack).sort();
  }

  // Shopify Detection
  async function detectShopify(results) {
    const shopify = {
      isShopify: false,
      theme: null,
      apps: []
    };

    // Primary Shopify detection
    if (window.Shopify || window.ShopifyAnalytics) {
      shopify.isShopify = true;
    }

    // Check for Shopify CDN
    const scripts = Array.from(document.querySelectorAll('script[src], link[href]'));
    const sources = scripts.map(s => s.src || s.href);
    
    for (const src of sources) {
      if (/cdn\.shopify\.com|shopifycdn\.com/i.test(src)) {
        shopify.isShopify = true;
        break;
      }
    }

    // Check meta tags
    const metaTags = Array.from(document.querySelectorAll('meta'));
    for (const meta of metaTags) {
      const content = meta.getAttribute('content') || '';
      if (/shopify/i.test(content)) {
        shopify.isShopify = true;
      }
    }

    if (!shopify.isShopify) {
      results.shopify = shopify;
      return;
    }

    // Detect theme
    if (window.Shopify && window.Shopify.theme) {
      shopify.theme = window.Shopify.theme.name || window.Shopify.theme.theme_store_id;
    }

    // Try to detect theme from meta tags or comments
    const htmlContent = document.documentElement.outerHTML;
    const themePatterns = [
      /theme[_-]name["']?\s*[:=]\s*["']([^"']+)/i,
      /<!--.*theme:\s*([^-]+)-->/i,
      /"theme":\s*"([^"]+)"/i
    ];

    for (const pattern of themePatterns) {
      const match = htmlContent.match(pattern);
      if (match && match[1]) {
        shopify.theme = match[1].trim();
        break;
      }
    }

    // Detect common Shopify themes by class patterns
    if (!shopify.theme) {
      if (document.querySelector('[class*="dawn"]')) shopify.theme = 'Dawn';
      else if (document.querySelector('[class*="debut"]')) shopify.theme = 'Debut';
      else if (document.querySelector('[class*="brooklyn"]')) shopify.theme = 'Brooklyn';
      else if (document.querySelector('[class*="narrative"]')) shopify.theme = 'Narrative';
    }

    // Detect installed apps
    const appDetectors = [
      { pattern: /klaviyo\.com/i, name: 'Klaviyo' },
      { pattern: /judge\.me/i, name: 'Judge.me' },
      { pattern: /yotpo\.com/i, name: 'Yotpo' },
      { pattern: /privy\.com/i, name: 'Privy' },
      { pattern: /smile\.io/i, name: 'Smile.io' },
      { pattern: /gorgias\.com/i, name: 'Gorgias' },
      { pattern: /loox\.io/i, name: 'Loox' },
      { pattern: /stamped\.io/i, name: 'Stamped.io' },
      { pattern: /recharge\.com|rechargepayments/i, name: 'ReCharge' },
      { pattern: /bold\.com|boldcommerce/i, name: 'Bold Commerce' },
      { pattern: /afterpay|afterpay\.com/i, name: 'Afterpay' },
      { pattern: /klarna\.com/i, name: 'Klarna' },
      { pattern: /tidio\.com/i, name: 'Tidio' },
      { pattern: /zendesk\.com/i, name: 'Zendesk' },
      { pattern: /omnisend\.com/i, name: 'Omnisend' }
    ];

    const detectedApps = new Set();
    const allSources = sources.join(' ') + htmlContent;

    for (const detector of appDetectors) {
      if (detector.pattern.test(allSources)) {
        detectedApps.add(detector.name);
      }
    }

    // Check for app-specific global variables
    if (window._klav) detectedApps.add('Klaviyo');
    if (window.jdgm) detectedApps.add('Judge.me');
    if (window.yotpo) detectedApps.add('Yotpo');
    if (window.Privy) detectedApps.add('Privy');

    shopify.apps = Array.from(detectedApps);
    results.shopify = shopify;
  }

  // Detect metadata
  async function detectMetadata(results) {
    const metadata = {};

    // Generator meta tag
    const generator = document.querySelector('meta[name="generator"]');
    if (generator) {
      metadata.generator = generator.getAttribute('content');
    }

    // Page title
    metadata.title = document.title;

    // Description
    const description = document.querySelector('meta[name="description"]');
    if (description) {
      metadata.description = description.getAttribute('content');
    }

    results.metadata = metadata;
  }

  // Calculate AI confidence score
  function calculateAIScore(signals) {
    if (signals.length === 0) return 0;

    let score = 0;

    for (const signal of signals) {
      // Weight different signals
      if (/AI website builder|AI technology explicitly mentioned/i.test(signal)) {
        score += 40; // Very strong signal - site is about AI
      } else if (/High concentration of AI-related terms/i.test(signal)) {
        score += 30; // Strong signal - lots of AI content
      } else if (/API|SDK/i.test(signal)) {
        score += 25; // Direct AI API usage is strong signal
      } else if (/Built with.*AI/i.test(signal)) {
        score += 30; // AI builder platform is very strong signal
      } else if (/repetitive layout/i.test(signal)) {
        score += 15; // Layout patterns are moderate signal
      } else if (/placeholder|writing pattern/i.test(signal)) {
        score += 10; // Content patterns are weaker signal
      } else if (/metadata/i.test(signal)) {
        score += 20; // Metadata is strong signal
      } else {
        score += 12; // Default weight
      }
    }

    // Cap at 100
    return Math.min(100, score);
  }

})();
