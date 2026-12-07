# Learnings

A personal, Git-tracked learning workspace combining structured notes, runnable examples, and a zero-build Quizlet-style HTML quiz app.

## Repository Structure

```text
learnings/
├── agent-workflows/                  # Track 1: AI Agent Workflows (Phase 1 & Phase 2)
│   ├── README.md                     # Full syllabus & progress tracker
│   ├── phase-1-foundations/
│   │   ├── 01-harnesses-and-agent-loop/
│   │   │   ├── README.md             # Lesson notes, examples, video links
│   │   │   └── quiz.json             # Module quiz data
│   │   ├── 02-file-structures-and-scoping/
│   │   ├── 03-rules-skills-commands-hooks-memory/
│   │   ├── 04-plugins-packaging-and-domains/
│   │   ├── 05-mcp-servers/
│   │   └── 06-chaining-parallelism-and-orchestration/
│   └── phase-2-build-your-own/
│       ├── 07-famous-repos-teardown/
│       ├── 08-personal-workflow-architecture/
│       └── 09-scaffold-and-verify/
├── quiz/                             # Reusable Quizlet-style HTML quiz engine
│   ├── index.html                    # Open directly in any browser (no server required)
│   ├── schema.json                   # JSON schema for module quiz.json files
│   ├── manifest.json                 # Auto-generated index of all quizzes
│   └── quizzes.bundle.js             # Auto-generated bundle so file:// works without CORS issues
└── scripts/
    └── sync-quizzes.mjs              # Scans all **/quiz.json files & refreshes quiz index
```

## Taking a Quiz

**Option 1 — Instant (Double-Click / macOS `open`):**
```bash
open quiz/index.html
```
Works directly from `file://` using the auto-generated `quiz/quizzes.bundle.js` (or drag/drop any `quiz.json` file directly into the page).

**Option 2 — Local Server (Live JSON Fetching):**
```bash
python3 -m http.server 8000
# Visit http://localhost:8000/quiz/
```

## Adding or Updating a Module Quiz

1. Edit or add a `quiz.json` inside any module folder (following `quiz/schema.json`).
2. Run the sync script so the quiz app picks it up automatically:
   ```bash
   node scripts/sync-quizzes.mjs
   ```
3. Commit both the `quiz.json` and the updated `quiz/manifest.json` + `quiz/quizzes.bundle.js`.
