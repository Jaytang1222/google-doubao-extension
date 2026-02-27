class TestRunner {
  constructor() {
    this.tests = [];
    this.results = [];
  }

  test(name, fn) {
    this.tests.push({ name, fn });
  }

  async run() {
    console.log('Running exporter tests...');
    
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

  assertNotNull(value, message) {
    if (value === null) {
      throw new Error(`${message}\nExpected: not null\nActual: ${value}`);
    }
  }

  assertContains(haystack, needle, message) {
    if (!haystack.includes(needle)) {
      throw new Error(`${message}\nExpected to contain: ${needle}\nActual: ${haystack}`);
    }
  }
}

async function runExporterTests() {
  const runner = new TestRunner();
  const exporter = new ChatExporter();

  const sampleChatData = {
    id: 'test_chat_1',
    platform: 'test',
    url: 'https://example.com/chat',
    title: 'Test Chat',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: [
      {
        id: 'msg_1',
        role: 'user',
        content: 'Hello, how are you?',
        timestamp: Date.now() - 10000,
        platform: 'test',
        metadata: {}
      },
      {
        id: 'msg_2',
        role: 'assistant',
        content: 'I am doing well, thank you for asking!',
        timestamp: Date.now() - 5000,
        platform: 'test',
        metadata: { model: 'test-model' }
      }
    ]
  };

  runner.test('should export to JSON format', () => {
    const result = exporter.export(sampleChatData, 'json');
    runner.assertNotNull(result, 'JSON export should not be null');
    
    const parsed = JSON.parse(result);
    runner.assertNotNull(parsed.metadata, 'JSON should have metadata');
    runner.assertTrue(Array.isArray(parsed.messages), 'JSON should have messages array');
    runner.assertEqual(parsed.messages.length, 2, 'JSON should have 2 messages');
    runner.assertEqual(parsed.messages[0].role, 'user', 'First message should be from user');
    runner.assertEqual(parsed.messages[1].role, 'assistant', 'Second message should be from assistant');
  });

  runner.test('should export to TXT format', () => {
    const result = exporter.export(sampleChatData, 'txt');
    runner.assertNotNull(result, 'TXT export should not be null');
    runner.assertContains(result, 'AI Chat Export', 'TXT should contain title');
    runner.assertContains(result, 'Platform: test', 'TXT should contain platform');
    runner.assertContains(result, 'Hello, how are you?', 'TXT should contain user message');
    runner.assertContains(result, 'I am doing well', 'TXT should contain assistant message');
    runner.assertContains(result, '[USER]', 'TXT should contain user marker');
    runner.assertContains(result, '[AI]', 'TXT should contain AI marker');
  });

  runner.test('should export to Markdown format', () => {
    const result = exporter.export(sampleChatData, 'md');
    runner.assertNotNull(result, 'Markdown export should not be null');
    runner.assertContains(result, '# AI Chat Export', 'Markdown should have title');
    runner.assertContains(result, '**Platform:** test', 'Markdown should contain platform');
    runner.assertContains(result, '## 👤 User', 'Markdown should have user header');
    runner.assertContains(result, '## 🤖 AI', 'Markdown should have AI header');
    runner.assertContains(result, 'Hello, how are you?', 'Markdown should contain user message');
    runner.assertContains(result, 'I am doing well', 'Markdown should contain assistant message');
  });

  runner.test('should export to CSV format', () => {
    const result = exporter.export(sampleChatData, 'csv');
    runner.assertNotNull(result, 'CSV export should not be null');
    
    const lines = result.split('\n');
    runner.assertTrue(lines.length >= 3, 'CSV should have header and at least 2 data rows');
    
    const header = lines[0];
    runner.assertContains(header, 'Timestamp', 'CSV header should contain Timestamp');
    runner.assertContains(header, 'Role', 'CSV header should contain Role');
    runner.assertContains(header, 'Content', 'CSV header should contain Content');
    
    runner.assertContains(result, 'user', 'CSV should contain user role');
    runner.assertContains(result, 'assistant', 'CSV should contain assistant role');
  });

  runner.test('should export to HTML format', () => {
    const result = exporter.export(sampleChatData, 'html');
    runner.assertNotNull(result, 'HTML export should not be null');
    runner.assertContains(result, '<!DOCTYPE html>', 'HTML should have DOCTYPE');
    runner.assertContains(result, '<html', 'HTML should have html tag');
    runner.assertContains(result, 'AI Chat Export', 'HTML should contain title');
    runner.assertContains(result, 'Platform:', 'HTML should contain platform label');
    runner.assertContains(result, 'class="message user"', 'HTML should have user message class');
    runner.assertContains(result, 'class="message ai"', 'HTML should have AI message class');
    runner.assertContains(result, 'Hello, how are you?', 'HTML should contain user message');
    runner.assertContains(result, 'I am doing well', 'HTML should contain assistant message');
  });

  runner.test('should handle empty chat data', () => {
    const emptyChatData = {
      id: 'test_chat_empty',
      platform: 'test',
      url: 'https://example.com/chat',
      title: 'Empty Chat',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: []
    };

    const result = exporter.export(emptyChatData, 'json');
    const parsed = JSON.parse(result);
    runner.assertEqual(parsed.messages.length, 0, 'Empty chat should have 0 messages');
  });

  runner.test('should handle special characters in content', () => {
    const specialChatData = {
      id: 'test_chat_special',
      platform: 'test',
      url: 'https://example.com/chat',
      title: 'Special Characters',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [
        {
          id: 'msg_special',
          role: 'user',
          content: 'Test with "quotes", <tags>, and &ampersands;',
          timestamp: Date.now(),
          platform: 'test',
          metadata: {}
        }
      ]
    };

    const jsonResult = exporter.export(specialChatData, 'json');
    const parsed = JSON.parse(jsonResult);
    runner.assertContains(parsed.messages[0].content, 'quotes', 'JSON should preserve quotes');
    runner.assertContains(parsed.messages[0].content, 'tags', 'JSON should preserve tags');
    runner.assertContains(parsed.messages[0].content, 'ampersands', 'JSON should preserve ampersands');

    const htmlResult = exporter.export(specialChatData, 'html');
    runner.assertContains(htmlResult, '&quot;', 'HTML should escape quotes');
    runner.assertContains(htmlResult, '&lt;', 'HTML should escape tags');
    runner.assertContains(htmlResult, '&amp;', 'HTML should escape ampersands');
  });

  runner.test('should handle long messages', () => {
    const longContent = 'A'.repeat(10000);
    const longChatData = {
      id: 'test_chat_long',
      platform: 'test',
      url: 'https://example.com/chat',
      title: 'Long Message',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [
        {
          id: 'msg_long',
          role: 'user',
          content: longContent,
          timestamp: Date.now(),
          platform: 'test',
          metadata: {}
        }
      ]
    };

    const result = exporter.export(longChatData, 'json');
    const parsed = JSON.parse(result);
    runner.assertEqual(parsed.messages[0].content.length, 10000, 'Long message should be preserved');
  });

  runner.test('should generate correct MIME types', () => {
    runner.assertEqual(exporter.getMimeType('json'), 'application/json', 'JSON MIME type should be correct');
    runner.assertEqual(exporter.getMimeType('txt'), 'text/plain', 'TXT MIME type should be correct');
    runner.assertEqual(exporter.getMimeType('md'), 'text/markdown', 'Markdown MIME type should be correct');
    runner.assertEqual(exporter.getMimeType('csv'), 'text/csv', 'CSV MIME type should be correct');
    runner.assertEqual(exporter.getMimeType('html'), 'text/html', 'HTML MIME type should be correct');
    runner.assertEqual(exporter.getMimeType('unknown'), 'text/plain', 'Unknown MIME type should default to text/plain');
  });

  runner.test('should sanitize filenames', () => {
    const filename1 = exporter.sanitizeFilename('Test Chat!@#$%');
    runner.assertTrue(/^[a-z0-9_]+$/i.test(filename1), 'Filename should only contain alphanumeric and underscores');
    
    const filename2 = exporter.sanitizeFilename('A'.repeat(100));
    runner.assertTrue(filename2.length <= 50, 'Filename should be limited to 50 characters');
    
    const filename3 = exporter.sanitizeFilename('  Test  Chat  ');
    runner.assertFalse(filename3.startsWith('_'), 'Filename should not start with underscore');
    runner.assertFalse(filename3.endsWith('_'), 'Filename should not end with underscore');
  });

  runner.test('should generate filenames with correct format', () => {
    const filename = exporter.generateFilename(sampleChatData, 'json');
    runner.assertContains(filename, 'Test_Chat', 'Filename should contain chat title');
    runner.assertTrue(filename.endsWith('.json'), 'Filename should have correct extension');
  });

  runner.test('should default to JSON for unknown format', () => {
    const result = exporter.export(sampleChatData, 'unknown');
    runner.assertNotNull(result, 'Unknown format should default to JSON');
    
    const parsed = JSON.parse(result);
    runner.assertNotNull(parsed.metadata, 'Default export should be valid JSON');
  });

  runner.test('should escape HTML in HTML export', () => {
    const xssChatData = {
      id: 'test_chat_xss',
      platform: 'test',
      url: 'https://example.com/chat',
      title: 'XSS Test',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [
        {
          id: 'msg_xss',
          role: 'user',
          content: '<script>alert("XSS")</script>',
          timestamp: Date.now(),
          platform: 'test',
          metadata: {}
        }
      ]
    };

    const result = exporter.export(xssChatData, 'html');
    runner.assertFalse(result.includes('<script>'), 'HTML should escape script tags');
    runner.assertContains(result, '&lt;script&gt;', 'HTML should contain escaped script');
  });

  await runner.run();
}

runExporterTests().catch(error => {
  console.error('Error running exporter tests:', error);
});
