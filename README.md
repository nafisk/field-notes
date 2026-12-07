# Learnings

A personal, Git-tracked learning workspace combining structured notes, runnable examples, and a zero-build Quizlet-style HTML quiz right inside every module folder.

## Repository Structure

```text
learnings/
├── agent-workflows/                  # Track 1: AI Agent Workflows (Phase 1 & Phase 2)
│   ├── README.md                     # Full syllabus & progress tracker
│   ├── phase-1-foundations/
│   │   ├── 01-harnesses-and-agent-loop/
│   │   │   ├── README.md             # Lesson notes, examples, video links
│   │   │   ├── quiz.json             # Module quiz data (source of truth)
│   │   │   └── quiz.html             # Open directly to quiz THIS module!
│   │   ├── 02-file-structures-and-scoping/
│   │   ├── 03-rules-skills-commands-hooks-memory/
│   │   ├── 04-plugins-packaging-and-domains/
│   │   ├── 05-mcp-servers/
│   │   └── 06-chaining-parallelism-and-orchestration/
│   └── phase-2-build-your-own/
│       ├── 07-famous-repos-teardown/
│       ├── 08-personal-workflow-architecture/
│       └── 09-scaffold-and-verify/
├── quiz/                             # Shared Quiz Studio engine (zero duplication)
│   ├── index.html                    # Optional "All Modules" dashboard
│   ├── engine.js                     # Shared Quizlet-style UI logic
│   ├── style.css                     # Shared light/dark styles
│   ├── schema.json                   # JSON schema for module quiz.json files
│   ├── manifest.json                 # Auto-generated index of all quizzes
│   └── quizzes.bundle.js             # Auto-generated bundle for file:// dashboard
└── scripts/
    └── sync-quizzes.mjs              # Scans all **/quiz.json & generates local quiz.html + index
```

## Taking a Quiz

Every module folder has its own `quiz.html` right next to `README.md`—just open it directly in your browser (no server needed):
```bash
open agent-workflows/phase-1-foundations/01-harnesses-and-agent-loop/quiz.html
```

Or open the all-modules dashboard to see every track and best score in one place:
```bash
open quiz/index.html
```

## Adding or Updating a Module Quiz

1. Edit or add a `quiz.json` inside any module folder (following `quiz/schema.json`).
2. Run the sync script to generate/refresh that folder's `quiz.html` and the dashboard index:
   ```bash
   node scripts/sync-quizzes.mjs
   ```
3. Commit the changes.
