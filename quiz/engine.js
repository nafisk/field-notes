/**
 * Shared Quizlet-style engine used by both:
 *  - Per-module <module>/quiz.html (single-module mode, launches straight into that module's quiz)
 *  - Root quiz/index.html (dashboard mode, shows all modules across the repo)
 */
(function () {
  const STORAGE_KEY = "learnings_quiz_best_scores_v1";
  const THEME_KEY = "learnings_quiz_theme_v1";

  const isSingleModule = Boolean(window.__SINGLE_MODULE_QUIZ__);
  const allModulesHref = window.__ALL_MODULES_HREF__ || "./index.html";

  const state = {
    quizzes: [],
    view: isSingleModule ? "quiz" : "home", // "home" | "quiz" | "summary" | "empty"
    activeQuiz: null,
    questions: [],
    currentIndex: 0,
    selectedOption: null,
    answers: []
  };

  const app = document.getElementById("app");
  const subtitle = document.getElementById("subtitle");
  const themeBtn = document.getElementById("theme-btn");
  const homeBtn = document.getElementById("home-btn");
  const fileInput = document.getElementById("file-input");

  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = saved || (prefersDark ? "dark" : "light");
    document.documentElement.setAttribute("data-theme", theme);
    updateThemeBtn(theme);
  }

  function updateThemeBtn(theme) {
    if (themeBtn) {
      themeBtn.textContent = theme === "dark" ? "Light Mode" : "Dark Mode";
    }
  }

  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme");
      const next = cur === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem(THEME_KEY, next);
      updateThemeBtn(next);
    });
  }

  if (homeBtn && !isSingleModule) {
    homeBtn.addEventListener("click", () => {
      state.view = "home";
      render();
    });
  }

  if (fileInput) {
    fileInput.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        if (!Array.isArray(data.questions) || data.questions.length === 0) {
          alert("This JSON file has no questions yet.");
          return;
        }
        startQuiz(data);
      } catch (err) {
        alert("Could not parse quiz JSON: " + err.message);
      }
      e.target.value = "";
    });
  }

  function getBestScores() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function saveBestScore(quizId, correct, total) {
    const pct = Math.round((correct / total) * 100);
    const scores = getBestScores();
    if (!scores[quizId] || pct > scores[quizId].pct) {
      scores[quizId] = { pct, correct, total };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(scores));
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function init() {
    initTheme();

    if (isSingleModule) {
      let quiz = window.__SINGLE_MODULE_QUIZ__;
      // When served via http(s), try fetching local ./quiz.json live first
      if (window.location.protocol.startsWith("http")) {
        try {
          const res = await fetch("./quiz.json", { cache: "no-store" });
          if (res.ok) quiz = await res.json();
        } catch {
          // Fall back to embedded __SINGLE_MODULE_QUIZ__
        }
      }
      state.activeQuiz = quiz;
      if (Array.isArray(quiz.questions) && quiz.questions.length > 0) {
        startQuiz(quiz);
      } else {
        state.view = "empty";
        render();
      }
      return;
    }

    // Dashboard mode: load all quizzes
    if (window.location.protocol.startsWith("http")) {
      try {
        const res = await fetch("./manifest.json", { cache: "no-store" });
        if (res.ok) {
          const manifest = await res.json();
          const loaded = await Promise.all(
            manifest.quizzes.map(async (item) => {
              const qRes = await fetch(item.sourcePath, { cache: "no-store" });
              return qRes.ok ? qRes.json() : null;
            })
          );
          state.quizzes = loaded.filter(Boolean);
          render();
          return;
        }
      } catch {
        // Fall through to bundled quizzes
      }
    }

    if (Array.isArray(window.__LEARNINGS_QUIZZES__)) {
      state.quizzes = window.__LEARNINGS_QUIZZES__;
    }
    render();
  }

  function startQuiz(quiz, subsetQuestions = null) {
    state.activeQuiz = quiz;
    state.questions = subsetQuestions ? [...subsetQuestions] : [...quiz.questions];
    state.currentIndex = 0;
    state.selectedOption = null;
    state.answers = [];
    state.view = "quiz";
    render();
  }

  function selectOption(index) {
    if (state.selectedOption !== null) return;
    const q = state.questions[state.currentIndex];
    state.selectedOption = index;
    state.answers.push({
      question: q,
      selectedIndex: index,
      isCorrect: index === q.correctIndex
    });
    render();
  }

  function nextQuestion() {
    if (state.selectedOption === null) return;
    if (state.currentIndex + 1 < state.questions.length) {
      state.currentIndex += 1;
      state.selectedOption = null;
      render();
    } else {
      const correct = state.answers.filter((a) => a.isCorrect).length;
      if (state.questions.length === state.activeQuiz.questions.length) {
        saveBestScore(state.activeQuiz.id, correct, state.questions.length);
      }
      state.view = "summary";
      render();
    }
  }

  function renderEmpty() {
    const quiz = state.activeQuiz;
    if (subtitle) subtitle.textContent = `${quiz.topic} · ${quiz.phase}`;
    app.innerHTML = `
      <div class="quiz-shell">
        <div class="quiz-top">
          <a class="btn-link" href="${escapeHtml(allModulesHref)}">← All Modules</a>
          <span class="pill">Coming Soon</span>
        </div>
        <h2 class="question-text">${escapeHtml(quiz.title)}</h2>
        <p style="color:var(--muted); margin-top:0;">${escapeHtml(quiz.description || "Questions for this module haven't been added yet.")}</p>
        <p style="font-size:13px; color:var(--muted);">
          When you're ready, add questions to <code>quiz.json</code> in this folder and run <code>node scripts/sync-quizzes.mjs</code>.
        </p>
      </div>
    `;
  }

  function renderHome() {
    if (subtitle) subtitle.textContent = "Select a module to test yourself, or load any quiz.json";
    if (!state.quizzes.length) {
      app.innerHTML = `<div class="quiz-shell"><p>No quizzes found. Run <code>node scripts/sync-quizzes.mjs</code> or click <strong>Load JSON</strong> above.</p></div>`;
      return;
    }

    const bestScores = getBestScores();
    const grouped = new Map();
    for (const q of state.quizzes) {
      const key = `${q.topic} — ${q.phase}`;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(q);
    }

    let html = "";
    for (const [groupName, items] of grouped.entries()) {
      html += `<div class="section-title">${escapeHtml(groupName)}</div><div class="grid">`;
      for (const quiz of items) {
        const count = quiz.questions.length;
        const playable = count > 0;
        const best = bestScores[quiz.id];
        const statusLabel = quiz.status === "ready" ? "Ready" : quiz.status === "draft" ? "Sample" : "Coming Soon";
        const statusClass = quiz.status === "ready" ? "ready" : quiz.status === "draft" ? "draft" : "";

        html += `
          <div class="module-card ${playable ? "playable" : "disabled"}" ${playable ? `data-quiz-id="${escapeHtml(quiz.id)}"` : ""}>
            <div>
              <div class="module-meta">
                <span class="pill ${statusClass}">${statusLabel}</span>
                ${best ? `<span class="pill score">Best: ${best.pct}%</span>` : ""}
              </div>
              <h3>${escapeHtml(quiz.title)}</h3>
              <p>${escapeHtml(quiz.description || "")}</p>
            </div>
            <div class="module-footer">
              <span>${count} question${count === 1 ? "" : "s"}</span>
              <span>${playable ? "Start Quiz →" : "Not added yet"}</span>
            </div>
          </div>
        `;
      }
      html += `</div>`;
    }

    app.innerHTML = html;
    app.querySelectorAll(".module-card.playable").forEach((el) => {
      el.addEventListener("click", () => {
        const id = el.getAttribute("data-quiz-id");
        const quiz = state.quizzes.find((q) => q.id === id);
        if (quiz) startQuiz(quiz);
      });
    });
  }

  function renderQuiz() {
    const quiz = state.activeQuiz;
    const q = state.questions[state.currentIndex];
    const total = state.questions.length;
    const num = state.currentIndex + 1;
    const correctSoFar = state.answers.filter((a) => a.isCorrect).length;
    const progress = ((state.selectedOption !== null ? num : num - 1) / total) * 100;

    if (subtitle) subtitle.textContent = quiz.title;

    const backControl = isSingleModule
      ? `<a class="btn-link" href="${escapeHtml(allModulesHref)}">← All Modules</a>`
      : `<button type="button" id="back-home">← Modules</button>`;

    const optionsHtml = q.options
      .map((opt, idx) => {
        let cls = "option-btn";
        if (state.selectedOption !== null) {
          if (idx === q.correctIndex) cls += " correct";
          else if (idx === state.selectedOption) cls += " wrong";
        }
        return `
          <button type="button" class="${cls}" data-opt="${idx}" ${state.selectedOption !== null ? "disabled" : ""}>
            <span class="option-key">${idx + 1}</span>
            <span>${escapeHtml(opt)}</span>
          </button>
        `;
      })
      .join("");

    const answered = state.selectedOption !== null;
    const isRight = answered && state.selectedOption === q.correctIndex;

    app.innerHTML = `
      <div class="quiz-shell">
        <div class="quiz-top">
          ${backControl}
          <div style="display:flex; gap:8px; align-items:center;">
            <span class="pill">Question ${num} / ${total}</span>
            <span class="pill score">Score: ${correctSoFar}</span>
          </div>
        </div>

        <div class="progress-track">
          <div class="progress-fill" style="width:${progress}%"></div>
        </div>

        <h2 class="question-text">${escapeHtml(q.question)}</h2>
        ${q.code ? `<pre class="code-block">${escapeHtml(q.code)}</pre>` : ""}

        <div class="options">${optionsHtml}</div>

        ${
          answered
            ? `<div class="feedback ${isRight ? "correct" : "wrong"}">
                <strong>${isRight ? "Correct!" : "Not quite."}</strong>
                ${escapeHtml(q.explanation)}
              </div>`
            : ""
        }

        <div class="quiz-actions">
          <span class="kbd-hint">${answered ? "Press Enter for next" : "Press 1–" + q.options.length + " to answer"}</span>
          <button type="button" class="primary" id="next-btn" ${answered ? "" : "disabled"}>
            ${num === total ? "Finish Quiz" : "Next Question →"}
          </button>
        </div>
      </div>
    `;

    const backBtn = document.getElementById("back-home");
    if (backBtn) {
      backBtn.addEventListener("click", () => {
        state.view = "home";
        render();
      });
    }

    app.querySelectorAll(".option-btn").forEach((btn) => {
      btn.addEventListener("click", () => selectOption(Number(btn.getAttribute("data-opt"))));
    });

    document.getElementById("next-btn").addEventListener("click", nextQuestion);
  }

  function renderSummary() {
    const quiz = state.activeQuiz;
    const total = state.answers.length;
    const correct = state.answers.filter((a) => a.isCorrect).length;
    const pct = Math.round((correct / total) * 100);
    const missed = state.answers.filter((a) => !a.isCorrect);

    if (subtitle) subtitle.textContent = `${quiz.title} — Results`;

    const backControl = isSingleModule
      ? `<a class="btn-link" href="${escapeHtml(allModulesHref)}">← All Modules</a>`
      : `<button type="button" id="summary-home">← All Modules</button>`;

    const missedHtml = missed.length
      ? `<h3 style="margin:0 0 12px; font-size:15px;">Review Missed (${missed.length})</h3>` +
        missed
          .map(
            (m) => `
            <div class="missed-item">
              <div class="q">${escapeHtml(m.question.question)}</div>
              <div class="ans">Answer: ${escapeHtml(m.question.options[m.question.correctIndex])}</div>
              <div style="color:var(--muted); margin-top:4px;">${escapeHtml(m.question.explanation)}</div>
            </div>`
          )
          .join("")
      : `<p style="text-align:center; color:var(--success); font-weight:600;">Perfect score! Every question answered correctly.</p>`;

    app.innerHTML = `
      <div class="quiz-shell">
        <div class="summary-score">
          <div class="big">${pct}%</div>
          <p style="margin:6px 0 0; color:var(--muted);">${correct} out of ${total} correct</p>
        </div>

        ${missedHtml}

        <div class="quiz-actions" style="flex-wrap:wrap;">
          ${backControl}
          <div style="display:flex; gap:8px;">
            ${missed.length ? `<button type="button" id="retry-missed">Retry Missed (${missed.length})</button>` : ""}
            <button type="button" class="primary" id="retake-all">Retake Full Quiz</button>
          </div>
        </div>
      </div>
    `;

    const summaryHome = document.getElementById("summary-home");
    if (summaryHome) {
      summaryHome.addEventListener("click", () => {
        state.view = "home";
        render();
      });
    }

    document.getElementById("retake-all").addEventListener("click", () => startQuiz(quiz));

    const retryBtn = document.getElementById("retry-missed");
    if (retryBtn) {
      retryBtn.addEventListener("click", () => startQuiz(quiz, missed.map((m) => m.question)));
    }
  }

  function render() {
    if (state.view === "home") renderHome();
    else if (state.view === "quiz") renderQuiz();
    else if (state.view === "empty") renderEmpty();
    else renderSummary();
  }

  window.addEventListener("keydown", (e) => {
    if (state.view !== "quiz") return;
    const q = state.questions[state.currentIndex];
    if (!q) return;
    if (state.selectedOption === null) {
      const num = Number(e.key);
      if (num >= 1 && num <= q.options.length) {
        selectOption(num - 1);
      }
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      nextQuestion();
    }
  });

  init();
})();
