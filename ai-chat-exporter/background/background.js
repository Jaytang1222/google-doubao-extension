import { ChatStorage } from '../lib/storage.js';
import { ChatExporter } from '../lib/exporter.js';
import { PlatformParserFactory } from '../lib/parser.js';
import { Utils } from '../lib/utils.js';

class BackgroundService {
  constructor() {
    this.storage = new ChatStorage();
    this.exporter = new ChatExporter();
    this.init();
  }

  init() {
    this.initMessageListener();
    this.initBadge();
    console.log('AI Chat Exporter: Background service initialized');
  }

initMessageListener() {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    // 强制将异步处理逻辑包装在一个立即执行函数中
    // 这样可以确保 handleMessageAsync 内部的 await 不会干扰 addListener 的同步返回
    this.handleMessageAsync(message, sender, sendResponse)
      .catch(error => {
        console.error('Async message error:', error);
        // 兜底响应，防止 Content Script 永远在等待
        try {
          sendResponse({ success: false, error: error.message });
        } catch (e) {
          // 防止通道已关闭时的报错
        }
      });
    
    // 必须同步返回 true，告知 Chrome 这是一个异步操作
    return true; 
  });
}

  // 分离异步处理逻辑
  async handleMessageAsync(message, sender, sendResponse) {
    try {
      let response;

      switch (message.type) {
        case 'GET_TAB_ID':
          response = { tabId: sender.tab ? sender.tab.id : null };
          break;
        case 'NEW_MESSAGE':
          response = await this.handleNewMessage(message, sender);
          break;
        case 'NEW_MESSAGES':
          response = await this.handleNewMessages(message, sender);
          break;
        case 'EXPORT_CHAT':
          response = await this.handleExport(message);
          break;
        case 'GET_CHAT_DATA':
          response = await this.handleGetChatData(message);
          break;
        case 'GET_CHAT_LIST':
          response = await this.handleGetChatList(message);
          break;
        case 'DELETE_CHAT':
          response = await this.handleDeleteChat(message);
          break;
        case 'DELETE_CHATS':
          response = await this.handleDeleteChats(message);
          break;
        case 'SEARCH_MESSAGES':
          response = await this.handleSearchMessages(message);
          break;
        case 'CLEAR_ALL':
          response = await this.handleClearAll();
          break;
        case 'GET_SETTINGS':
          response = await this.handleGetSettings();
          break;
        case 'UPDATE_SETTINGS':
          response = await this.handleUpdateSettings(message);
          break;
        case 'GET_STORAGE_STATS':
          response = await this.handleGetStorageStats();
          break;
        case 'CLEANUP_OLD_DATA':
          response = await this.handleCleanupOldData();
          break;
        case 'BACKUP_DATA':
          response = await this.handleBackupData();
          break;
        case 'RESTORE_BACKUP':
          response = await this.handleRestoreBackup(message);
          break;
        case 'CLEAR_BACKUPS':
          response = await this.handleClearBackups();
          break;
        case 'VALIDATE_DATA':
          response = await this.handleValidateData();
          break;
        default:
          response = { success: false, error: 'Unknown message type' };
      }

      sendResponse(response);
      await this.updateBadge();
    } catch (error) {
      console.error('Error handling message:', error);
      sendResponse({ success: false, error: error.message });
    }
  }



  async handleNewMessage(message, sender) {
    if (!sender.tab || !sender.tab.id) {
      return { success: false, error: 'Invalid tab' };
    }

    const chatId = this.storage.generateChatId(sender.tab.url, sender.tab.id);
    const messageData = {
      ...message.data,
      url: sender.tab.url,
      platform: message.platform
    };

    const result = await this.storage.addMessage(chatId, messageData);
    return result;
  }

  async handleNewMessages(message, sender) {
    if (!sender.tab || !sender.tab.id) {
      return { success: false, error: 'Invalid tab' };
    }

    const chatId = this.storage.generateChatId(sender.tab.url, sender.tab.id);
    const messages = message.data.map(msg => ({
      ...msg,
      url: sender.tab.url,
      platform: message.platform
    }));

    const result = await this.storage.addMessages(chatId, messages);
    return result;
  }

  async handleExport(message) {
    try {
      const { tabId, format } = message;
      const chatId = await this.getChatIdFromTabId(tabId);

      if (!chatId) {
        return { success: false, error: 'Chat not found' };
      }

      const chatData = await this.storage.getChat(chatId);
      if (!chatData) {
        return { success: false, error: 'Chat data not found' };
      }

      const exportedContent = this.exporter.export(chatData, format);
      const filename = this.exporter.generateFilename(chatData, format);
      
      const downloadResult = await this.exporter.downloadFile(exportedContent, filename, format);
      
      return downloadResult;
    } catch (error) {
      console.error('Error exporting chat:', error);
      return { success: false, error: error.message };
    }
  }

  async handleGetChatData(message) {
    try {
      const { tabId } = message;
      const chatId = await this.getChatIdFromTabId(tabId);

      if (!chatId) {
        return { success: false, error: 'Chat not found' };
      }

      const chatData = await this.storage.getChat(chatId);
      return { success: true, data: chatData };
    } catch (error) {
      console.error('Error getting chat data:', error);
      return { success: false, error: error.message };
    }
  }

  async handleGetChatList() {
    try {
      const chatList = await this.storage.getChatList();
      return { success: true, data: chatList };
    } catch (error) {
      console.error('Error getting chat list:', error);
      return { success: false, error: error.message };
    }
  }

  async handleDeleteChat(message) {
    try {
      const { chatId } = message;
      const result = await this.storage.deleteChat(chatId);
      return result;
    } catch (error) {
      console.error('Error deleting chat:', error);
      return { success: false, error: error.message };
    }
  }

  async handleSearchMessages(message) {
    try {
      const { keyword } = message;
      const results = await this.storage.searchMessages(keyword);
      return { success: true, data: results };
    } catch (error) {
      console.error('Error searching messages:', error);
      return { success: false, error: error.message };
    }
  }

  async handleClearAll() {
    try {
      const result = await this.storage.clearAll();
      return result;
    } catch (error) {
      console.error('Error clearing all data:', error);
      return { success: false, error: error.message };
    }
  }

  async handleGetSettings() {
    try {
      const settings = await this.storage.getSettings();
      return { success: true, data: settings };
    } catch (error) {
      console.error('Error getting settings:', error);
      return { success: false, error: error.message };
    }
  }

  async handleUpdateSettings(message) {
    try {
      const { settings } = message;
      const result = await this.storage.updateSettings(settings);
      return result;
    } catch (error) {
      console.error('Error updating settings:', error);
      return { success: false, error: error.message };
    }
  }

  async handleDeleteChats(message) {
    try {
      const { chatIds } = message;
      const result = await this.storage.deleteChats(chatIds);
      return result;
    } catch (error) {
      console.error('Error deleting chats:', error);
      return { success: false, error: error.message };
    }
  }

  async handleGetStorageStats() {
    try {
      const stats = await this.storage.getStorageStats();
      return { success: true, data: stats };
    } catch (error) {
      console.error('Error getting storage stats:', error);
      return { success: false, error: error.message };
    }
  }

  async handleCleanupOldData() {
    try {
      const result = await this.storage.cleanupOldData();
      return result;
    } catch (error) {
      console.error('Error cleaning up old data:', error);
      return { success: false, error: error.message };
    }
  }

  async handleBackupData() {
    try {
      const result = await this.storage.backupData();
      return result;
    } catch (error) {
      console.error('Error backing up data:', error);
      return { success: false, error: error.message };
    }
  }

  async handleRestoreBackup(message) {
    try {
      const { backupIndex } = message;
      const result = await this.storage.restoreBackup(backupIndex);
      return result;
    } catch (error) {
      console.error('Error restoring backup:', error);
      return { success: false, error: error.message };
    }
  }

  async handleClearBackups() {
    try {
      const result = await this.storage.clearBackups();
      return result;
    } catch (error) {
      console.error('Error clearing backups:', error);
      return { success: false, error: error.message };
    }
  }

  async handleValidateData() {
    try {
      const result = await this.storage.validateDataIntegrity();
      return result;
    } catch (error) {
      console.error('Error validating data:', error);
      return { success: false, error: error.message };
    }
  }

  async getChatIdFromTabId(tabId) {
    try {
      const tab = await chrome.tabs.get(tabId);
      return this.storage.generateChatId(tab.url, tabId);
    } catch (error) {
      console.error('Error getting chat ID from tab ID:', error);
      return null;
    }
  }

  async initBadge() {
    await this.updateBadge();
  }

  async updateBadge() {
    try {
      const count = await this.storage.getMessageCount();
      const text = count > 0 ? count.toString() : '';
      
      await chrome.action.setBadgeText({ text });
      await chrome.action.setBadgeBackgroundColor({ color: '#4CAF50' });
    } catch (error) {
      console.error('Error updating badge:', error);
    }
  }
}

const backgroundService = new BackgroundService();
