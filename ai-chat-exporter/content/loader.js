// 动态加载依赖并初始化内容脚本
async function initializeContentScript() {
  try {
    // 动态加载模块
    const [{ PlatformParserFactory }] = await Promise.all([
      import(chrome.runtime.getURL('lib/parser.js')),
      import(chrome.runtime.getURL('lib/utils.js'))
    ]);

    // 定义ChatCapture类（内联）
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
        
        // 确保DOM完全加载后再初始化观察器
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', () => {
            this.initObserver();
          });
        } else {
          // 如果DOM已经加载，稍等一段时间让页面内容渲染
          setTimeout(() => {
            this.initObserver();
          }, 2000);
        }
        
        // 捕获现有消息，但要多次尝试确保页面内容已加载
        setTimeout(async () => {
          await this.captureExistingMessages();
          if (!this.isInitialized) {
            // 如果仍未初始化，强制初始化一个基本的观察器
            if (!this.observer) {
              this.setupFallbackObserver();
            }
          }
        }, 1000);
        
        console.log(`AI Chat Exporter: Initialized for ${this.platform}`);
        console.log(`AI Chat Exporter: Chat ID: ${this.chatId}`);
        
        // 为Gemini平台添加额外的调试信息
        if (this.platform === 'gemini') {
          setTimeout(() => {
            this.debugGeminiStructure();
            console.log('AI Chat Exporter: Gemini structure debug completed');
          }, 3000);
        }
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

      async initObserver() {
        // 尝试立即获取容器
        let targetNode = this.getChatContainer();
        
        if (!targetNode) {
          console.warn('AI Chat Exporter: Chat container not found, starting mutation observer to wait for it...');
          
          // 创建一个特殊的观察器来等待聊天容器出现
          const containerObserver = new MutationObserver((mutations) => {
            const container = this.getChatContainer();
            if (container) {
              containerObserver.disconnect(); // 停止观察容器创建
              this.setupMainObserver(container); // 设置主观察器
            }
          });
          
          // 观察整个body的变化，寻找聊天容器
          containerObserver.observe(document.body, {
            childList: true,
            subtree: true
          });
          
          // 设置超时，防止无限等待
          setTimeout(() => {
            if (!this.observer) {
              containerObserver.disconnect();
              console.warn('AI Chat Exporter: Timeout waiting for chat container, using fallback strategy');
              this.setupFallbackObserver();
            }
          }, 10000); // 10秒超时
        } else {
          this.setupMainObserver(targetNode);
        }
      }
      
      setupMainObserver(targetNode) {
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
        this.isInitialized = true;
        console.log('AI Chat Exporter: Observer initialized');
        console.log('AI Chat Exporter: Target node:', targetNode);
      }
      
      setupFallbackObserver() {
        // 如果常规方法失败，使用更广泛的观察器
        const config = {
          childList: true,
          subtree: true,
          attributes: true, // 现在也观察属性变化
          attributeFilter: ['class', 'id', 'data-testid', 'data-test-id'],
          characterData: true,
          characterDataOldValue: false
        };

        this.observer = new MutationObserver((mutations) => {
          // 在每次变异时重新尝试查找容器
          const targetNode = this.getChatContainer();
          if (targetNode) {
            // 重新配置观察器以关注正确的节点
            this.observer.disconnect();
            this.setupMainObserver(targetNode);
          } else {
            // 如果还是找不到容器，至少尝试处理变异中的节点
            this.handleMutations(mutations);
          }
        });

        // 观察整个body
        this.observer.observe(document.body, config);
        console.log('AI Chat Exporter: Fallback observer initialized, watching entire document');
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
            // 稳定的特征点，不再依赖随机生成的类名
            '[data-testid="chat-display"]',
            '[data-hibernate-state="awake"]',
            // 新增：ID以model-response-message-content开头的元素（固定且具有语义）
            '[id^="model-response-message-content"]', // ID以model-response-message-content开头
            '[id*="model-response-message-content"]', // ID包含model-response-message-content
            // 新增：ID以user-query-content-开头的元素（用户问题容器）
            '[id^="user-query-content-"]', // ID以user-query-content-开头
            'div[id^="user-query-content-"]', // 明确指定div标签，ID以user-query-content-开头
            // 不依赖随机类名，而是使用更稳定的特征
            '[jsname][role]', // 具有jsname和role属性的元素
            '[jscontroller]', // 使用jscontroller的元素通常是重要组件
            '[data-testid*="turn"]', // 包含turn的数据测试ID
            '[data-test-id*="turn"]', // 包含turn的数据测试ID（另一种拼写）
            '[data-role="user"]', // 明确的角色标识
            '[data-role="model"]', // 明确的角色标识
            '[aria-label*="chat"]', // 包含chat的标签
            '[aria-label*="conversation"]', // 包含conversation的标签
            '[role="region"][aria-label]', // region角色带标签的元素
            // 基于结构特征的选择器
            'main > div > div', // 常见的聊天界面结构
            '[data-initial-height]', // Gemini特有的高度属性
            '[data-host]', // 稳定的host属性
            '[jsname="Hvn9pc"]', // 相对稳定的选择器
            '[jsname="WQbuad"]', // 相对稳定的选择器
            // 内容特征
            '.model-response', // 模型响应容器
            '[data-test-id="user-turn"]', // 用户回合
            '[data-test-id="bot-turn"]', // 机器人回合
            // 通用备选方案
            '.chat-container',
            '.chat-window',
            '.conversation-area',
            '.message-thread',
            '.messages-container'
          ]
        };

        const platformSelectors = selectors[this.platform] || [];
        
        for (const selector of platformSelectors) {
          try {
            const container = document.querySelector(selector);
            if (container) {
              // 验证容器是否真的是聊天容器
              if (this.isValidChatContainer(container)) {
                const parent = container.parentElement;
                if (parent && parent !== document.body) {
                  return parent;
                }
                return container;
              }
            }
          } catch (e) {
            // 忽略无效选择器的错误
            continue;
          }
        }
        
        // 如果没找到，尝试基于内容特征查找
        if (this.platform === 'gemini') {
          // 查找包含聊天相关文本的容器
          const contentBasedSelectors = [
            { selector: 'div', condition: el => el.textContent && 
              (el.textContent.toLowerCase().includes('gemini') || 
               el.textContent.toLowerCase().includes('model') || 
               el.textContent.toLowerCase().includes('response')) },
            { selector: 'article, section, main', condition: el => 
              el.querySelector('[jsname]') || 
              el.querySelector('[data-testid*="turn"]') }
          ];
          
          for (const { selector, condition } of contentBasedSelectors) {
            const elements = document.querySelectorAll(selector);
            for (const element of elements) {
              if (condition(element)) {
                return element;
              }
            }
          }
        }
        
        return null;
      }
      
      // 验证容器是否是有效的聊天容器
      isValidChatContainer(container) {
        if (!container || !container.querySelector) {
          return false;
        }
        
        // 检查容器是否包含典型的聊天元素
         const hasChatFeatures = container.querySelector('[data-testid*="turn"]') ||
                                container.querySelector('[data-test-id*="turn"]') ||
                                container.querySelector('[jsname]') ||
                                container.querySelector('.model-response') ||
                                container.querySelector('[id^="model-response-message-content"]') || // 新增：模型响应内容
                                container.querySelector('div[id^="user-query-content-"]') || // 新增：用户问题容器
                                container.querySelectorAll('[role]').length >= 2;
                               
        // 检查容器的大小是否合理（太小可能不是聊天容器）
        const rect = container.getBoundingClientRect();
        const hasReasonableSize = rect.width > 100 && rect.height > 100;
        
        // 检查容器的子元素数量（聊天容器通常有多个消息）
        const childCount = container.children ? container.children.length : 0;
        const hasMultipleChildren = childCount >= 1;
        
        return hasChatFeatures && hasReasonableSize && hasMultipleChildren;
      }

      async handleMutations(mutations) {
        if (this.debugMode) {
          console.log('AI Chat Exporter: Mutations detected:', mutations.length);
        }

        // 动态加载Utils模块
        const { Utils } = await import(chrome.runtime.getURL('lib/utils.js'));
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
          // 优先检查ID以model-response-message-content开头的元素（模型响应）
          if (node.id && node.id.startsWith('model-response-message-content')) {
            return true; // 立即确认这是有效消息节点
          }
          
          // 优先检查ID以user-query-content-开头的元素（用户问题）
          if (node.tagName === 'DIV' && node.id && node.id.startsWith('user-query-content-')) {
            return true; // 立即确认这是有效消息节点
          }
          
          // 排除一些临时或动态元素
          const excludedSelectors = [
            '[data-test-id="cursor"]',  // 光标元素
            '.gemini-typing-indicator',  // 输入指示器
            '[jsname="yj0cOd"]',  // Gemini特定的临时元素
            '[jsname="DuJUgd"]',  // Gemini打字动画
            '.ql-editor.ql-blank', // 空编辑器
            '[data-testid="spinner"]', // 加载动画
            '.fade-in-spinner' // 另一种加载动画
          ];
          
          for (const selector of excludedSelectors) {
            if (node.matches?.(selector) || node.querySelector?.(selector)) {
              return false;
            }
          }
          
          // 特别处理：检查是否是部分加载的元素
          if (node.textContent && node.textContent.trim().length < 2 && 
              !node.querySelector?.('.model-response') &&
              !node.querySelector?.('[data-test-id="user-turn"]') &&
              !node.querySelector?.('[data-test-id="bot-turn"]') &&
              !(node.id && node.id.startsWith('model-response-message-content'))) {
            return false;
          }
        }

        const textContent = node.textContent || '';
        if (textContent.trim().length < 1) {
          // 对于Gemini，即使文本内容为空，如果有特定的类或属性，也可能是一个消息节点
          if (this.platform === 'gemini') {
            // 检查是否有Gemini特定的消息标识符
            const hasGeminiMessageIndicators = node.classList.contains('model-response') ||
                                              node.hasAttribute('data-test-id') ||
                                              node.hasAttribute('jsname') ||
                                              node.id?.startsWith('model-response-message-content') || // 新增：检查ID
                                              node.querySelector?.('.model-response') ||
                                              node.querySelector?.('[data-test-id="user-turn"]') ||
                                              node.querySelector?.('[data-test-id="bot-turn"]');
            if (hasGeminiMessageIndicators) {
              return true;
            }
          }
          return false;
        }

        // 额外检查：确保不是空的容器元素
        if (this.platform === 'gemini') {
          // 对于Gemini，检查是否包含有意义的消息内容
          const hasMessageContent = node.querySelector?.('.model-response') || 
                                    node.querySelector?.('[data-test-id="user-turn"]') ||
                                    node.querySelector?.('[data-test-id="bot-turn"]') ||
                                    node.hasAttribute('jsname') ||
                                    (node.id && node.id.startsWith('model-response-message-content')); // 新增：检查ID
          if (!hasMessageContent) {
            // 检查是否是包含消息的父元素
            const childElements = Array.from(node.children || []);
            const hasValidChildren = childElements.some(child => 
              child.classList.contains('model-response') || 
              child.querySelector?.('[data-test-id="user-turn"]') ||
              child.querySelector?.('[data-test-id="bot-turn"]') ||
              child.hasAttribute('jsname') ||
              (child.id && child.id.startsWith('model-response-message-content')) // 新增：检查子元素ID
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

      // 调试函数，用于检查Gemini页面结构
      debugGeminiStructure() {
        if (this.platform !== 'gemini') {
          return;
        }
        
        console.log('=== Gemini Structure Debug ===');
        console.log('URL:', window.location.href);
        console.log('Available elements:');
        
        const selectorsToCheck = [
          '[data-testid="chat-display"]',
          '[data-hibernate-state="awake"]',
          '.ecmWF',
          '.ifMHHZ',
          '.model-response',
          '[data-test-id="user-turn"]',
          '[data-test-id="bot-turn"]',
          '[data-test-id="cursor"]',
          '[jsname="Hvn9pc"]',
          '[jsname="VlzIeb"]',
          '.ql-editor'
        ];
        
        selectorsToCheck.forEach(selector => {
          const elements = document.querySelectorAll(selector);
          console.log(`${selector}: ${elements.length} elements found`);
          if (elements.length > 0) {
            Array.from(elements).slice(0, 3).forEach((el, idx) => {
              console.log(`  [${idx}] Text: "${el.textContent.substring(0, 100)}..."`);
            });
          }
        });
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

    // 初始化并启动内容脚本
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
  } catch (error) {
    console.error('AI Chat Exporter: Error initializing content script:', error);
  }
}

// 启动内容脚本
initializeContentScript();