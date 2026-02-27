import { PlatformParserFactory } from '../lib/parser.js';
import { Utils } from '../lib/utils.js';

class ChatCapture {
  constructor() {
    this.observer = null;
    this.parser = null;
    this.platform = 'unknown';
    this.chatId = null;
    this.capturedMessages = new Set();
    this.isInitialized = false;
    this.debugMode = true;
    this.messageQueue = [];
    this.isProcessing = false;
    this.initialCaptureComplete = false;
  }

  async init() {
    if (this.isInitialized) {
      console.log('AI Chat Exporter: Already initialized');
      return;
    }

    this.platform = this.detectPlatform();
    
    if (this.platform === 'unknown') {
      console.log('AI Chat Exporter: Unsupported platform');
      return;
    }

    this.parser = PlatformParserFactory.create(this.platform);
    this.chatId = await this.generateChatId();
    
    this.initObserver();
    
    await this.captureExistingMessages();
    
    this.isInitialized = true;
    console.log(`AI Chat Exporter: Initialized for ${this.platform}`);
    console.log(`AI Chat Exporter: Chat ID: ${this.chatId}`);
  }

  detectPlatform() {
    const hostname = window.location.hostname;
    
    if (hostname.includes('chat.openai.com')) {
      return 'chatgpt';
    } else if (hostname.includes('claude.ai')) {
      return 'claude';
    } else if (hostname.includes('gemini.google.com')) {
      return 'gemini';
    }
    
    return 'unknown';
  }

  async generateChatId() {
    const url = window.location.href;
    const urlObj = new URL(url);
    const path = urlObj.pathname.replace(/\//g, '_');
    const tabId = await this.getTabId();
    return `${urlObj.hostname}_${path}_${tabId}`;
  }

  async getTabId() {
    try {
      // 检查扩展上下文是否有效
      if (!chrome.runtime || !chrome.runtime.sendMessage) {
        console.warn('AI Chat Exporter: Extension context invalid, cannot get tab ID');
        return 'unknown';
      }
      
      const response = await chrome.runtime.sendMessage({ type: 'GET_TAB_ID' });
      return response.tabId;
    } catch (error) {
      if (error.message.includes('Extension context invalidated')) {
        console.warn('AI Chat Exporter: Extension context invalidated, cannot get tab ID');
      } else {
        console.error('AI Chat Exporter: Error getting tab ID:', error);
      }
      return 'unknown';
    }
  }

  initObserver() {
    const targetNode = this.getChatContainer();
    
    if (!targetNode) {
      console.warn('AI Chat Exporter: Chat container not found');
      return;
    }

    const config = {
      childList: true,
      subtree: true,
      attributes: false,
      characterData: true,
      characterDataOldValue: false
    };

    this.observer = new MutationObserver((mutations) => {
      this.handleMutations(mutations);
    });

    this.observer.observe(targetNode, config);
    console.log('AI Chat Exporter: Observer initialized');
    console.log('AI Chat Exporter: Target node:', targetNode);
  }

  getChatContainer() {
    const selectors = {
      chatgpt: [
        '[data-testid="conversation-turn"]',
        '.text-base',
        '[data-message-author-role]'
      ],
      claude: [
        '.font-claude-message',
        '[data-testid="message"]',
        '[data-is-streaming]'
      ],
      gemini: [
        '[data-testid="chat-display"]',
        '[data-hibernate-state="awake"]',
        '.ecmWF',
        '.ifMHHZ',
        '.model-response',
        '[data-test-id="user-turn"]',
        '[data-test-id="bot-turn"]',
        '.chat-message',
        '.response-container',
        '.message-list'
      ]
    };

    const platformSelectors = selectors[this.platform] || [];
    
    for (const selector of platformSelectors) {
      const container = document.querySelector(selector);
      if (container) {
        const parent = container.parentElement;
        if (parent && parent !== document.body) {
          return parent;
        }
        return container;
      }
    }
    
    return null;
  }

  handleMutations(mutations) {
    if (this.debugMode) {
      console.log('AI Chat Exporter: Mutations detected:', mutations.length);
    }

    const debouncedHandler = Utils.debounce(() => {
      this.processMutations(mutations);
    }, 300);

    debouncedHandler();
  }

  processMutations(mutations) {
    const newNodes = [];

    mutations.forEach((mutation) => {
      if (mutation.type === 'childList') {
        mutation.addedNodes.forEach((node) => {
          if (this.isValidMessageNode(node)) {
            newNodes.push(node);
          }
        });
      } else if (mutation.type === 'characterData') {
        const target = mutation.target.parentElement;
        if (target && this.isValidMessageNode(target)) {
          newNodes.push(target);
        }
      }
    });

    if (newNodes.length > 0) {
      this.queueMessages(newNodes);
    }
  }

  isValidMessageNode(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) {
      return false;
    }

    if (node.classList && node.classList.contains('ai-chat-exporter-injected')) {
      return false;
    }

    // 特别针对Gemini平台的处理
    if (this.platform === 'gemini') {
      // 排除一些临时或动态元素
      const excludedSelectors = [
        '[data-test-id="cursor"]',  // 光标元素
        '.gemini-typing-indicator',  // 输入指示器
        '[jsname="yj0cOd"]'  // Gemini特定的临时元素
      ];
      
      for (const selector of excludedSelectors) {
        if (node.matches?.(selector) || node.querySelector?.(selector)) {
          return false;
        }
      }
    }

    const textContent = node.textContent || '';
    if (textContent.trim().length < 1) {
      return false;
    }

    // 额外检查：确保不是空的容器元素
    if (this.platform === 'gemini') {
      // 对于Gemini，检查是否包含有意义的消息内容
      const hasMessageContent = node.querySelector?.('.model-response') || 
                                node.querySelector?.('[data-test-id="user-turn"]') ||
                                node.querySelector?.('[data-test-id="bot-turn"]');
      if (!hasMessageContent) {
        // 检查是否是包含消息的父元素
        const childElements = Array.from(node.children || []);
        const hasValidChildren = childElements.some(child => 
          child.classList.contains('model-response') || 
          child.querySelector?.('[data-test-id="user-turn"]') ||
          child.querySelector?.('[data-test-id="bot-turn"]')
        );
        if (!hasValidChildren) {
          return false;
        }
      }
    }

    return true;
  }

