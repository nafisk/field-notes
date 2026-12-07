# Module 3: Core Customization Primitives (Rules, Skills, Commands, Hooks & Memory)

> **Phase 1 · Foundations** · **[Open Module 3 Quiz](./quiz.html)** *(10 questions)*

This is the single most important module in Phase 1. Almost every workflow feature you hear about online is one of these **5 primitives**.

---

## 1. Quick Decision Table: Which Primitive Should I Use?

| Primitive | Loaded When? | Enforced By | Best Used For |
| :--- | :--- | :--- | :--- |
| **Rules** (`CLAUDE.md`, `AGENTS.md`, `.cursor/rules`) | Always-on (or when matching a file glob like `*.sql`) | LLM attention (probabilistic) | Repo stack, build/test commands, universal conventions |
| **Skills** (`SKILL.md` + scripts/refs) | **On-demand** (progressive disclosure) or manual `/skill` | LLM decides to read it (or user invokes it) | Repeatable multi-step workflows (TDD, PR review, migrations, interview prep) |
| **Slash Commands** (`/clear`, `/plan`, `/grill-me`) | Only when **you** type `/name` | Harness (built-in) or Prompt expansion (custom) | Session control (`/clear`) or triggering explicit workflows on demand |
| **Hooks** (`PreToolUse`, `PostToolUse`, `Stop`, `SessionStart`) | Automatically on lifecycle events | **Deterministic code** (shell/HTTP) — 100% guaranteed | Auto-formatting, blocking dangerous commands, forcing tests to pass before stopping |
| **Memory** (Context + Repo files + Auto-memory) | Across turns or across sessions | Harness + Git files | Preserving decisions, task checklists, and "never repeat this mistake" lessons |

---

## 2. Primitive #1 — Rules (Always-On & Glob-Scoped)

* **Always-on rules** (`CLAUDE.md`, `AGENTS.md`) are loaded every session. Keep them dense and high-signal:
  ```markdown
  # Project Handbook
  - Stack: Next.js 15, TypeScript strict, Drizzle ORM, Vitest
  - Commands: `pnpm test`, `pnpm typecheck`, `pnpm lint`
  - Never modify files in `drizzle/migrations/` by hand; run `pnpm db:generate`.
  - Always run `pnpm typecheck` before finishing a task.
  ```
* **Path / Glob-scoped rules** (supported in Cursor `.cursor/rules/*.mdc` and Claude Code `.claude/rules/*.md` with `paths:` frontmatter) only load when the agent touches matching files—e.g. `paths: ["**/*.test.ts"]` loads testing conventions *only* when editing tests!

---

## 3. Primitive #2 — Skills (`SKILL.md`) & How Agents Actually Pick Them Up

Based on the open **Agent Skills** standard (`agentskills.io`, supported by Claude Code, Codex, Cursor, and Antigravity), a Skill is a **portable folder**:

```text
.agents/skills/tdd-feature/
├── SKILL.md            # Required: YAML frontmatter + step-by-step playbook
├── scripts/            # Optional: deterministic helper scripts the agent runs
│   └── check-diff.sh
└── references/         # Optional: deep reference docs read only when needed
    └── testing-patterns.md
```

### Concrete `SKILL.md` Example
```markdown
---
name: tdd-feature
description: Enforce strict red-green-refactor test-driven development. Use when implementing a new feature, endpoint, or bug fix that changes runtime behavior. Do NOT use for pure docs or CSS-only tweaks.
---

# TDD Feature Workflow

1. **Red:** Write the smallest failing test for the requested behavior first.
2. **Verify failure:** Run `pnpm test` and confirm the new test fails for the expected reason.
3. **Green:** Write the minimal production code needed to make the test pass.
4. **Refactor:** Clean up duplication while keeping all tests green.
5. **Report:** Summarize test output as evidence before finishing.
```

### How Skills Are Actually Picked Up ("Progressive Disclosure")
This 3-stage loading mechanism is how you can have 40 skills installed without blowing up your context window:

```text
Stage 1 — STARTUP (tiny cost: ~30 tokens per skill)
  Harness scans skill folders, extracts ONLY `name` + `description`,
  and injects a lightweight index into the system prompt.

Stage 2 — MATCHING (runtime)
  User says: "Add rate limiting to POST /login"
  LLM checks the skill index -> sees `tdd-feature` matches ("new feature / endpoint")
  -> LLM calls read_file on `tdd-feature/SKILL.md`!

Stage 3 — DEEP REFERENCES (only if needed)
  Inside SKILL.md, instructions say "See references/testing-patterns.md for mocking Redis."
  LLM reads that file ONLY if the task actually involves Redis.
```

### Why Skills Fail to Trigger (and How to Fix Them)
The **`description`** field is the routing prompt.
* **Bad description:** `"Helps with coding tasks."` *(Too vague—either misfires constantly or gets ignored.)*
* **Good description:** Says **what it does**, **explicit trigger phrases/situations ("Use when...")**, and **negative boundaries ("Do NOT use for...")**.

---

