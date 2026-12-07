# Module 1: Harnesses, Context Windows & The Agent Loop

> **Phase 1 · Foundations** · **[Open Module 1 Quiz](./quiz.html)** *(8 questions)*

---

## 1. The Core Mental Model: Model vs. Harness vs. Control Plane

Most confusion about AI coding workflows comes from mixing up **three different layers**:

```text
┌────────────────────────────────────────────────────────────────────┐
│  3. CONTROL PLANE / META-HARNESS (optional)                        │
│     e.g., T3 Code, Gas Town, Firstmate                             │
│     Manages multiple threads, git worktrees, providers, approvals  │
└───────────────────────────────┬────────────────────────────────────┘
                                │ drives one or more harnesses
┌───────────────────────────────▼────────────────────────────────────┐
│  2. HARNESS (the coding agent app / CLI)                           │
│     e.g., Claude Code, Codex CLI, Cursor, Antigravity, Pi          │
│     Runs the tool loop, loads rules/skills, enforces hooks/sandbox │
└───────────────────────────────┬────────────────────────────────────┘
                                │ sends prompts + tool schemas over HTTP
┌───────────────────────────────▼────────────────────────────────────┐
│  1. LLM (the foundation model)                                     │
│     e.g., Claude Opus/Sonnet, GPT-5/Codex, Gemini                  │
│     Stateless next-token predictor — NO disk, NO shell, NO memory  │
└────────────────────────────────────────────────────────────────────┘
```

### Why This Distinction Matters
* **The LLM** cannot read files, run tests, or remember yesterday's chat. Every single API call is **stateless**: you send the entire conversation + tool definitions in, and get a text response (or a structured *request* to run a tool) back.
* **The Harness** is the software loop wrapped around the LLM. Two engineers using the *exact same model* get wildly different results depending on the harness—because the harness decides:
  * Which tools exist (`read_file`, `edit_file`, `bash`, `grep`, `glob`).
  * Which rules and skill summaries are injected into the system prompt.
  * Whether edits are sandboxed or require approval.
  * When to compact history or spawn subagents.
* **A Control Plane (Meta-Harness)** like **T3 Code** sits *above* individual harnesses so you can run Claude Code, Codex, and Antigravity side-by-side, isolate each thread in its own Git worktree, and switch models without lock-in.

---

## 2. How the Core Agent Loop Actually Works

An "agent" is not a special kind of neural network—it is literally a **`while` loop** around an LLM:

```text
  1. Harness builds request:
     [System Prompt + Rules + Skill Index + Tool Schemas + Chat History + Your Message]
                    │
                    ▼
  2. LLM responds with EITHER:
     ├── Plain text final answer  ──► Loop ends, shown to user
     └── Tool Call JSON           ──► e.g. { tool: "bash", cmd: "npm test" }
                    │
                    ▼
  3. Harness checks permissions / PreToolUse hooks
     └── Runs tool on your machine, captures stdout/stderr
                    │
                    ▼
  4. Harness runs PostToolUse hooks & appends Tool Result to Chat History
                    │
                    └──────────────────► Loop back to Step 1
```

Notice what happens on **every turn of the loop**: the harness re-sends the **entire accumulated history** (every file read, every terminal output, every failed stack trace) back to the LLM.

---

## 3. Context Windows, Token Budgets & "Context Rot"

Think of the **context window** as the agent's **working RAM** (measured in tokens, where ~1 token ≈ 3/4 of an English word).

| What Eats Your Context Window | Typical Size | Why It Hurts If Unmanaged |
| :--- | :--- | :--- |
| System prompt + built-in tool schemas | 10k – 25k tokens | Fixed baseline overhead |
| MCP server tool schemas (if 10+ servers loaded) | 15k – 60k+ tokens | Silently burns budget before you even say "hi" |
| Always-on rules (`CLAUDE.md` / `AGENTS.md`) | 0.5k – 5k tokens | Bloated rules get ignored when too long |
| File reads & terminal outputs | 5k – 100k+ tokens | Huge logs/diffs flood attention fast |
| Conversation turns & dead-end debugging | Grows every turn | Stale failed attempts confuse later reasoning |

