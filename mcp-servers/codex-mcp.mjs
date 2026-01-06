#!/usr/bin/env node
/**
 * Codex MCP Server
 *
 * MCP Server for invoking Codex CLI from Claude Code
 *
 * Tools:
 * - codex: Invoke Codex CLI to execute tasks
 * - codex_status: Check session status
 * - codex_reset: Reset session
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";
import os from "os";

// ========== 配置 ==========
const CONFIG = {
  TEMP_DIR: path.join(os.tmpdir(), "codex-mcp"),
  SESSION_FILE: path.join(os.tmpdir(), "codex-mcp", "session.json"),
  TIMEOUT: 5 * 60 * 1000, // 5 分钟
};

fs.mkdirSync(CONFIG.TEMP_DIR, { recursive: true });

// ========== MCP Server ==========
const server = new Server(
  { name: "codex-mcp", version: "1.0.0" },
  { capabilities: { tools: {} } }
);

// ========== Session 管理 ==========
function loadSession() {
  try {
    if (fs.existsSync(CONFIG.SESSION_FILE)) {
      return JSON.parse(fs.readFileSync(CONFIG.SESSION_FILE, "utf-8"));
    }
  } catch (e) {}
  return { history: [] };
}

function saveSession(session) {
  try {
    fs.writeFileSync(CONFIG.SESSION_FILE, JSON.stringify(session, null, 2));
  } catch (e) {}
}

function clearSession() {
  try {
    if (fs.existsSync(CONFIG.SESSION_FILE)) {
      fs.unlinkSync(CONFIG.SESSION_FILE);
    }
  } catch (e) {}
  return { history: [] };
}

// ========== 工具定义 ==========
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "codex",
      description: "Invoke Codex CLI to execute tasks with session management.",
      inputSchema: {
        type: "object",
        properties: {
          prompt: {
            type: "string",
            description: "发送给 Codex 的提示词"
          },
          new_session: {
            type: "boolean",
            description: "是否开始新会话"
          }
        },
        required: ["prompt"]
      }
    },
    {
      name: "codex_status",
      description: "查看当前 Codex 会话状态",
      inputSchema: { type: "object", properties: {}, required: [] }
    },
    {
      name: "codex_reset",
      description: "重置 Codex 会话",
      inputSchema: { type: "object", properties: {}, required: [] }
    }
  ]
}));

// ========== 执行 Codex CLI ==========
function runCodex(prompt, options = {}) {
  const { resume = false } = options;

  // 构建参数
  const args = [prompt];

  // 如果需要恢复会话
  if (resume) {
    args.push("--resume");
  }

  // 全自动模式
  args.push("--full-auto");

  try {
    const stdout = execFileSync("codex", args, {
      encoding: "utf-8",
      timeout: CONFIG.TIMEOUT,
      maxBuffer: 50 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });

    return {
      success: true,
      output: stdout.trim(),
    };
  } catch (e) {
    const stdout = e.stdout ? String(e.stdout) : "";
    const stderr = e.stderr ? String(e.stderr) : "";

    return {
      success: false,
      output: stdout.trim() || stderr.trim() || e.message,
      error: e.message,
    };
  }
}

// ========== 工具处理 ==========
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  if (name === "codex_reset") {
    clearSession();
    return { content: [{ type: "text", text: "✅ Codex 会话已重置" }] };
  }

  if (name === "codex_status") {
    const session = loadSession();
    return {
      content: [{
        type: "text",
        text: `📊 会话状态：\n- 对话次数: ${session.history.length}`
      }]
    };
  }

  if (name === "codex") {
    const startNewSession = args.new_session || false;
    let session = loadSession();

    if (startNewSession) {
      session = clearSession();
    }

    try {
      const result = runCodex(args.prompt, {
        resume: !startNewSession && session.history.length > 0
      });

      // 更新会话
      session.history.push({
        prompt: args.prompt.slice(0, 50),
        time: new Date().toISOString()
      });
      saveSession(session);

      if (result.success) {
        return {
          content: [{
            type: "text",
            text: `💬 Codex 回复：\n\n${result.output}\n\n---\n📊 对话次数: ${session.history.length}${startNewSession ? " (新会话)" : ""}`
          }]
        };
      } else {
        return {
          content: [{
            type: "text",
            text: `⚠️ Codex 响应：\n\n${result.output || result.error}`
          }]
        };
      }
    } catch (e) {
      return {
        content: [{ type: "text", text: `❌ 错误: ${e.message}` }]
      };
    }
  }

  return { content: [{ type: "text", text: `未知工具: ${name}` }] };
});

// ========== 启动 ==========
const transport = new StdioServerTransport();
await server.connect(transport);
console.error("🚀 [codex-mcp] v1.0 started");
