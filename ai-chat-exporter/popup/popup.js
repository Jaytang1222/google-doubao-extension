document.addEventListener('DOMContentLoaded', function() {
  const exportBtn = document.getElementById('exportBtn');
  const formatSelect = document.getElementById('formatSelect');
  const settingsBtn = document.getElementById('settingsBtn');
  const helpBtn = document.getElementById('helpBtn');
  const statusIcon = document.getElementById('statusIcon');
  const statusTitle = document.getElementById('statusTitle');
  const statusDesc = document.getElementById('statusDesc');
  const messageCount = document.getElementById('messageCount');
  const platformName = document.getElementById('platformName');

  let currentTab = null;
  let messageData = null;

  async function init() {
    try {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tabs.length > 0) {
        currentTab = tabs[0];
        await checkPlatform();
        await loadMessageData();
      }
    } catch (error) {
      console.error('Error initializing popup:', error);
      updateStatus('error', 'Error', 'Failed to initialize');
    }
  }

  async function checkPlatform() {
    if (!currentTab) return;

    const hostname = new URL(currentTab.url).hostname;
    let platform = 'unknown';
    let platformName = 'Unknown';

    if (hostname.includes('chat.openai.com')) {
      platform = 'chatgpt';
      platformName = 'ChatGPT';
    } else if (hostname.includes('claude.ai')) {
      platform = 'claude';
      platformName = 'Claude';
    } else if (hostname.includes('gemini.google.com')) {
      platform = 'gemini';
      platformName = 'Gemini';
    }

    if (platform !== 'unknown') {
      updateStatus('connected', 'Connected', `Detected: ${platformName}`);
      document.getElementById('platformName').textContent = platformName;
    } else {
      updateStatus('not-connected', 'Not Connected', 'Open a supported AI platform');
      document.getElementById('platformName').textContent = '-';
    }

    return platform;
  }

  async function loadMessageData() {
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'GET_CHAT_DATA',
        tabId: currentTab.id
      });

      if (response && response.success) {
        messageData = response.data;
        updateMessageCount(messageData.messages ? messageData.messages.length : 0);
        
        if (messageData.messages && messageData.messages.length > 0) {
          exportBtn.disabled = false;
        }
      } else {
        updateMessageCount(0);
        exportBtn.disabled = true;
      }
    } catch (error) {
      console.error('Error loading message data:', error);
      updateMessageCount(0);
      exportBtn.disabled = true;
    }
  }

  function updateStatus(status, title, desc) {
    statusTitle.textContent = title;
    statusDesc.textContent = desc;

    switch (status) {
      case 'connected':
        statusIcon.textContent = '🟢';
        break;
      case 'not-connected':
        statusIcon.textContent = '⚪';
        break;
      case 'error':
        statusIcon.textContent = '🔴';
        break;
      case 'loading':
        statusIcon.textContent = '🔄';
        break;
    }
  }

  function updateMessageCount(count) {
    messageCount.textContent = count;
  }

  async function handleExport() {
    if (!currentTab || !messageData) return;

    const format = formatSelect.value;
    exportBtn.disabled = true;
    exportBtn.innerHTML = '<span class="btn-icon">⏳</span><span class="btn-text">Exporting...</span>';

    try {
      const response = await chrome.runtime.sendMessage({
        type: 'EXPORT_CHAT',
        tabId: currentTab.id,
        format: format
      });

      if (response && response.success) {
        updateStatus('connected', 'Success', 'Chat exported successfully');
      } else {
        updateStatus('error', 'Error', response?.error || 'Export failed');
      }
    } catch (error) {
      console.error('Error exporting chat:', error);
      updateStatus('error', 'Error', 'Failed to export chat');
    } finally {
      setTimeout(() => {
        exportBtn.disabled = false;
        exportBtn.innerHTML = '<span class="btn-icon">📥</span><span class="btn-text">Export Chat</span>';
      }, 1000);
    }
  }

  function handleSettings() {
    alert('Settings feature coming soon!');
  }

  function handleHelp() {
    alert('Help:\n\n1. Open a supported AI platform (ChatGPT, Claude, or Gemini)\n2. Start a conversation\n3. Click the extension icon\n4. Select export format\n5. Click "Export Chat" to download');
  }

  exportBtn.addEventListener('click', handleExport);
  settingsBtn.addEventListener('click', handleSettings);
  helpBtn.addEventListener('click', handleHelp);

  init();
});