  queueMessages(nodes) {
    nodes.forEach(node => {
      const message = this.extractMessage(node);
      if (message) {
        this.messageQueue.push(message);
      }
    });
    
    if (this.messageQueue.length > 0 && !this.isProcessing) {
      this.processQueue();
    }
  }

  async processQueue() {
    if (this.isProcessing || this.messageQueue.length === 0) {
      return;
    }

    this.isProcessing = true;

    try {
      while (this.messageQueue.length > 0) {
        const message = this.messageQueue.shift();
        await this.sendMessage(message);
      }
    } catch (error) {
      console.error('AI Chat Exporter: Error processing message queue:', error);
    } finally {
      this.isProcessing = false;
    }
  }

  async captureExistingMessages() {
    const container = this.getChatContainer();
    if (!container) {
      console.warn('AI Chat Exporter: Container not found for existing messages');
      return;
    }

    const messageSelectors = {
      chatgpt: [
        '[data-testid="conversation-turn"]',
        '[data-message-author-role]'
      ],
      claude: [
        '.font-claude-message',
        '[data-testid="message"]',
        '[data-is-streaming]'
      ],
      gemini: [
        '[data-testid="chat-display"]',
        '[data-hibernate-state="awake"]',
        '.ecmWF',
        '.ifMHHZ',
        '.model-response',
        '[data-test-id="user-turn"]',
        '[data-test-id="bot-turn"]'
      ]
    };

    const platformSelectors = messageSelectors[this.platform] || [];
    const messages = [];

    platformSelectors.forEach(selector => {
      const nodes = container.querySelectorAll(selector);
      if (this.debugMode) {
        console.log(`AI Chat Exporter: Found ${nodes.length} messages with selector: ${selector}`);
      }
      
      nodes.forEach(node => {
        const message = this.extractMessage(node);
        if (message) {
          messages.push(message);
        }
      });
    });

    if (messages.length > 0) {
      await this.sendMessages(messages);
      console.log(`AI Chat Exporter: Captured ${messages.length} existing messages`);
    } else {
      console.warn('AI Chat Exporter: No existing messages found');
    }
    
    this.initialCaptureComplete = true;
  }

