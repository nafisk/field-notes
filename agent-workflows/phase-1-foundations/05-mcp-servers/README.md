# Module 5: MCP Servers (Connecting Agents to External Systems)

> **Phase 1 · Foundations** · **[Open Module 5 Quiz](./quiz.html)** *(8 questions)*

---

## 1. What Is MCP (Model Context Protocol)?

Before MCP, every AI tool (Claude, Cursor, VS Code, Codex) had to write custom integrations for every external service (GitHub, Linear, Postgres, Slack, Figma) — an **$M \times N$ integration nightmare**.

**MCP** is an open protocol (JSON-RPC 2.0) that acts like **USB-C for AI agents**: you build *one* MCP server for a service, and *every* MCP-compatible harness can plug into it instantly.

```text
┌─────────────────────────────┐         JSON-RPC 2.0         ┌───────────────────────────┐
│  MCP Host / Client          │  ◄──── (stdio or HTTP) ────► │  MCP Server               │
│  (Claude Code, Cursor,      │    1. initialize / listTools │  (small Node/Python proc) │
│   Codex, T3 Code)           │    2. tools/call             │                           │
│                             │    3. returns JSON result    │  Talks to Postgres, API,  │
└─────────────────────────────┘                              │  Linear, Browser, etc.    │
                                                             └───────────────────────────┘
```

### The Two Transports
1. **`stdio` (Local process — most common):** The harness spawns your MCP server as a child process (`node dist/server.js`) and talks over `stdin` / `stdout`. *(Important rule: never `console.log()` debug messages to `stdout` in a `stdio` server—it corrupts the JSON-RPC stream! Log to `stderr` instead.)*
2. **Streamable HTTP / Remote:** Used for hosted team servers (e.g., remote Notion, Linear, Sentry MCP endpoints) with OAuth or bearer tokens.

---

## 2. The 3 Capabilities an MCP Server Can Expose

| Primitive | Controlled By | What It Is | Example |
| :--- | :--- | :--- | :--- |
| **Tools** | **Model** (LLM calls it) | Executable functions with typed JSON inputs (like POST endpoints) | `create_issue(title, body)`, `run_readonly_sql(query)` |
| **Resources** | **Application / Read-only** | Addressable data streams via URIs (like GET endpoints) | `postgres://db/schema`, `file:///logs/latest.txt` |
| **Prompts** | **User** | Pre-built reusable prompt templates exposed by the server | `/mcp__sentry__triage_error` |

In practice, **Tools** account for ~90% of day-to-day coding-agent MCP usage.

---

## 3. The Big Tradeoff: MCP Server vs. CLI Tool + Skill

A mistake almost every beginner makes is turning on **15 MCP servers globally**. Here is why pros are super selective about MCPs:

* Every enabled MCP server sends the **JSON schema of every single tool it exposes** into the system prompt on Turn 1.
* A big GitHub or Jira MCP server with 40 tools can burn **10,000–25,000 tokens** *before you even ask a question*!
* Compare that with the `gh` CLI (already on your machine) + a tiny 40-line Skill: **~30 tokens at startup**!

### When to Choose MCP vs. CLI + Skill

| Use a CLI + Skill when… | Use an MCP Server when… |
| :--- | :--- |
| A great CLI already exists (`gh`, `git`, `aws`, `psql`, `stripe`, `docker`) | There is **no CLI** or OAuth/stateful session handling is needed (Figma, Notion, browser automation, internal APIs) |
| You want minimal token overhead (progressive disclosure) | You need strict **typed schemas + permission boundaries** (e.g., exposing *only* a safe read-only SQL query tool instead of full shell access) |
| You're in a terminal-native harness with Bash access | You're in a sandboxed/remote environment without local CLI binaries |

---

## 4. Concrete Example: Building a Minimal TypeScript MCP Server From Scratch

Here is a complete, real MCP server (~40 lines!) using the official `@modelcontextprotocol/sdk` and `zod` that gives any AI agent a `lookup_quiz_stats` tool for our `learnings` repo:

### Step 1: Install dependencies
```bash
npm init -y
npm install @modelcontextprotocol/sdk zod
```

### Step 2: `server.mjs`
```javascript
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import fs from "node:fs";

// 1. Create the MCP server instance
const server = new McpServer({
  name: "learnings-stats",
  version: "1.0.0",
});

// 2. Register a typed Tool (description + Zod input schema + handler)
server.tool(
  "get_module_progress",
  "Returns the question count and status of modules in the learnings manifest.",
  {
    phaseFilter: z.string().optional().describe("Optional substring filter, e.g. 'Phase 1'"),
  },
  async ({ phaseFilter }) => {
    const manifest = JSON.parse(
      fs.readFileSync("/Users/nafiskhan/Developer/learnings/quiz/manifest.json", "utf8")
    );
    const rows = manifest.quizzes.filter(
      (q) => !phaseFilter || q.phase.toLowerCase().includes(phaseFilter.toLowerCase())
    );
    const summary = rows.map((q) => `- ${q.title}: ${q.status} (${q.questionCount} Qs)`).join("\n");

    return {
      content: [{ type: "text", text: summary || "No matching modules found." }],
    };
  }
);

// 3. Connect over stdio (NEVER use console.log; use console.error for debug logs!)
const transport = new StdioServerTransport();
await server.connect(transport);
console.error("learnings-stats MCP server running on stdio");
```

### Step 3: Wire It Into Any Harness (`.mcp.json`)
```json
{
  "mcpServers": {
    "learnings-stats": {
      "command": "node",
      "args": ["/absolute/path/to/server.mjs"],
      "env": {
        "API_TOKEN": "${MY_API_TOKEN}"
      }
    }
  }
}
```

When the harness starts, it spawns `node server.mjs`, calls `tools/list`, discovers `get_module_progress` and its Zod schema, and the LLM can now call it seamlessly!

---

## 5. Recommended Videos & Official Reading

* **Official MCP Specification & Quickstart:** [modelcontextprotocol.io](https://modelcontextprotocol.io/) — Architecture diagram, transports, and official TypeScript & Python server tutorials.
* **Matt Pocock (AI Hero):** *"Get Started With The Model Context Protocol"* & [MCP Server From a Single TypeScript File](https://www.aihero.dev/mcp-server-from-a-single-typescript-file) — Super crisp, no-fluff TS walkthrough. ([Search on YouTube](https://www.youtube.com/results?search_query=Matt+Pocock+Model+Context+Protocol+TypeScript))
* **Anthropic Workshop (Mahesh Murag):** *"Building Agents with Model Context Protocol"* — Official deep dive on designing good MCP tools and avoiding schema bloat. ([Search on YouTube](https://www.youtube.com/results?search_query=Anthropic+Building+Agents+with+Model+Context+Protocol+Mahesh+Murag))

---

## Quiz Yourself
Ready to test your MCP knowledge? **[Open Module 5 Quiz](./quiz.html)** (`open quiz.html`).
