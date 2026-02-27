class TestRunner {
  constructor() {
    this.tests = [];
    this.results = [];
  }

  test(name, fn) {
    this.tests.push({ name, fn });
  }

  async run() {
    console.log('Running tests...');
    
    for (const test of this.tests) {
      try {
        await test.fn();
        this.results.push({ name: test.name, status: 'passed' });
        console.log(`✓ ${test.name}`);
      } catch (error) {
        this.results.push({ name: test.name, status: 'failed', error: error.message });
        console.error(`✗ ${test.name}`, error);
      }
    }

    this.printSummary();
  }

  printSummary() {
    const passed = this.results.filter(r => r.status === 'passed').length;
    const failed = this.results.filter(r => r.status === 'failed').length;
    const total = this.results.length;

    console.log('\n=== Test Summary ===');
    console.log(`Total: ${total}`);
    console.log(`Passed: ${passed}`);
    console.log(`Failed: ${failed}`);
    console.log(`Success Rate: ${((passed / total) * 100).toFixed(2)}%`);
  }

  assertEqual(actual, expected, message) {
    if (actual !== expected) {
      throw new Error(`${message}\nExpected: ${expected}\nActual: ${actual}`);
    }
  }

  assertTrue(value, message) {
    if (!value) {
      throw new Error(`${message}\nExpected: true\nActual: ${value}`);
    }
  }

  assertFalse(value, message) {
    if (value) {
      throw new Error(`${message}\nExpected: false\nActual: ${value}`);
    }
  }

  assertNull(value, message) {
    if (value !== null) {
      throw new Error(`${message}\nExpected: null\nActual: ${value}`);
    }
  }

  assertNotNull(value, message) {
    if (value === null) {
      throw new Error(`${message}\nExpected: not null\nActual: ${value}`);
    }
  }

  assertThrows(fn, message) {
    let threw = false;
    try {
      fn();
    } catch (error) {
      threw = true;
    }

    if (!threw) {
      throw new Error(`${message}\nExpected: function to throw\nActual: function did not throw`);
    }
  }
}

class MockStorage {
  constructor() {
    this.data = {};
  }

  async get(key) {
    return { [key]: this.data[key] };
  }

  async set(data) {
    Object.assign(this.data, data);
  }

  async clear() {
    this.data = {};
  }

  getData() {
    return this.data;
  }
}

