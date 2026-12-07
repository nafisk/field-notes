# Shared Quiz Engine

Zero-dependency Quizlet-style quiz engine (`engine.js` + `style.css`) shared across every module's local `quiz.html` as well as the all-modules dashboard (`quiz/index.html`).

## How It Works

* **Inside each module folder:** Open `<module>/quiz.html` directly (`open .../quiz.html`) to jump straight into that module's quiz without leaving the folder.
* **All-modules overview:** Open `quiz/index.html` to browse all modules and best scores in one place.

## Syncing After Editing a `quiz.json`

Whenever you add a new module or edit a `quiz.json`, run:
```bash
node scripts/sync-quizzes.mjs
```

This validates every `**/quiz.json` in the repo, writes a fresh `<module>/quiz.html` right inside each module folder, and updates `quiz/manifest.json` + `quiz/quizzes.bundle.js`.
