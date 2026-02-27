class PlatformParserFactory {
  static create(platform) {
    switch (platform) {
      case 'chatgpt':
        return new ChatGPTParser();
      case 'claude':
        return new ClaudeParser();
      case 'gemini':
        return new GeminiParser();
      default:
        return new BaseParser();
    }
  }

  static detectPlatform(url) {
    const hostname = new URL(url).hostname;
    
    if (hostname.includes('chat.openai.com')) {
      return 'chatgpt';
    } else if (hostname.includes('claude.ai')) {
      return 'claude';
    } else if (hostname.includes('gemini.google.com')) {
      return 'gemini';
    }
    
    return 'unknown';
  }
}

class BaseParser {
  constructor() {
    this.platform = 'unknown';
  }

  parse(node) {
    const message = {
      role: this.extractRole(node),
      content: this.extractContent(node),
      timestamp: this.extractTimestamp(node),
      platform: this.platform,
      metadata: this.extractMetadata(node)
    };

    if (!message.content || message.content.trim() === '') {
      return null;
    }

    return message;
  }

  extractRole(node) {
    return 'user';
  }

  extractContent(node) {
    return node.textContent || '';
  }

  extractTimestamp(node) {
    return Date.now();
  }

  extractMetadata(node) {
    return {};
  }

  isValidMessage(node) {
    return node && node.nodeType === Node.ELEMENT_NODE;
  }

  sanitizeContent(content) {
    return content
      .replace(/\s+/g, ' ')
      .trim();
  }
}

class ChatGPTParser extends BaseParser {
  constructor() {
    super();
    this.platform = 'chatgpt';
  }

  extractRole(node) {
    const roleSelectors = [
      '[data-testid="user-message"]',
      '[data-message-author-role="user"]',
      '.text-message.user'
    ];

    for (const selector of roleSelectors) {
      if (node.querySelector(selector) || node.matches(selector)) {
        return 'user';
      }
    }

    return 'assistant';
  }

  extractContent(node) {
    const contentSelectors = [
      '.markdown',
      '.prose',
      '[data-message-author-role] .markdown',
      '.whitespace-pre-wrap'
    ];

    for (const selector of contentSelectors) {
      const contentNode = node.querySelector(selector);
      if (contentNode) {
        return this.sanitizeContent(contentNode.textContent);
      }
    }

    return this.sanitizeContent(node.textContent);
  }

  extractTimestamp(node) {
    const timeSelectors = [
      'time',
      '.text-xs',
      '[data-testid="message-timestamp"]'
    ];

    for (const selector of timeSelectors) {
      const timeNode = node.querySelector(selector);
      if (timeNode) {
        const datetime = timeNode.getAttribute('datetime');
        if (datetime) {
          return new Date(datetime).getTime();
        }
      }
    }

    return Date.now();
  }

  extractMetadata(node) {
    const metadata = {};

    const modelNode = node.querySelector('[data-model-id]');
    if (modelNode) {
      metadata.model = modelNode.getAttribute('data-model-id');
    }

    return metadata;
  }
}

class ClaudeParser extends BaseParser {
  constructor() {
    super();
    this.platform = 'claude';
  }

  extractRole(node) {
    const roleSelectors = [
      '[data-testid="user-message"]',
      '.font-claude-message.user',
      '[data-is-streaming="false"]'
    ];

    for (const selector of roleSelectors) {
      if (node.querySelector(selector) || node.matches(selector)) {
        return 'user';
      }
    }

    return 'assistant';
  }

  extractContent(node) {
    const contentSelectors = [
      '.font-claude-message',
      '.prose',
      '.markdown',
      '.message-content'
    ];

    for (const selector of contentSelectors) {
      const contentNode = node.querySelector(selector);
      if (contentNode) {
        return this.sanitizeContent(contentNode.textContent);
      }
    }

    return this.sanitizeContent(node.textContent);
  }

  extractTimestamp(node) {
    const timeSelectors = [
      'time',
      '.text-xs',
      '.timestamp'
    ];

    for (const selector of timeSelectors) {
      const timeNode = node.querySelector(selector);
      if (timeNode) {
        const datetime = timeNode.getAttribute('datetime');
        if (datetime) {
          return new Date(datetime).getTime();
        }
      }
    }

    return Date.now();
  }

  extractMetadata(node) {
    const metadata = {};

    const modelNode = node.querySelector('[data-model]');
    if (modelNode) {
      metadata.model = modelNode.getAttribute('data-model');
    }

    return metadata;
  }
}

class GeminiParser extends BaseParser {
  constructor() {
    super();
    this.platform = 'gemini';
  }

  extractRole(node) {
    const roleSelectors = [
      '[data-test-id="user-turn"]',
      '[data-testid="chat-user-avatar"]',
      '[data-is-user="true"]',
      '.user-content',
      '[jsname="VlzIeb"]'  // Gemini特定的选择器
    ];

    for (const selector of roleSelectors) {
      if (node.querySelector(selector) || node.matches(selector)) {
        return 'user';
      }
    }

    // 检查是否是助手消息
    const assistantSelectors = [
      '[data-test-id="bot-turn"]',
      '[data-testid="chatbot-avatar"]',
      '.model-response',
      '.gemini-response',
      '[jsname="Hvn9pc"]'  // Gemini特定的选择器
    ];

    for (const selector of assistantSelectors) {
      if (node.querySelector(selector) || node.matches(selector)) {
        return 'assistant';
      }
    }

    return 'assistant'; // 默认为助手消息
  }

  extractContent(node) {
    const contentSelectors = [
      '[data-test-id="cursor"]', // 包含实际内容的元素
      '.model-response',
      '.response-container',
      '.markdown',
      '.message-content',
      '[jsname="Hvn9pc"]', // Gemini特定的选择器
      '.ql-editor', // Gemini特定的编辑器类
      '.gemini-content'
    ];

    for (const selector of contentSelectors) {
      const contentNode = node.querySelector(selector);
      if (contentNode) {
        // 如果是光标元素，获取其父级或兄弟元素的内容
        if (selector === '[data-test-id="cursor"]') {
          return this.sanitizeContent(contentNode.textContent);
        }
        return this.sanitizeContent(contentNode.textContent);
      }
    }

    // 特殊处理：如果节点包含多个子元素，组合它们的文本内容
    const allTextElements = node.querySelectorAll('div, p, span, li, pre, code');
    if (allTextElements.length > 0) {
      let combinedText = '';
      allTextElements.forEach(el => {
        combinedText += el.textContent + ' ';
      });
      if (combinedText.trim().length > 0) {
        return this.sanitizeContent(combinedText);
      }
    }

    return this.sanitizeContent(node.textContent);
  }

  extractTimestamp(node) {
    const timeSelectors = [
      'time',
      '.timestamp',
      '.time-display'
    ];

    for (const selector of timeSelectors) {
      const timeNode = node.querySelector(selector);
      if (timeNode) {
        const datetime = timeNode.getAttribute('datetime');
        if (datetime) {
          return new Date(datetime).getTime();
        }
      }
    }

    return Date.now();
  }

  extractMetadata(node) {
    const metadata = {};

    const modelNode = node.querySelector('[data-model]');
    if (modelNode) {
      metadata.model = modelNode.getAttribute('data-model');
    }

    return metadata;
  }
}

export { PlatformParserFactory, BaseParser, ChatGPTParser, ClaudeParser, GeminiParser };
