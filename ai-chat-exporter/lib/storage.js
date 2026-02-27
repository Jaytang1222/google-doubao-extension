class ChatStorage {
  constructor() {
    this.STORAGE_KEY = 'ai_chat_exporter_data';
    this.VERSION = '1.0.0';
    this.MAX_MESSAGES = 10000;
    this.MAX_STORAGE_SIZE = 5 * 1024 * 1024;
    this.CACHE_KEY = 'ai_chat_exporter_cache';
    this.BACKUP_KEY = 'ai_chat_exporter_backups';
  }

  async getAllData() {
    try {
      const result = await chrome.storage.local.get(this.STORAGE_KEY);
      const data = result[this.STORAGE_KEY];
      
      if (!data || !data.version) {
        return this.getEmptyData();
      }
      
      return data;
    } catch (error) {
      console.error('Error getting all data:', error);
      return this.getEmptyData();
    }
  }

  getEmptyData() {
    return {
      version: this.VERSION,
      chats: {},
      settings: {
        exportFormat: 'md',
        autoExport: false,
        maxMessages: 10000,
        autoCleanup: true,
        cleanupDays: 30
      },
      metadata: {
        lastBackup: null,
        lastCleanup: null
      }
    };
  }

  async saveData(data) {
    try {
      const dataSize = JSON.stringify(data).length;
      
      if (dataSize > this.MAX_STORAGE_SIZE) {
        console.warn('Data size exceeds limit, attempting compression');
        data = await this.compressData(data);
      }
      
      await chrome.storage.local.set({
        [this.STORAGE_KEY]: data
      });
      return true;
    } catch (error) {
      console.error('Error saving data:', error);
      return false;
    }
  }

  async addMessage(chatId, message) {
    try {
      const data = await this.getAllData();
      
      if (!data.chats[chatId]) {
        data.chats[chatId] = {
          id: chatId,
          platform: message.platform || 'unknown',
          url: message.url || '',
          title: message.title || 'Untitled Chat',
          createdAt: Date.now(),
          updatedAt: Date.now(),
          messages: []
        };
      }
      
      const chat = data.chats[chatId];
      const messageId = this.generateMessageId();
      
      const newMessage = {
        id: messageId,
        role: message.role || 'user',
        content: message.content || '',
        timestamp: message.timestamp || Date.now(),
        platform: message.platform || chat.platform,
        metadata: message.metadata || {}
      };
      
      chat.messages.push(newMessage);
      chat.updatedAt = Date.now();
      
      if (chat.messages.length > this.getMaxMessages(data)) {
        chat.messages = chat.messages.slice(-this.getMaxMessages(data));
      }
      
      await this.saveData(data);
      return { success: true, messageId };
    } catch (error) {
      console.error('Error adding message:', error);
      return { success: false, error: error.message };
    }
  }

  async addMessages(chatId, messages) {
    try {
      const data = await this.getAllData();
      
      if (!data.chats[chatId]) {
        return { success: false, error: 'Chat not found' };
      }
      
      const chat = data.chats[chatId];
      const maxMessages = this.getMaxMessages(data);
      const messagesToAdd = messages.slice(0, maxMessages - chat.messages.length);
      
      messagesToAdd.forEach(msg => {
        const messageId = this.generateMessageId();
        const newMessage = {
          id: messageId,
          role: msg.role || 'user',
          content: msg.content || '',
          timestamp: msg.timestamp || Date.now(),
          platform: msg.platform || chat.platform,
          metadata: msg.metadata || {}
        };
        chat.messages.push(newMessage);
      });
      
      chat.updatedAt = Date.now();
      
      if (chat.messages.length > maxMessages) {
        chat.messages = chat.messages.slice(-maxMessages);
      }
      
      await this.saveData(data);
      return { success: true, count: messagesToAdd.length };
    } catch (error) {
      console.error('Error adding messages:', error);
      return { success: false, error: error.message };
    }
  }

  async getChat(chatId) {
    try {
      const data = await this.getAllData();
      return data.chats[chatId] || null;
    } catch (error) {
      console.error('Error getting chat:', error);
      return null;
    }
  }

  async getChatList(options = {}) {
    try {
      const data = await this.getAllData();
      let chatList = Object.values(data.chats).map(chat => ({
        id: chat.id,
        platform: chat.platform,
        url: chat.url,
        title: chat.title,
        createdAt: chat.createdAt,
        updatedAt: chat.updatedAt,
        messageCount: chat.messages.length
      }));

      if (options.sortBy === 'createdAt') {
        chatList.sort((a, b) => b.createdAt - a.createdAt);
      } else {
        chatList.sort((a, b) => b.updatedAt - a.updatedAt);
      }

      if (options.limit && options.limit > 0) {
        chatList = chatList.slice(0, options.limit);
      }

      if (options.platform) {
        chatList = chatList.filter(chat => chat.platform === options.platform);
      }

      if (options.search) {
        const searchTerm = options.search.toLowerCase();
        chatList = chatList.filter(chat => 
          chat.title.toLowerCase().includes(searchTerm) ||
          chat.messages.some(msg => msg.content.toLowerCase().includes(searchTerm))
        );
      }

      return chatList;
    } catch (error) {
      console.error('Error getting chat list:', error);
      return [];
    }
  }

  async deleteChat(chatId) {
    try {
      const data = await this.getAllData();
      
      if (!data.chats[chatId]) {
        return { success: false, error: 'Chat not found' };
      }
      
      delete data.chats[chatId];
      await this.saveData(data);
      return { success: true };
    } catch (error) {
      console.error('Error deleting chat:', error);
      return { success: false, error: error.message };
    }
  }

  async deleteChats(chatIds) {
    try {
      const data = await this.getAllData();
      let deletedCount = 0;
      
      chatIds.forEach(chatId => {
        if (data.chats[chatId]) {
          delete data.chats[chatId];
          deletedCount++;
        }
      });
      
      await this.saveData(data);
      return { success: true, count: deletedCount };
    } catch (error) {
      console.error('Error deleting chats:', error);
      return { success: false, error: error.message };
    }
  }

  async searchMessages(keyword, options = {}) {
    try {
      const data = await this.getAllData();
      const results = [];
      const lowerKeyword = keyword.toLowerCase();
      
      Object.values(data.chats).forEach(chat => {
        chat.messages.forEach(message => {
          if (message.content.toLowerCase().includes(lowerKeyword)) {
            results.push({
              chatId: chat.id,
              chatTitle: chat.title,
              platform: chat.platform,
              message: message
            });
          }
        });
      });
      
      if (options.limit && options.limit > 0) {
        return results.slice(0, options.limit);
      }
      
      return results;
    } catch (error) {
      console.error('Error searching messages:', error);
      return [];
    }
  }

  async getMessagesByTimeRange(startTime, endTime) {
    try {
      const data = await this.getAllData();
      const results = [];
      
      Object.values(data.chats).forEach(chat => {
        chat.messages.forEach(message => {
          if (message.timestamp >= startTime && message.timestamp <= endTime) {
            results.push({
              chatId: chat.id,
              message: message
            });
          }
        });
      });
      
      return results.sort((a, b) => a.timestamp - b.timestamp);
    } catch (error) {
      console.error('Error getting messages by time range:', error);
      return [];
    }
  }

  async getPaginatedMessages(chatId, page = 1, pageSize = 50) {
    try {
      const chat = await this.getChat(chatId);
      if (!chat) {
        return { messages: [], total: 0, page, pageSize };
      }
      
      const startIndex = (page - 1) * pageSize;
      const endIndex = startIndex + pageSize;
      const messages = chat.messages.slice(startIndex, endIndex);
      
      return {
        messages: messages,
        total: chat.messages.length,
        page: page,
        pageSize: pageSize,
        totalPages: Math.ceil(chat.messages.length / pageSize)
      };
    } catch (error) {
      console.error('Error getting paginated messages:', error);
      return { messages: [], total: 0, page, pageSize, totalPages: 1 };
    }
  }

  async clearAll() {
    try {
      await chrome.storage.local.clear();
      return { success: true };
    } catch (error) {
      console.error('Error clearing all data:', error);
      return { success: false, error: error.message };
    }
  }

  async getSettings() {
    try {
      const data = await this.getAllData();
      return data.settings;
    } catch (error) {
      console.error('Error getting settings:', error);
      return this.getEmptyData().settings;
    }
  }

  async updateSettings(settings) {
    try {
      const data = await this.getAllData();
      data.settings = { ...data.settings, ...settings };
      await this.saveData(data);
      return { success: true };
    } catch (error) {
      console.error('Error updating settings:', error);
      return { success: false, error: error.message };
    }
  }

  async getMessageCount() {
    try {
      const data = await this.getAllData();
      return Object.values(data.chats)
        .reduce((sum, chat) => sum + chat.messages.length, 0);
    } catch (error) {
      console.error('Error getting message count:', error);
      return 0;
    }
  }

  async getChatMessageCount(chatId) {
    try {
      const chat = await this.getChat(chatId);
      return chat ? chat.messages.length : 0;
    } catch (error) {
      console.error('Error getting chat message count:', error);
      return 0;
    }
  }

  async getStorageStats() {
    try {
      const data = await this.getAllData();
      const chatCount = Object.keys(data.chats).length;
      const messageCount = Object.values(data.chats)
        .reduce((sum, chat) => sum + chat.messages.length, 0);
      const dataSize = JSON.stringify(data).length;
      
      return {
        chatCount,
        messageCount,
        dataSize,
        dataSizeFormatted: this.formatBytes(dataSize),
        maxMessages: this.getMaxMessages(data),
        version: data.version
      };
    } catch (error) {
      console.error('Error getting storage stats:', error);
      return {
        chatCount: 0,
        messageCount: 0,
        dataSize: 0,
        dataSizeFormatted: '0 Bytes',
        maxMessages: this.MAX_MESSAGES,
        version: this.VERSION
      };
    }
  }

  async cleanupOldData() {
    try {
      const data = await this.getAllData();
      const settings = data.settings;
      const cleanupDays = settings.cleanupDays || 30;
      const cutoffTime = Date.now() - (cleanupDays * 24 * 60 * 60 * 1000);
      let cleanedCount = 0;
      
      Object.keys(data.chats).forEach(chatId => {
        const chat = data.chats[chatId];
        if (chat.updatedAt < cutoffTime) {
          delete data.chats[chatId];
          cleanedCount++;
        }
      });
      
      if (cleanedCount > 0) {
        data.metadata.lastCleanup = Date.now();
        await this.saveData(data);
        console.log(`Cleaned up ${cleanedCount} old chats`);
      }
      
      return { success: true, cleanedCount };
    } catch (error) {
      console.error('Error cleaning up old data:', error);
      return { success: false, error: error.message };
    }
  }

  async backupData() {
    try {
      const data = await this.getAllData();
      const backup = {
        version: data.version,
        timestamp: Date.now(),
        data: data
      };
      
      const backupData = await this.getBackupData();
      backupData.push(backup);
      
      await chrome.storage.local.set({
        [this.BACKUP_KEY]: backupData
      });
      
      data.metadata.lastBackup = Date.now();
      await this.saveData(data);
      
      return { success: true, backupCount: backupData.length };
    } catch (error) {
      console.error('Error backing up data:', error);
      return { success: false, error: error.message };
    }
  }

  async getBackupData() {
    try {
      const result = await chrome.storage.local.get(this.BACKUP_KEY);
      return result[this.BACKUP_KEY] || [];
    } catch (error) {
      console.error('Error getting backup data:', error);
      return [];
    }
  }

  async restoreBackup(backupIndex) {
    try {
      const backupData = await this.getBackupData();
      
      if (backupIndex < 0 || backupIndex >= backupData.length) {
        return { success: false, error: 'Invalid backup index' };
      }
      
      const backup = backupData[backupIndex];
      await chrome.storage.local.set({
        [this.STORAGE_KEY]: backup.data
      });
      
      return { success: true, restoredAt: backup.timestamp };
    } catch (error) {
      console.error('Error restoring backup:', error);
      return { success: false, error: error.message };
    }
  }

  async clearBackups() {
    try {
      await chrome.storage.local.remove(this.BACKUP_KEY);
      return { success: true };
    } catch (error) {
      console.error('Error clearing backups:', error);
      return { success: false, error: error.message };
    }
  }

  async validateDataIntegrity() {
    try {
      const data = await this.getAllData();
      const issues = [];
      
      Object.values(data.chats).forEach(chat => {
        if (!chat.id || typeof chat.id !== 'string') {
          issues.push({ type: 'invalid_chat_id', chatId: chat.id, message: 'Chat ID is invalid' });
        }
        
        if (!Array.isArray(chat.messages)) {
          issues.push({ type: 'invalid_messages', chatId: chat.id, message: 'Messages is not an array' });
        }
        
        chat.messages.forEach((msg, index) => {
          if (!msg.id) {
            issues.push({ type: 'missing_message_id', chatId: chat.id, messageIndex: index, message: 'Message missing ID' });
          }
          
          if (!msg.role || !['user', 'assistant'].includes(msg.role)) {
            issues.push({ type: 'invalid_role', chatId: chat.id, messageId: msg.id, message: 'Invalid message role' });
          }
          
          if (!msg.content || typeof msg.content !== 'string') {
            issues.push({ type: 'invalid_content', chatId: chat.id, messageId: msg.id, message: 'Message content is invalid' });
          }
        });
      });
      
      return {
        isValid: issues.length === 0,
        issues,
        issueCount: issues.length
      };
    } catch (error) {
      console.error('Error validating data integrity:', error);
      return {
        isValid: false,
        issues: [],
        issueCount: 0
      };
    }
  }

  async compressData(data) {
    try {
      const dataStr = JSON.stringify(data);
      if (dataStr.length < 1000) {
        return data;
      }
      
      const compressed = {
        version: data.version,
        chats: {},
        settings: data.settings,
        metadata: data.metadata,
        _compressed: true
      };
      
      const chatIds = Object.keys(data.chats);
      for (let i = 0; i < chatIds.length; i++) {
        const chatId = chatIds[i];
        const chat = data.chats[chatId];
        compressed.chats[chatId] = {
          id: chat.id,
          platform: chat.platform,
          url: chat.url,
          title: chat.title,
          createdAt: chat.createdAt,
          updatedAt: chat.updatedAt,
          messages: chat.messages.map(msg => ({
            id: msg.id,
            role: msg.role,
            content: msg.content.substring(0, 100) + (msg.content.length > 100 ? '...' : ''),
            timestamp: msg.timestamp,
            platform: msg.platform,
            metadata: msg.metadata
          }))
        };
      }
      
      return compressed;
    } catch (error) {
      console.error('Error compressing data:', error);
      return data;
    }
  }

  getMaxMessages(data) {
    return data.settings.maxMessages || this.MAX_MESSAGES;
  }

  formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const m = k * 1024;
    const g = m * 1024;
    
    if (bytes < k) return bytes + ' Bytes';
    if (bytes < m) return (bytes / k).toFixed(2) + ' KB';
    if (bytes < g) return (bytes / m).toFixed(2) + ' MB';
    return (bytes / g).toFixed(2) + ' GB';
  }

  generateMessageId() {
    return `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  generateChatId(url, tabId) {
    try {
      const urlObj = new URL(url);
      const path = urlObj.pathname.replace(/\//g, '_');
      return `${urlObj.hostname}_${path}_${tabId}`;
    } catch (error) {
      return `unknown_${Date.now()}`;
    }
  }


}

export { ChatStorage };
