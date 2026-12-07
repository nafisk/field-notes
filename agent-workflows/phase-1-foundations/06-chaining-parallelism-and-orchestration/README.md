# Module 6: Orchestration — Chaining, Parallelism & Agent Communication

> **Phase 1 · Foundations** · **[Open Module 6 Quiz](./quiz.html)** *(8 questions)*

Once you understand single-session primitives (Modules 1–5), **orchestration** is how you combine multiple turns, fresh context windows, or multiple agents to solve large problems reliably.

---

## 1. Chaining (Sequential Multi-Stage Pipelines)

**Why one giant prompt fails:** Asking an agent *"design, implement, test, and review a complete billing system"* in one shot mixes brainstorming, messy file searches, implementation, and review inside one polluted context window.

**Chaining** breaks the work into **clean stages** where **each stage outputs a durable artifact on disk**, you reset context (`/clear`), and the next stage reads *only* that clean artifact:

```text
  Stage 1: Align         Stage 2: Spec          Stage 3: Build          Stage 4: Review
  [/grill-me]     ───►   [spec.md + todo.md] ──► [Fresh Session + TDD] ──► [Fresh Subagent]
  (Plan Mode)            (Human approves!)       (1 task at a time)        (Audits git diff)
```

### Real Examples You've Seen
* **Matt Pocock:** `/grill-me` → `/to-spec` → `/to-tickets` → `/implement` → `/code-review`
* **Harper Reed:** Idea honing → `spec.md` → `prompt_plan.md` → `todo.md` → execute & check off
* **Geoffrey Huntley (Ralph Loop):** `while :; do cat PROMPT.md | agent ; done` — each loop iteration completes **one** discrete item from the plan, commits to Git, and exits so the next iteration starts fresh!

---

## 2. Subagents (Fresh, Isolated Context Windows)

A **subagent** is a child agent spawned by your main agent with a **blank context window**, a narrow brief, and often **restricted tools** (e.g., read-only).

```text
  Main Agent (40k tokens, building auth feature)
       │
       ├──► Spawns Subagent A ("Explore how Stripe webhooks are verified; return 15-line summary")
       │      └── Reads 18 files (burns 60k tokens in ISOLATION), returns 200-token summary!
       │
       └──► Spawns Subagent B ("Audit `git diff` against spec.md for security & edge cases")
              └── Unbiased fresh eyes (never saw the messy implementation chat!)
```

### The 3 Highest-Leverage Uses of Subagents
1. **Context Protection (Noisy Research):** Let a read-only Explorer subagent read 25 files so those 60k tokens never touch your main session's RAM.
2. **Unbiased Review:** An agent reviewing its *own* code in the same chat suffers from confirmation bias. A fresh subagent reading only `spec.md` + `git diff` catches far more real bugs.
3. **Cross-Model "Council" Review (Theo's `tstack` pattern):** Have Claude implement a feature, then delegate review to Codex / Gemini (or vice versa) so one model family's blind spots get caught by another!

---

## 3. How Do Agents Actually Talk to Each Other?

There is no mystical telepathy between agents—every multi-agent system uses one of **4 concrete communication patterns**:

| Pattern | How It Works | Used By | Best For |
| :--- | :--- | :--- | :--- |
| **1. Parent ↔ Child Messaging** | Parent passes a prompt brief at spawn (or sends follow-up messages); child returns a structured final summary | Claude Code subagents, Antigravity `invoke_subagent`, T3 Code `delegate_task` | Research, isolated reviews, focused subtasks |
| **2. Shared Files / Artifacts on Disk** | Agent A writes `spec.md` / `handoff.md` / `review.md`; Agent B reads that file in a brand-new session | Matt Pocock, Harper Reed, GSD (`.planning/`), Spec-Driven Dev | Chaining stages cleanly with human inspection gates |
| **3. Shared Task Graph / Ledger** | Multiple agents query a structured dependency database (e.g. `bd ready`) to claim unblocked tasks and mark them done | Steve Yegge's **Beads** (`gastownhall/beads`) & **Gas Town** | Large multi-hour autonomous builds with many dependent tasks |
| **4. Shared Message Board / Swarm** | Peer agents post updates and `@mention` each other on a shared board while a coordinator orchestrates | Swarm / multi-agent teams | Coordinated parallel work where peers need to unblock each other |

---

## 4. Parallel Execution: Git Worktrees (Without Overwriting Each Other)

If two agents run in the **same directory**, they edit the same files, stomp on each other's `git status`, and break each other's tests.

The universal solution used by **Boris Cherny**, **Kun Chen (`treehouse`)**, **Steve Yegge (`gastown`)**, and **T3 Code** is **Git Worktrees**:

```bash
# From your main repo (~/Developer/my-app on branch `main`):
git worktree add ../my-app-oauth    -b feat/oauth
git worktree add ../my-app-billing  -b fix/billing-bug
git worktree add ../my-app-tests    -b test/checkout-e2e

# Now run 3 completely independent agents at the same time:
#   Terminal 1: cd ../my-app-oauth   && claude
#   Terminal 2: cd ../my-app-billing && claude
#   Terminal 3: cd ../my-app-tests   && claude

# When merged, clean up:
git worktree remove ../my-app-oauth
```

All three folders share the **same `.git` history**, but have completely separate working files and checked-out branches! *(Control planes like T3 Code and Kun Chen's `treehouse` automate creating and cleaning up these worktrees for you.)*

---

## 5. When to Parallelize vs. Stay Sequential

Don't parallelize just because it looks cool—bad parallelism creates **merge conflicts and review fatigue** (your own attention becomes the bottleneck!).

| Stay Sequential (1 Agent) | Run in Parallel (Worktrees / Subagents) |
| :--- | :--- |
| Step 2 depends directly on Step 1's API or schema changes | Independent features/bugs touching **different files/modules** |
| High-ambiguity architecture you're still exploring | Read-only research tasks (e.g., 3 subagents inspecting 3 services) |
| Core refactors touching shared types across the whole repo | Writing tests for Module A while fixing a UI bug in Module B |
| You're still learning the codebase yourself | Batch chores (migrating 10 isolated endpoints, auditing PRs) |

---

## 6. Recommended Videos & Official Reading

* **Kun Chen on Peter Yang's *Behind the Craft*:** *"How an Ex-Meta Principal Engineer Ships 20–40 PRs a Day"* — Deep walkthrough of Plan → Parallel Worktrees (`treehouse`) → Automated Validation (`no-mistakes`). ([Search on YouTube](https://www.youtube.com/results?search_query=Kun+Chen+Peter+Yang+Behind+the+Craft+AI+workflow))
* **Anthropic Docs — Subagents & Agent Teams:** [Create Custom Subagents in Claude Code](https://docs.anthropic.com/en/docs/claude-code/sub-agents)
* **Geoffrey Huntley:** *"The Ralph Wiggum Technique"* — Minimalist fresh-context looping and backpressure. ([GitHub Guide](https://github.com/ghuntley/how-to-ralph-wiggum))
* **Steve Yegge:** *"Beads & Gas Town"* — Shared agent memory graphs and multi-agent worktree orchestration. ([Search on YouTube](https://www.youtube.com/results?search_query=Steve+Yegge+Gas+Town+Beads+AI+agents))

---

## Quiz Yourself
Finish Phase 1 strong: **[Open Module 6 Quiz](./quiz.html)** (`open quiz.html`).