  extractMessage(node) {
    if (!this.parser) {
      return null;
    }

    try {
      const message = this.parser.parse(node);
      
      if (message && message.content && message.content.trim().length > 0) {
        message.url = window.location.href;
        message.platform = this.platform;
        
        if (this.debugMode) {
          console.log('AI Chat Exporter: Extracted message:', {
            role: message.role,
            content: message.content.substring(0, 50) + '...',
            platform: message.platform
          });
        }
        
        return message;
      }
      
      return null;
    } catch (error) {
      console.error('AI Chat Exporter: Error extracting message:', error);
      return null;
    }
  }

  async sendMessage(message) {
    const messageId = this.generateMessageId(message);
    
    if (!messageId) {
      return;
    }

    if (this.capturedMessages.has(messageId)) {
      if (this.debugMode) {
        console.log('AI Chat Exporter: Message already captured, skipping');
      }
      return;
    }

    this.capturedMessages.add(messageId);

    try {
      // 检查扩展上下文是否有效
      if (!chrome.runtime || !chrome.runtime.sendMessage) {
        console.warn('AI Chat Exporter: Extension context invalid, cannot send message');
        return;
      }
      
      await chrome.runtime.sendMessage({
        type: 'NEW_MESSAGE',
        data: message,
        platform: this.platform,
        chatId: this.chatId
      });

      if (this.debugMode) {
        console.log('AI Chat Exporter: Message sent successfully');
      }
    } catch (error) {
      if (error.message.includes('Extension context invalidated')) {
        console.warn('AI Chat Exporter: Extension context invalidated, cannot send message');
      } else {
        console.error('AI Chat Exporter: Error sending message to background:', error);
      }
    }
  }

  async sendMessages(messages) {
    const filteredMessages = messages.filter(msg => {
      const messageId = this.generateMessageId(msg);
      return messageId && !this.capturedMessages.has(messageId);
    });

    if (filteredMessages.length === 0) {
      return;
    }

    filteredMessages.forEach(msg => {
      const messageId = this.generateMessageId(msg);
      this.capturedMessages.add(messageId);
    });

    try {
      // 检查扩展上下文是否有效
      if (!chrome.runtime || !chrome.runtime.sendMessage) {
        console.warn('AI Chat Exporter: Extension context invalid, cannot send messages');
        return;
      }
      
      await chrome.runtime.sendMessage({
        type: 'NEW_MESSAGES',
        data: filteredMessages,
        platform: this.platform,
        chatId: this.chatId
      });

      console.log(`AI Chat Exporter: Sent ${filteredMessages.length} messages to background`);
    } catch (error) {
      if (error.message.includes('Extension context invalidated')) {
        console.warn('AI Chat Exporter: Extension context invalidated, cannot send messages');
      } else {
        console.error('AI Chat Exporter: Error sending messages to background:', error);
      }
    }
  }

  generateMessageId(message) {
    if (!message) {
      return null;
    }

    const content = (message.content || '').trim();
    const timestamp = message.timestamp || Date.now();
    const role = message.role || 'unknown';
    const hash = this.simpleHash(content);
    
    return `${role}_${timestamp}_${hash}`;
  }

  simpleHash(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return hash.toString(36);
  }

  setDebugMode(enabled) {
    this.debugMode = enabled;
    console.log(`AI Chat Exporter: Debug mode ${enabled ? 'enabled' : 'disabled'}`);
  }

  getStats() {
    return {
      platform: this.platform,
      chatId: this.chatId,
      capturedCount: this.capturedMessages.size,
      isInitialized: this.isInitialized,
      queueSize: this.messageQueue.length,
      isProcessing: this.isProcessing,
      initialCaptureComplete: this.initialCaptureComplete,
      debugMode: this.debugMode,
      parserExists: !!this.parser,
      observerActive: !!this.observer
    };
  }

  destroy() {
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
    
    this.messageQueue = [];
    this.capturedMessages.clear();
    this.isInitialized = false;
    this.initialCaptureComplete = false;
    
    console.log('AI Chat Exporter: Destroyed');
  }
}

const chatCapture = new ChatCapture();

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', async () => {
    await chatCapture.init();
  });
} else {
  chatCapture.init();
}

window.addEventListener('beforeunload', () => {
  chatCapture.destroy();
});

window.addEventListener('load', () => {
  setTimeout(async () => {
    if (chatCapture.isInitialized) {
      console.log('AI Chat Exporter: Page fully loaded, stats:', chatCapture.getStats());
    }
  }, 3000);
});