async function runStorageTests() {
  const runner = new TestRunner();
  const mockStorage = new MockStorage();
  
  const storage = new ChatStorage();
  storage.STORAGE_KEY = 'test_storage';
  storage.getAllData = async () => {
    const result = await mockStorage.get(storage.STORAGE_KEY);
    const data = result[storage.STORAGE_KEY];
    return data || storage.getEmptyData();
  };
  storage.saveData = async (data) => {
    await mockStorage.set({ [storage.STORAGE_KEY]: data });
  };

  runner.test('should initialize with empty data', async () => {
    await mockStorage.clear();
    const data = await storage.getAllData();
    runner.assertNotNull(data, 'Data should not be null');
    runner.assertEqual(data.version, '1.0.0', 'Version should be 1.0.0');
    runner.assertTrue(typeof data.chats === 'object', 'Chats should be an object');
  });

  runner.test('should add a message to a new chat', async () => {
    await mockStorage.clear();
    const chatId = 'test_chat_1';
    const message = {
      role: 'user',
      content: 'Hello, world!',
      timestamp: Date.now(),
      platform: 'test'
    };

    const result = await storage.addMessage(chatId, message);
    runner.assertTrue(result.success, 'Add message should succeed');
    runner.assertNotNull(result.messageId, 'Message ID should be generated');

    const data = await storage.getAllData();
    runner.assertTrue(data.chats[chatId], 'Chat should be created');
    runner.assertEqual(data.chats[chatId].messages.length, 1, 'Chat should have 1 message');
  });

  runner.test('should add multiple messages to existing chat', async () => {
    await mockStorage.clear();
    const chatId = 'test_chat_2';
    const messages = [
      { role: 'user', content: 'Message 1', timestamp: Date.now(), platform: 'test' },
      { role: 'assistant', content: 'Message 2', timestamp: Date.now(), platform: 'test' }
    ];

    await storage.addMessage(chatId, messages[0]);
    const result = await storage.addMessages(chatId, [messages[1]]);
    
    runner.assertTrue(result.success, 'Add messages should succeed');
    runner.assertEqual(result.count, 1, 'Should add 1 message');

    const chat = await storage.getChat(chatId);
    runner.assertEqual(chat.messages.length, 2, 'Chat should have 2 messages');
  });

  runner.test('should retrieve chat by ID', async () => {
    await mockStorage.clear();
    const chatId = 'test_chat_3';
    const message = { role: 'user', content: 'Test message', timestamp: Date.now(), platform: 'test' };

    await storage.addMessage(chatId, message);
    const chat = await storage.getChat(chatId);

    runner.assertNotNull(chat, 'Chat should be retrieved');
    runner.assertEqual(chat.id, chatId, 'Chat ID should match');
    runner.assertEqual(chat.messages.length, 1, 'Chat should have 1 message');
  });

  runner.test('should return null for non-existent chat', async () => {
    await mockStorage.clear();
    const chat = await storage.getChat('non_existent_chat');
    runner.assertNull(chat, 'Non-existent chat should return null');
  });

  runner.test('should get chat list', async () => {
    await mockStorage.clear();
    
    await storage.addMessage('chat_1', { role: 'user', content: 'Message 1', timestamp: Date.now(), platform: 'test' });
    await storage.addMessage('chat_2', { role: 'user', content: 'Message 2', timestamp: Date.now(), platform: 'test' });

    const chatList = await storage.getChatList();
    runner.assertEqual(chatList.length, 2, 'Should have 2 chats');
    runner.assertTrue(chatList[0].updatedAt >= chatList[1].updatedAt, 'Chats should be sorted by updated time');
  });

  runner.test('should delete chat', async () => {
    await mockStorage.clear();
    const chatId = 'test_chat_4';
    await storage.addMessage(chatId, { role: 'user', content: 'Test', timestamp: Date.now(), platform: 'test' });

    const result = await storage.deleteChat(chatId);
    runner.assertTrue(result.success, 'Delete should succeed');

    const chat = await storage.getChat(chatId);
    runner.assertNull(chat, 'Chat should be deleted');
  });

  runner.test('should search messages', async () => {
    await mockStorage.clear();
    const chatId = 'test_chat_5';
    
    await storage.addMessage(chatId, { role: 'user', content: 'Hello world', timestamp: Date.now(), platform: 'test' });
    await storage.addMessage(chatId, { role: 'assistant', content: 'Hi there', timestamp: Date.now(), platform: 'test' });

    const results = await storage.searchMessages('world');
    runner.assertEqual(results.length, 1, 'Should find 1 message');
    runner.assertTrue(results[0].message.content.includes('world'), 'Result should contain search term');
  });

  runner.test('should get and update settings', async () => {
    await mockStorage.clear();
    
    const settings = await storage.getSettings();
    runner.assertNotNull(settings, 'Settings should exist');
    runner.assertEqual(settings.exportFormat, 'md', 'Default export format should be md');

    const result = await storage.updateSettings({ exportFormat: 'json' });
    runner.assertTrue(result.success, 'Update settings should succeed');

    const updatedSettings = await storage.getSettings();
    runner.assertEqual(updatedSettings.exportFormat, 'json', 'Export format should be updated');
  });

  runner.test('should generate unique message IDs', async () => {
    await mockStorage.clear();
    const chatId = 'test_chat_6';
    
    const result1 = await storage.addMessage(chatId, { role: 'user', content: 'Message 1', timestamp: Date.now(), platform: 'test' });
    const result2 = await storage.addMessage(chatId, { role: 'user', content: 'Message 2', timestamp: Date.now(), platform: 'test' });

    runner.assertNotEqual(result1.messageId, result2.messageId, 'Message IDs should be unique');
  });

  runner.test('should limit message count', async () => {
    await mockStorage.clear();
    const chatId = 'test_chat_7';
    storage.MAX_MESSAGES = 5;

    for (let i = 0; i < 10; i++) {
      await storage.addMessage(chatId, { role: 'user', content: `Message ${i}`, timestamp: Date.now(), platform: 'test' });
    }

    const chat = await storage.getChat(chatId);
    runner.assertEqual(chat.messages.length, 5, 'Chat should be limited to MAX_MESSAGES');
  });

  await runner.run();
}

function assertNotEqual(actual, expected, message) {
  if (actual === expected) {
    throw new Error(`${message}\nExpected: not ${expected}\nActual: ${actual}`);
  }
}

runStorageTests().catch(error => {
  console.error('Error running storage tests:', error);
});
