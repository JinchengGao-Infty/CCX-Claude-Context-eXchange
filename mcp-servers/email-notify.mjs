#!/usr/bin/env node
/**
 * Email Notify MCP Server
 *
 * MCP Server for sending email notifications from Claude Code
 *
 * Tools:
 * - send_email: Send email notifications
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import nodemailer from "nodemailer";
import fs from "fs";
import path from "path";
import os from "os";

// ========== 配置 ==========
const CONFIG_PATH = path.join(os.homedir(), ".claude", "email-config.json");

// HTML 转义函数，防止注入攻击
function escapeHtml(text) {
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  return text.replace(/[&<>"']/g, char => map[char]);
}

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8"));
    }
  } catch (e) {
    console.error("[email-notify] 配置加载失败:", e.message);
  }
  return null;
}

const config = loadConfig();

// ========== MCP Server ==========
const server = new Server(
  { name: "email-notify", version: "1.0.0" },
  { capabilities: { tools: {} } }
);

// ========== 工具定义 ==========
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "send_email",
      description: "发送邮件通知（任务完成、遇到问题等）",
      inputSchema: {
        type: "object",
        properties: {
          subject: {
            type: "string",
            description: "邮件主题"
          },
          content: {
            type: "string",
            description: "邮件正文"
          },
          to: {
            type: "string",
            description: "收件人邮箱（可选，默认使用配置中的 notify_to）"
          }
        },
        required: ["subject", "content"]
      }
    }
  ]
}));

// ========== 邮件发送 ==========
async function sendEmail(subject, content, to = null) {
  if (!config) {
    throw new Error("邮件配置未找到，请检查 ~/.claude/email-config.json");
  }

  const transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: {
      user: config.email,
      pass: config.auth_code
    }
  });

  const recipient = to || config.notify_to || config.email;

  const info = await transporter.sendMail({
    from: `"Claude Code" <${config.email}>`,
    to: recipient,
    subject: subject,
    text: content,
    html: `<pre style="font-family: monospace; white-space: pre-wrap;">${escapeHtml(content)}</pre>`
  });

  return {
    message_id: info.messageId,
    sent_at: new Date().toISOString()
  };
}

// ========== 工具处理 ==========
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  if (!config) {
    return {
      content: [{
        type: "text",
        text: `❌ 邮件配置未找到！\n\n请创建配置文件: ${CONFIG_PATH}\n\n示例内容:\n${JSON.stringify({
          email: "your@163.com",
          auth_code: "YOUR_AUTH_CODE_HERE",
          notify_to: "receiver@example.com",
          smtp: { host: "smtp.163.com", port: 465, secure: true }
        }, null, 2)}`
      }]
    };
  }

  try {
    if (name === "send_email") {
      const result = await sendEmail(args.subject, args.content, args.to);
      return {
        content: [{
          type: "text",
          text: `✅ 邮件已发送\n- Message ID: ${result.message_id}\n- 时间: ${result.sent_at}`
        }]
      };
    }

    return { content: [{ type: "text", text: `未知工具: ${name}` }] };

  } catch (e) {
    return {
      content: [{ type: "text", text: `❌ 错误: ${e.message}` }]
    };
  }
});

// ========== 启动 ==========
const transport = new StdioServerTransport();
await server.connect(transport);
console.error("🚀 [email-notify] v1.0 started");
