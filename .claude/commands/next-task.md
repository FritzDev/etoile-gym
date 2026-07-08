Read CLAUDE.md and progress.md. Then read the task listed as "Next Task" in progress.md from prd.json.

Before writing any code, review the task's acceptance criteria and identify:
- Any ambiguity in the requirements
- Any missing context (env vars, external services, design specs, dependencies)
- Any decision that could reasonably go multiple ways

If you have any questions or uncertainties, list them all at once and wait for answers before proceeding. Do not make assumptions and start anyway — ask first.

Once everything is clear, implement that single task — nothing more. Follow every rule in CLAUDE.md exactly.

When done:
1. Run the project's lint/check command — fix all violations before proceeding
2. Run the project's test command — all tests must pass
3. Mark the task ✅ in progress.md, set the correct next task
4. Commit all changes with a message in the format: `feat: <task-id> — <short description>` (e.g. `feat: T001 — project scaffolding`)

Do not start the next task automatically.
