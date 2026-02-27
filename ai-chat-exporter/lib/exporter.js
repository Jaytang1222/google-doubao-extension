class ChatExporter {
  constructor() {
    this.exporters = {
      json: this.exportJSON.bind(this),
      txt: this.exportTXT.bind(this),
      md: this.exportMarkdown.bind(this),
      csv: this.exportCSV.bind(this),
      html: this.exportHTML.bind(this)
    };
  }

  export(chatData, format) {
    const exporter = this.exporters[format] || this.exportJSON;
    return exporter(chatData);
  }

  exportJSON(chatData) {
    const exportData = {
      metadata: {
        exportedAt: new Date().toISOString(),
        platform: chatData.platform,
        url: chatData.url,
        title: chatData.title,
        messageCount: chatData.messages.length,
        version: '1.0.0'
      },
      messages: chatData.messages.map(msg => ({
        id: msg.id,
        role: msg.role,
        content: msg.content,
        timestamp: msg.timestamp,
        platform: msg.platform,
        metadata: msg.metadata || {}
      }))
    };
    
    return JSON.stringify(exportData, null, 2);
  }

  exportTXT(chatData) {
    let txt = `AI Chat Export\n`;
    txt += `${'='.repeat(50)}\n\n`;
    txt += `Platform: ${chatData.platform}\n`;
    txt += `Title: ${chatData.title}\n`;
    txt += `URL: ${chatData.url}\n`;
    txt += `Exported: ${new Date().toLocaleString()}\n`;
    txt += `Messages: ${chatData.messages.length}\n\n`;
    txt += `${'='.repeat(50)}\n\n`;
    
    chatData.messages.forEach((msg, index) => {
      const role = msg.role === 'user' ? '[USER]' : '[AI]';
      txt += `${role} ${new Date(msg.timestamp).toLocaleString()}\n`;
      txt += `${'-'.repeat(40)}\n`;
      txt += `${msg.content}\n\n`;
    });
    
    return txt;
  }

  exportMarkdown(chatData) {
    let md = `# ${chatData.title || 'AI Chat Export'}\n\n`;
    md += `**Platform:** ${chatData.platform}\n`;
    md += `**URL:** ${chatData.url}\n`;
    md += `**Exported:** ${new Date().toLocaleString()}\n`;
    md += `**Messages:** ${chatData.messages.length}\n\n`;
    md += `---\n\n`;
    
    chatData.messages.forEach((msg, index) => {
      const role = msg.role === 'user' ? '👤 **User**' : '🤖 **AI**';
      md += `### ${role}\n\n`;
      
      // 处理内容中的特殊格式，如代码块等
      let content = msg.content;
      
      // 确保代码块格式正确（避免相邻代码块合并）
      content = content.replace(/```/g, '\n```\n');
      
      md += `${content}\n\n`;
      md += `*${new Date(msg.timestamp).toLocaleString()}*\n\n`;
      md += `---\n\n`;
    });
    
    return md;
  }

  exportCSV(chatData) {
    const headers = ['Timestamp', 'Role', 'Content', 'Platform', 'Message ID'];
    let csv = headers.join(',') + '\n';
    
    chatData.messages.forEach(msg => {
      const row = [
        new Date(msg.timestamp).toISOString(),
        msg.role,
        `"${msg.content.replace(/"/g, '""').replace(/\n/g, ' ')}"`,
        msg.platform,
        msg.id
      ];
      csv += row.join(',') + '\n';
    });
    
    return csv;
  }

  exportHTML(chatData) {
    const messagesHTML = chatData.messages.map(msg => `
        <div class="message ${msg.role}">
          <div class="message-header">
            <span class="message-role">${msg.role === 'user' ? 'User' : 'AI'}</span>
            <span class="message-time">${new Date(msg.timestamp).toLocaleString()}</span>
          </div>
          <div class="message-content">${this.escapeHTML(msg.content)}</div>
        </div>
      `).join('');

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>AI Chat Export - ${chatData.title}</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
            line-height: 1.6;
            color: #333;
            background: #f5f5f5;
            padding: 20px;
        }
        .container {
            max-width: 900px;
            margin: 0 auto;
            background: white;
            border-radius: 12px;
            box-shadow: 0 2px 8px rgba(0,0,0,0.1);
            overflow: hidden;
        }
        .header {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            padding: 30px;
        }
        .header h1 {
            font-size: 28px;
            margin-bottom: 10px;
        }
        .header-info {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 15px;
            margin-top: 20px;
        }
        .header-info-item {
            background: rgba(255,255,255,0.1);
            padding: 12px;
            border-radius: 8px;
        }
        .header-info-label {
            font-size: 12px;
            opacity: 0.8;
            margin-bottom: 4px;
        }
        .header-info-value {
            font-size: 14px;
            font-weight: 500;
        }
        .messages {
            padding: 30px;
        }
        .message {
            margin: 20px 0;
            padding: 20px;
            border-radius: 12px;
            border-left: 4px solid;
        }
        .message.user {
            background: #e3f2fd;
            border-color: #2196F3;
        }
        .message.ai {
            background: #f3e5f5;
            border-color: #9C27B0;
        }
        .message-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 12px;
        }
        .message-role {
            font-weight: 600;
            font-size: 14px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
        }
        .message.user .message-role {
            color: #1976D2;
        }
        .message.ai .message-role {
            color: #7B1FA2;
        }
        .message-time {
            font-size: 12px;
            color: #666;
        }
        .message-content {
            white-space: pre-wrap;
            word-wrap: break-word;
        }
        .footer {
            text-align: center;
            padding: 20px;
            background: #f9f9f9;
            color: #666;
            font-size: 12px;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>AI Chat Export</h1>
            <div class="header-info">
                <div class="header-info-item">
                    <div class="header-info-label">Platform</div>
                    <div class="header-info-value">${this.escapeHTML(chatData.platform)}</div>
                </div>
                <div class="header-info-item">
                    <div class="header-info-label">Title</div>
                    <div class="header-info-value">${this.escapeHTML(chatData.title)}</div>
                </div>
                <div class="header-info-item">
                    <div class="header-info-label">Exported</div>
                    <div class="header-info-value">${new Date().toLocaleString()}</div>
                </div>
                <div class="header-info-item">
                    <div class="header-info-label">Messages</div>
                    <div class="header-info-value">${chatData.messages.length}</div>
                </div>
            </div>
        </div>
        <div class="messages">
            ${messagesHTML}
        </div>
        <div class="footer">
            Exported by AI Chat Exporter Extension
        </div>
    </div>
</body>
</html>`;
    
    return html;
  }

  escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  getMimeType(format) {
    const types = {
      'json': 'application/json',
      'txt': 'text/plain',
      'md': 'text/markdown',
      'csv': 'text/csv',
      'html': 'text/html'
    };
    return types[format] || 'text/plain';
  }

  generateFilename(chatData, format) {
    const date = new Date().toISOString().split('T')[0];
    const sanitizedTitle = this.sanitizeFilename(chatData.title || 'chat');
    return `${sanitizedTitle}_${date}.${format}`;
  }

  sanitizeFilename(filename) {
    return filename
      .replace(/[^a-z0-9]/gi, '_')
      .replace(/_{2,}/g, '_')
      .replace(/^_|_$/g, '')
      .substring(0, 50);
  }

  async downloadFile(content, filename, format) {
    try {
      const mimeType = this.getMimeType(format);
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      
      const downloadId = await chrome.downloads.download({
        url: url,
        filename: filename,
        saveAs: true
      });
      
      URL.revokeObjectURL(url);
      return { success: true, downloadId };
    } catch (error) {
      console.error('Error downloading file:', error);
      return { success: false, error: error.message };
    }
  }
}

export { ChatExporter };
