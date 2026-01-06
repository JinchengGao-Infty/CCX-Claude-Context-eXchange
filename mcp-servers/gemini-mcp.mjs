#!/usr/bin/env node
/**
 * Gemini MCP Server
 *
 * MCP Server for invoking Gemini CLI from Claude Code
 *
 * Tools:
 * - gemini: Invoke Gemini CLI to execute tasks
 * - gemini_status: Check session status
 * - gemini_reset: Reset session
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
  TEMP_DIR: path.join(os.tmpdir(), "gemini-mcp"),
  SESSION_FILE: path.join(os.tmpdir(), "gemini-mcp", "session.json"),
  DEFAULT_MODEL: process.env.GEMINI_MODEL || "gemini-2.0-flash",
  TIMEOUT: 5 * 60 * 1000, // 5 分钟
};

fs.mkdirSync(CONFIG.TEMP_DIR, { recursive: true });

// ========== MCP Server ==========
const server = new Server(
  { name: "gemini-mcp", version: "1.0.0" },
  { capabilities: { tools: {} } }
);

// ========== Session 管理 ==========
function loadSession() {
  try {
    if (fs.existsSync(CONFIG.SESSION_FILE)) {
      return JSON.parse(fs.readFileSync(CONFIG.SESSION_FILE, "utf-8"));
    }
  } catch (e) {}
  return { resumeId: null, history: [] };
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
  return { resumeId: null, history: [] };
}

// ========== 工具定义 ==========
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "gemini",
      description: "Invoke Gemini CLI to execute tasks with session management.",
      inputSchema: {
        type: "object",
        properties: {
          prompt: {
            type: "string",
            description: "发送给 Gemini 的提示词"
          },
          new_session: {
            type: "boolean",
            description: "是否开始新会话"
          },
          model: {
            type: "string",
            description: "模型名称（可选）"
          }
        },
        required: ["prompt"]
      }
    },
    {
      name: "gemini_status",
      description: "查看当前 Gemini 会话状态",
      inputSchema: { type: "object", properties: {}, required: [] }
    },
    {
      name: "gemini_reset",
      description: "重置 Gemini 会话",
      inputSchema: { type: "object", properties: {}, required: [] }
    }
  ]
}));

// ========== 执行 Gemini CLI ==========
function runGemini(query, options = {}) {
  const { model = CONFIG.DEFAULT_MODEL, resume = null } = options;

  // 构建参数 - 使用 -p 参数进行非交互式调用
  const args = ["-p", String(query)];

  // 模型
  if (model) {
    args.push("-m", model);
  }

  // 输出格式
  args.push("-o", "json");

  // 会话恢复
  if (resume) {
    args.push("--resume", String(resume));
  }

  try {
    const stdout = execFileSync("gemini", args, {
      encoding: "utf-8",
      timeout: CONFIG.TIMEOUT,
      maxBuffer: 50 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, CI: "1" },
    });

    // 解析 JSON 输出
    try {
      const data = JSON.parse(stdout);
      return {
        success: true,
        output: data.response || "",
        sessionId: data.session_id || null,
      };
    } catch (parseErr) {
      return {
        success: true,
        output: stdout.trim(),
        sessionId: null,
      };
    }
  } catch (e) {
    const stdout = e.stdout ? String(e.stdout) : "";
    const stderr = e.stderr ? String(e.stderr) : "";

    let output = "";
    let sessionId = null;
    if (stdout) {
      try {
        const data = JSON.parse(stdout);
        output = data.response || stdout;
        sessionId = data.session_id || null;
      } catch (_) {
        output = stdout.trim();
      }
    }

    return {
      success: false,
      output,
      sessionId,
      error: e.message,
    };
  }
}

// ========== 工具处理 ==========
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  if (name === "gemini_reset") {
    clearSession();
    return { content: [{ type: "text", text: "✅ Gemini 会话已重置" }] };
  }

  if (name === "gemini_status") {
    const session = loadSession();
    if (session.resumeId) {
      return {
        content: [{
          type: "text",
          text: `📊 会话状态：\n- Resume ID: ${session.resumeId}\n- 对话次数: ${session.history.length}`
        }]
      };
    }
    return {
      content: [{ type: "text", text: "📊 当前没有活跃的会话" }]
    };
  }

  if (name === "gemini") {
    const startNewSession = args.new_session || false;
    let session = loadSession();

    if (startNewSession) {
      session = clearSession();
    }

    try {
      const result = runGemini(args.prompt, {
        model: args.model,
        resume: startNewSession ? null : session.resumeId || "latest",
      });

      // 更新会话
      session.resumeId = result.sessionId || session.resumeId || "latest";
      session.history.push({
        prompt: args.prompt.slice(0, 50),
        time: new Date().toISOString(),
      });
      saveSession(session);

      if (result.success) {
        return {
          content: [{
            type: "text",
            text: `💬 Gemini 回复：\n\n${result.output}\n\n---\n📊 对话次数: ${session.history.length}${startNewSession ? " (新会话)" : ""}`
          }]
        };
      } else {
        return {
          content: [{
            type: "text",
            text: `⚠️ Gemini 响应：\n\n${result.output || result.error}`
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
console.error("🚀 [gemini-mcp] v1.0 started");
