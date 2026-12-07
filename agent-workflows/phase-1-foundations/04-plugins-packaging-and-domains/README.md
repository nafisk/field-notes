# Module 4: Plugins, Packaging & Domain Separation

> **Phase 1 · Foundations** · **[Open Module 4 Quiz](./quiz.html)** *(8 questions)*

---

## 1. What Is a Plugin (vs. a Single Skill)?

A **Skill** is a single playbook (`SKILL.md`). A **Plugin** is a **versioned, installable bundle** that packages *all* the primitives together so one install gives you a complete workflow:

```text
my-coding-plugin/
├── .claude-plugin/
│   └── plugin.json           # Manifest: name, version, description
├── skills/                   # Multiple SKILL.md playbooks (namespaced as /my-coding:tdd)
│   ├── grill-me/SKILL.md
│   └── tdd/SKILL.md
├── agents/                   # Reusable subagent definitions (e.g., diff-reviewer.md)
│   └── diff-reviewer.md
├── hooks/                    # Lifecycle hooks (referencing ${CLAUDE_PLUGIN_ROOT})
│   ├── hooks.json
│   └── format.sh
└── .mcp.json                 # Optional MCP servers bundled with the plugin
```

### Key Superpowers of Plugins
1. **Namespacing prevents collisions:** If you install two plugins that both have a `review` skill, Claude Code namespaces them as `/coding:review` and `/interview:review` so they never overwrite each other.
2. **Portable paths (`${CLAUDE_PLUGIN_ROOT}`):** Hooks and scripts inside a plugin use `${CLAUDE_PLUGIN_ROOT}/hooks/format.sh` so they work regardless of where the harness caches the plugin on disk.
3. **One-command sharing:** Teams or individuals can host multiple plugins in a single GitHub repo using a `.claude-plugin/marketplace.json` catalog.

---

## 2. Distribution Models & How Updates Work (Do Plugins Auto-Update?)

This is one of the most common questions when building your own setup: **"If I install someone else's plugin or my own, does it auto-update behind my back, or stay pinned?"**

It depends on **which distribution method** you pick:

| Distribution Method | Example Command | Editable Locally? | How Updates Work | Best For |
| :--- | :--- | :--- | :--- | :--- |
| **1. Managed Marketplace Plugin** | `claude plugin install mattpocock-skills@claude-plugins-official` | **No** (cached read-only) | Tracks marketplace catalog; can auto-update on sync (or be manually updated/pinned depending on marketplace & settings) | Stable 3rd-party packs you want maintained upstream without touching the files |
| **2. Copy-In CLI (`skills.sh`)** | `npx skills add mattpocock/skills` | **Yes** (copies into `.agents/skills/`) | **Does NOT auto-update**—files are copied into your repo under Git; you pull updates only when you re-run the CLI | Forking/customizing skills per project with full Git diff visibility |
| **3. Your Own Git Repo + Symlinks** | `ln -s ~/my-workflows/coding ~/.claude/skills/...` | **Yes** (instant live edits) | **You control it via `git pull`**—edit once, every harness pointing to that symlink updates immediately | Your personal cross-harness workflow repo (Claude Code + Codex + Cursor + Antigravity) |
| **4. Project-Local Folder** | `.claude/skills/` or `.agents/skills/` inside the repo | **Yes** (versioned with the project) | Lives in the project's Git history; updates via normal PRs | Domain-specific or repo-specific skills that only belong in that workspace |

> **Security & Stability Note:** Managed auto-updating plugins are convenient, **but** an upstream push can change prompts or hook scripts automatically. For anything with **Hooks** or **MCP servers** (which execute real code on your machine), either pin versions, audit updates, or vendor editable copies into your own repo!

---

## 3. Concrete Example: A Personal Marketplace With Separate Domain Packs

You mentioned wanting **interview skills** separated from **coding skills** so they don't bleed into each other. Here are the **two cleanest ways** to achieve strict domain separation:

### Strategy A: Workspace-Scoped Folders (Simplest, Zero Leakage)
Keep unrelated domains in their own top-level directories, with domain-specific skills stored **inside that workspace**:

```text
~/Developer/
├── interview-prep/                 # <-- Open your agent HERE for interview practice
│   ├── AGENTS.md                   # Interview coaching persona & rubric
│   └── .agents/skills/
│       ├── system-design-mock/SKILL.md
│       ├── dsa-hint-coach/SKILL.md
│       └── behavioral-star/SKILL.md
│
├── my-web-app/                     # <-- Open your agent HERE for software engineering
│   ├── AGENTS.md                   # Repo stack, tests, architecture
│   └── .agents/skills/
│       └── db-migration/SKILL.md
│
└── ~/.agents/skills/               # <-- ONLY tiny universal skills (e.g., grill-me, handoff)
```

**Why this works so well:** When you're coding in `my-web-app/`, the harness **never even sees** `dsa-hint-coach` or `behavioral-star`. Zero context clutter, zero misfires!

### Strategy B: Personal Multi-Plugin Repo (Enable Per-Project)
Host all your personal packs in **one** private GitHub repo (`my-ai-workflows`) organized as **separate plugins** via `.claude-plugin/marketplace.json`:

```text
my-ai-workflows/
├── .claude-plugin/
│   └── marketplace.json            # Lists 3 separate installable plugins
└── plugins/
    ├── coding-core/                # Install globally or in coding repos
    │   ├── .claude-plugin/plugin.json
    │   ├── skills/
    │   │   ├── grill-me/SKILL.md
    │   │   ├── tdd/SKILL.md
    │   │   └── review/SKILL.md
    │   └── hooks/hooks.json
    ├── interview-kit/              # Enable ONLY in ~/Developer/interview-prep
    │   ├── .claude-plugin/plugin.json
    │   └── skills/
    │       ├── system-design-mock/SKILL.md
    │       └── dsa-coach/SKILL.md
    └── career-ops/                 # Enable ONLY in ~/Developer/job-search-ops
        ├── .claude-plugin/plugin.json
        └── skills/
            └── resume-tailor/SKILL.md
```

Sample `.claude-plugin/marketplace.json`:
```json
{
  "name": "my-workflows",
  "owner": { "name": "nafisk" },
  "plugins": [
    { "name": "coding-core",   "source": "./plugins/coding-core" },
    { "name": "interview-kit", "source": "./plugins/interview-kit" },
    { "name": "career-ops",    "source": "./plugins/career-ops" }
  ]
}
```
In Claude Code, you can install a plugin at **project scope** (`--scope project` or enabled in that project's `.claude/settings.json`), so `interview-kit` activates **only** inside your interview folder while all your skills stay versioned cleanly in one private repo!

---

## 4. Recommended Videos & Official Reading

* **Anthropic Docs — Claude Code Plugins & Marketplaces:** [Discover and Create Plugins](https://docs.anthropic.com/en/docs/claude-code/plugins) — Official guide to `.claude-plugin/plugin.json`, `marketplace.json`, scoping, and updates.
* **skills.sh Ecosystem:** [skills.sh](https://skills.sh/) — Cross-agent CLI for installing open-standard `SKILL.md` packs across Claude Code, Cursor, Codex, and more.
* **Matt Pocock:** *"Managing Skills Across Projects (Plugins vs. Local `.agents/`)"* — Practical comparison of read-only plugins vs. editable repo-local skills. ([Search on YouTube](https://www.youtube.com/results?search_query=Matt+Pocock+Claude+Code+plugin+skills+npx+skills))

---

## Quiz Yourself
Ready to check your understanding of plugins, updates, and domain separation? **[Open Module 4 Quiz](./quiz.html)** (`open quiz.html`).