## 4. Primitive #3 — Slash Commands (Built-In vs. Custom)

1. **Built-in Harness Commands** control the tool itself (never sent to the LLM as chat):
   * `/clear` — Reset context window to 0 (use between every distinct task).
   * `/compact` — Ask the harness to summarize history into a tight checkpoint when mid-task.
   * `/plan` (or `Shift+Tab`) — Toggle read-only Plan Mode.
   * `/model` — Switch models mid-session (e.g., heavy reasoning model for planning, fast model for simple edits).
   * `/init` — Auto-draft a starter `CLAUDE.md`.
2. **Custom Slash Commands** are saved prompt templates in Markdown (`.claude/commands/review.md` or user-invoked skills).
   * Typing `/review src/auth.ts` expands the Markdown file into your prompt (replacing `$ARGUMENTS` with `src/auth.ts`).
   * **Modern convergence:** In Claude Code and newer harnesses, **custom slash commands and skills have merged**—every skill can be auto-picked by the LLM *or* explicitly forced by you with `/skill-name` (and plugins namespace them as `/plugin-name:skill-name`).

---

## 5. Primitive #4 — Hooks (Deterministic Guardrails)

**Golden Rule:** If something **must happen 100% of the time** (formatting, blocking `rm -rf`, running typecheck), **don't beg the LLM in `CLAUDE.md`—use a Hook.**

Hooks are shell commands (or HTTP endpoints) configured in `.claude/settings.json` that the harness executes automatically at lifecycle checkpoints:

| Hook Event | Fires When | Can Block Action? | Classic Use Case |
| :--- | :--- | :--- | :--- |
| `SessionStart` | Session starts, resumes, or clears | No | Inject live git status, check env prerequisites |
| `PreToolUse` | **Before** a tool runs (`Bash`, `Edit`, `Write`) | **Yes** (exit code `2`) | Block `rm -rf`, `git push --force`, or edits to `.env` / lockfiles |
| `PostToolUse` | **After** a tool succeeds | No | Auto-run `prettier` / `eslint` on the edited file immediately |
| `Stop` | Agent tries to finish its turn | **Yes** (exit code `2`) | Run tests; if failing, exit `2` with stderr to force agent to fix them! |

### Concrete Hook Config Example (`.claude/settings.json`)
```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "jq -r '.tool_input.command' | grep -qE 'rm -rf|git push.*--force' && { echo 'Blocked destructive command' >&2; exit 2; } || exit 0"
          }
        ]
      }
    ],
    "PostToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [
          {
            "type": "command",
            "command": "npx prettier --write \"$CLAUDE_FILE_PATH\" 2>/dev/null || true"
          }
        ]
      }
    ]
  }
}
```
Notice the protocol: **Exit `0`** = allow/ok; **Exit `2`** = block the action and feed `stderr` straight back to the LLM so it understands why it was stopped!

---

## 6. Primitive #5 — Memory (The 3 Layers)

LLMs don't have native long-term memory across sessions, so pros explicitly engineer **3 layers**:

1. **Short-Term RAM (Context Window):** Treat as disposable. Run `/clear` between tasks; use `/compact` or a `/handoff` markdown summary when a single task gets long.
2. **Repo-Backed Memory (Files in Git):**
   * **Compounding rules (`CLAUDE.md` / `AGENTS.md`):** Whenever the agent repeats a mistake, say *"Add a 1-line rule to `CLAUDE.md` so you never do that again."* (Boris Cherny & Compound Engineering pattern.)
   * **Externalized task state (`spec.md`, `todo.md`, `.planning/`, `beads`):** Write progress to disk so a fresh session can resume at Step 4 of 7 without needing the previous chat's tokens.
3. **Cross-Session / Auto-Memory:** Stored outside the repo (e.g., `~/.claude/projects/<repo>/memory/` or tools like `claude-mem`). Remembers personal habits and past fixes across sessions without cluttering team Git history.

---

## 7. Recommended Videos & Official Reading

* **Agent Skills Open Standard:** [agentskills.io](https://agentskills.io/) — Full specification for `SKILL.md`, frontmatter, scripts, and progressive disclosure.
* **Anthropic Docs — Claude Code Hooks:** [Hooks Reference](https://docs.anthropic.com/en/docs/claude-code/hooks) — Official lifecycle events, JSON stdin schema, and exit code `2` blocking.
* **Matt Pocock:** *"Skills for Real Engineers"* / `/grill-me` walkthroughs — Real-world examples of tight, composable Markdown skills. ([Search on YouTube](https://www.youtube.com/results?search_query=Matt+Pocock+Claude+Code+skills+grill-me))
* **Kieran Klaassen (Every):** *"Compound Engineering"* — How turning mistakes into durable repo memory compounds agent quality over time. ([Search on YouTube](https://www.youtube.com/results?search_query=Kieran+Klaassen+Compound+Engineering))

---

## Quiz Yourself
Test your mastery of all 5 primitives: **[Open Module 3 Quiz](./quiz.html)** (`open quiz.html`).
