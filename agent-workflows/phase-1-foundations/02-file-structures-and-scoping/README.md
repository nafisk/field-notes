# Module 2: Agent File Structures & Scoping

> **Phase 1 · Foundations** · **[Open Module 2 Quiz](./quiz.html)** *(8 questions)*

---

## 1. The Big Picture: Every Harness Uses a 3-Tier Scope Hierarchy

Whether you use Claude Code, Codex, Cursor, or Antigravity, configuration files almost always resolve in **three layers**, from broadest to most specific:

```text
  Tier 1: USER / GLOBAL (~/)           Applies to ALL your projects on this machine
     │                                 (personal style, preferred package manager, global skills)
     ▼
  Tier 2: PROJECT ROOT (repo/)         Shared with your team in Git
     │                                 (repo architecture, test commands, project skills & hooks)
     ▼
  Tier 3: SUBDIRECTORY (repo/apps/web/) Loaded ONLY when touching files in that folder
                                       (frontend-only or service-specific conventions)
```

**Rule of Precedence:** All matching layers are **merged together**, and when two rules conflict, the **more specific scope wins** (Subdirectory > Local gitignored override > Project > Global).

---

## 2. Where Files Actually Live on Disk (Side-by-Side Map)

| Concept | Claude Code | Codex CLI | Cursor | Cross-Agent Standard |
| :--- | :--- | :--- | :--- | :--- |
| **Always-on repo rules** | `CLAUDE.md` (and `CLAUDE.local.md`) | `AGENTS.md` | `.cursor/rules/*.mdc` (also reads `AGENTS.md`) | `AGENTS.md` |
| **Global user rules** | `~/.claude/CLAUDE.md` | `~/.codex/AGENTS.md` | Cursor Settings → User Rules | `~/.agents/` |
| **Project skills** | `.claude/skills/<name>/SKILL.md` | `.agents/skills/<name>/SKILL.md` | `.cursor/skills/<name>/SKILL.md` | `.agents/skills/<name>/SKILL.md` |
| **Global skills** | `~/.claude/skills/<name>/SKILL.md` | `~/.codex/skills/` or `~/.agents/skills/` | `~/.cursor/skills/` | `~/.agents/skills/<name>/SKILL.md` |
| **Settings & hooks** | `.claude/settings.json` & `~/.claude/settings.json` | `~/.codex/config.toml` | `.cursor/hooks.json` / IDE settings | Harness-specific |
| **Private local overrides** | `.claude/settings.local.json`, `CLAUDE.local.md` | Local config | `.cursor/rules/` (gitignored) | Always `.gitignore`d |
| **Subagent definitions** | `.claude/agents/*.md` | — | `.cursor/agents/` | Harness-specific |
| **MCP server configs** | `.mcp.json` (project) / `~/.claude.json` | `~/.codex/config.toml` | `.cursor/mcp.json` | JSON / TOML |

> **Pro Tip for Cross-Harness Teams:** Keep your canonical repo instructions in `AGENTS.md`, and make `CLAUDE.md` either a symlink (`ln -s AGENTS.md CLAUDE.md`) or a 1-line pointer (`@AGENTS.md` in Claude Code supports `@path` file imports!).

---

## 3. Concrete Example: A Real-World Monorepo Layout

Here is how a clean, production-grade project organizes its agent files on disk:

```text
my-saas-app/
├── AGENTS.md                         # Canonical repo handbook (stack, test cmds, boundaries)
├── CLAUDE.md                         # Imports @AGENTS.md (or symlink to AGENTS.md)
├── CLAUDE.local.md                   # GITIGNORED: your personal sandbox URLs & local preferences
├── .mcp.json                         # Shared project MCP servers (e.g., Postgres read-only)
├── .claude/
│   ├── settings.json                 # Shared team permissions + PostToolUse formatter hook
│   ├── settings.local.json           # GITIGNORED: your personal extra allowlists
│   ├── agents/
│   │   └── security-reviewer.md      # Custom read-only subagent for diff audits
│   └── skills/
│       ├── api-migration/
│       │   ├── SKILL.md              # Only loaded when doing DB/API migrations
│       │   └── scripts/check.sh
│       └── pr-review/
│           └── SKILL.md
├── apps/
│   ├── web/
│   │   └── CLAUDE.md                 # Frontend-only rules (React/Tailwind); NOT loaded for backend work
│   └── api/
│       └── CLAUDE.md                 # Backend-only rules (Go/SQL); NOT loaded for frontend work
└── .gitignore                        # Ignores CLAUDE.local.md & .claude/settings.local.json
```

### Look at Why Subdirectory Rules Are So Powerful
When an agent edits `apps/api/handlers/billing.go`, it loads:
1. `~/.claude/CLAUDE.md` (your global habits)
2. `my-saas-app/CLAUDE.md` (repo-wide rules)
3. `my-saas-app/apps/api/CLAUDE.md` (Go/SQL conventions)

It **never wastes context tokens** reading React/Tailwind rules from `apps/web/CLAUDE.md`!

---

## 4. What Should Be Committed to Git vs. Gitignored?

| Commit to Git (Shared Team Control Plane) | Keep Gitignored / Global (Personal) |
| :--- | :--- |
| `AGENTS.md` / `CLAUDE.md` (architecture, build/test commands) | `CLAUDE.local.md` (your personal scratch notes, local ports) |
| `.claude/settings.json` (shared formatting hooks, safe defaults) | `.claude/settings.local.json` (your personal permission tweaks) |
| Project-specific skills (`.claude/skills/deploy-service/`) | Personal cross-repo skills (`~/.agents/skills/` — e.g., interview prep, personal writing style) |
| `.mcp.json` using `${ENV_VAR}` placeholders (NEVER raw secrets!) | API keys, tokens, `.env` files |

---

## 5. Common Pitfalls

1. **Dumping everything into global `~/.claude/CLAUDE.md`:** If you put Python interview tips, React conventions, and job-search workflows into your global rules file, every single coding session loads irrelevant noise. Put personal *domain* workflows in **skills** or **project folders**, not always-on global rules.
2. **Committing secrets in `.mcp.json` or `settings.json`:** Always reference `${API_KEY}` environment variables rather than hardcoding tokens.
3. **Writing a 600-line `CLAUDE.md`:** Models start ignoring buried bullet points. Keep root rules crisp (build/test commands + non-negotiable invariants) and move specialized checklists into **subdirectory rules** or **skills**.

---

## 6. Recommended Videos & Official Reading

* **Anthropic Docs — Claude Code Memory & Configuration:** [Manage Claude's Memory (`CLAUDE.md` hierarchy)](https://docs.anthropic.com/en/docs/claude-code/memory)
* **Open Standard — `AGENTS.md`:** [agents.md](https://agents.md/) — Simple cross-tool convention for repo-level agent instructions.
* **John Kim (`@JohnKimLife`):** *"How I Use Claude Code – Senior Staff Engineer Tips"* — Practical walkthrough of root vs. hierarchical `CLAUDE.md`, `.claude/` layout, and context hygiene. ([Search on YouTube](https://www.youtube.com/results?search_query=John+Kim+How+I+use+Claude+Code+Senior+Staff+Engineer))

---

## Quiz Yourself
Ready to test your grasp of scoping and file layouts? **[Open Module 2 Quiz](./quiz.html)** (`open quiz.html`).
