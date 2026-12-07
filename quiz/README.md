# Quiz Engine

Zero-dependency Quizlet-style HTML quiz runner that automatically reads module `quiz.json` files from anywhere in this repository.

## Quick Start

```bash
# Instant (no server needed — works via file://)
open quiz/index.html
```

Or run a local static server to fetch `quiz.json` files live:
```bash
python3 -m http.server 8000
# Open http://localhost:8000/quiz/
```

## Syncing After Editing a `quiz.json`

Whenever you add a new module or edit a `quiz.json`, run:
```bash
node scripts/sync-quizzes.mjs
```

This scans all `**/quiz.json` files in the repo, validates their structure, and updates `quiz/manifest.json` + `quiz/quizzes.bundle.js`.