### The "Smart Zone" vs. The "Dumb Zone"
Popularized by Dex Horthy (*HumanLayer*) and Matt Pocock: even if a model advertises a **200k–1M token window**, its actual coding precision degrades well before the limit—often around **40%–60% full** (or ~80k–120k tokens of noisy mixed context).

```text
  0% ────────────────── 40% ────────────────── 70% ──────────────── 100%
  │      SMART ZONE      │    DEGRADING ZONE    │      DUMB ZONE      │
  │ Sharp, follows rules │ Starts skipping steps│ Hallucinates, loops │
```

**Why?** Attention gets diluted by contradictory old error messages, half-edited files, and abandoned plans. This single physical constraint explains **almost every famous AI workflow**:
* Why **Boris Cherny** and **John Kim** run `/clear` aggressively between tasks.
* Why **Geoffrey Huntley's Ralph Loop** starts a brand-new context window for every single task.
* Why **Skills** load only a 1-line description at startup instead of dumping all playbooks upfront.
* Why **Subagents** do noisy repo exploration in a throwaway context window and return only a short summary.

---

## 4. Concrete Example: Same Prompt, Bad Context vs. Clean Context

**Bad (bloated single session):**
1. You debug a CSS issue (30k tokens of DOM logs).
2. In the *same* chat, you ask it to refactor auth middleware (reads 12 files = +50k tokens).
3. Then you ask it to write unit tests. Now at 140k tokens, the model forgets your `CLAUDE.md` rule to use `vitest` and starts writing `jest` syntax.

**Good (clean-context workflow):**
1. Finish CSS fix → commit → run `/clear`.
2. New clean session: plan auth refactor → save `plan.md` → `/clear`.
3. New clean session: *"Implement `plan.md` using TDD"* → stays under ~40k tokens the whole time.

---

## 5. Harness Landscape at a Glance

| Tool | Category | Signature Strength |
| :--- | :--- | :--- |
| **Claude Code** | Terminal CLI harness | Deep tool loop, `CLAUDE.md`, Skills, Hooks, Plugins, Subagents |
| **OpenAI Codex CLI** | Terminal CLI harness | `AGENTS.md`, sandboxed execution, fast repo edits |
| **Cursor** | AI-native IDE harness | Tight inline editor UX, `.cursor/rules`, tab autocomplete + background agents |
| **Antigravity** | Agentic harness | Built-in `SKILL.md` support, subagents, artifacts, workflow runner |
| **Pi (`earendil-works/pi`)** | Minimalist open-source harness | Lightweight, hackable TUI + extensible agent loop (Armin Ronacher) |
| **T3 Code (`pingdotgg/t3code`)** | Meta-harness / Control plane | Orchestrates Claude Code, Codex, Antigravity, etc. with built-in Git worktrees |

---

## 6. Recommended Videos & Reading

* **Dex Horthy (AI Engineer World's Fair):** *"No Vibes Allowed: Solving Hard Problems in Complex Codebases"* — Best talk on context rot, the smart zone, and intentional compaction. ([Search on YouTube](https://www.youtube.com/results?search_query=Dex+Horthy+No+Vibes+Allowed+AI+Engineer))
* **Boris Cherny on The Pragmatic Engineer / YC Light Cone:** *"Building Claude Code"* — Inside look at how a coding harness is designed and why simple loops beat complex chains. ([Search on YouTube](https://www.youtube.com/results?search_query=Boris+Cherny+Building+Claude+Code))
* **Anthropic Engineering Blog:** [Building Effective Agents](https://www.anthropic.com/research/building-effective-agents) — Canonical reference on the augmented LLM loop and when to keep things simple.

---

## Quiz Yourself
Ready to lock this in? **[Open Module 1 Quiz](./quiz.html)** (`open quiz.html`).
