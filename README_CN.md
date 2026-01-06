# CCX - 开源 MCP 框架

一个面向生产的 MCP 框架，使 Claude Code 能通过标准化的 MCP Server 调用外部 AI 工具。

## 核心能力

- 提供 MCP Server，把 Claude Code 与外部 AI CLI 连接起来
- 统一请求/响应结构，便于集成与扩展
- 本地部署简单，配置轻量

## 包含的 MCP Server

| Server | 描述 |
|--------|------|
| `email-notify.mjs` | 邮件通知 MCP Server |
| `codex-mcp.mjs` | 调用 Codex CLI 的 MCP Server |
| `gemini-mcp.mjs` | 调用 Gemini CLI 的 MCP Server |

## 快速开始

### 1. 安装依赖

```bash
cd mcp-servers
npm install @modelcontextprotocol/sdk nodemailer
```

### 2. 安装 CLI 工具

```bash
# Codex CLI
npm install -g @openai/codex

# Gemini CLI
npm install -g @google/gemini-cli
```

### 3. 配置 MCP Servers

在 Claude Code 中添加 MCP 配置：

```bash
claude mcp add email-notify node /path/to/mcp-servers/email-notify.mjs
claude mcp add codex-mcp node /path/to/mcp-servers/codex-mcp.mjs
claude mcp add gemini-mcp node /path/to/mcp-servers/gemini-mcp.mjs
```

### 4. 设置配置文件

```bash
# 创建配置目录
mkdir -p ~/.claude

# 邮件配置
cp config-examples/email-config.json.example ~/.claude/email-config.json
# 编辑填入你的邮箱和授权码

# Gemini 配置
mkdir -p ~/.gemini
cp config-examples/gemini.env.example ~/.gemini/.env
# 编辑填入你的 API Key
```

## 使用示例

### 邮件通知

```javascript
send_email({
  subject: "任务完成",
  content: "你的任务已完成！"
})
```

### Codex CLI

```javascript
// 开始新会话
codex({ prompt: "分析这段代码...", new_session: true })

// 继续对话
codex({ prompt: "现在重构它..." })

// 查看状态
codex_status()

// 重置会话
codex_reset()
```

### Gemini CLI

```javascript
// 开始新会话
gemini({ prompt: "帮我...", new_session: true })

// 继续对话
gemini({ prompt: "那么..." })

// 查看状态
gemini_status()

// 重置会话
gemini_reset()
```

## 适用人群

- 使用 Claude Code，需要连接外部 AI 能力的团队
- 构建 MCP 集成、希望协议清晰可控的工程师
- 偏好本地 CLI 工具链而非托管 API 的开发者

## 设计原则

- MCP 边界清晰
- 组件简单、可维护
- 与 Claude Code 工作流高度兼容

## 目录结构

```
ccx-opensource/
├── README.md
├── README_CN.md
├── mcp-servers/
│   ├── email-notify.mjs
│   ├── codex-mcp.mjs
│   └── gemini-mcp.mjs
└── config-examples/
    ├── email-config.json.example
    └── gemini.env.example
```

## 系统要求

- Node.js 18+
- Claude Code
- Codex CLI（可选）
- Gemini CLI（可选）

## 许可证

MIT

## 贡献

欢迎提交 Issue 和 PR！
