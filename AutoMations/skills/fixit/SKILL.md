---
name: fixit
description: >-
  Follows a gated two-phase bug-fixing workflow: first investigates the issue,
  traces related files and callers, identifies the root cause, designs an
  optimal minimal fix, and pauses with an implementation plan for human
  approval; then applies safe changes, adds regression checks, and resolves
  linting, test, and console warnings. Use this skill whenever the user reports
  a bug, defect, regression, console error, or explicitly invokes fixit.
---

# FixIt — Gated Bug-Fixing Workflow

Follow this two-phase workflow strictly. **Never modify files or start implementing until Phase 1 finishes and the user explicitly approves the plan.**

---

## Phase 1: Investigate & Plan (Read-Only)

1. **Understand & Clarify**
   - Restate expected vs. actual behavior and exact reproduction conditions (role, route, inputs, persisted state, language mode).
   - If the report is ambiguous or missing critical details, ask concise clarifying questions before digging further.

2. **Trace Scope & Blast Radius**
   - If architectural context for the workspace is missing, establish it first (e.g., via the `scan` skill).
   - Perform targeted tracing from the entry UI/route through state stores, hooks, and shared utilities.
   - Inspect **all callers and sibling consumers** of every shared function, component, or state slice you expect to touch so fixes do not break adjacent flows.

3. **Identify Root Cause**
   - Pinpoint the exact defective code, state transition, race condition, or missing edge-case check.
   - Verify the cause in the actual source files—do not patch surface symptoms or guess without reading the relevant lines.

4. **Design the Optimal Fix**
   - Choose the cleanest, minimal-diff solution consistent with existing codebase patterns and helpers.
   - Account for edge cases (empty/null inputs, legacy persisted data, role isolation, bilingual UI, responsive/print views) and avoid unrelated refactors.

5. **Present Detailed Implementation Plan**
   Provide a concise plan with these sections:
   - **Root Cause**: Exact file paths, symbol names, and explanation of why the defect occurs.
   - **Proposed Solution & Rationale**: What will change and why this is the most optimal, low-risk approach.
   - **Files to Modify**: Exact paths and per-file change summary.
   - **Regression & Side-Effect Guard**: Sibling callers/flows checked and safeguards against introducing new bugs.
   - **Verification Plan**: Exact checks to run after editing (typecheck/lint, tests, build, and runtime/console verification).

6. **Human-in-the-Loop Gate (STOP)**
   - Explicitly ask the user whether they agree with the diagnosed root cause, proposed solution, and implementation plan, and whether to proceed.
   - **Wait for user confirmation before writing or editing any file.**

---

## Phase 2: Implement & Verify (Only After Approval)

7. **Apply Minimal, Safe Changes**
   - Implement only the approved plan.
   - Keep edits strictly scoped to the fix; preserve unrelated behavior, comments, and shared contracts.

8. **Add or Update Regression Tests**
   - Add or update unit tests (such as `src/utils/storeLogic.test.ts` or the project's test suite) covering the bug scenario whenever testable logic is affected.

9. **Fix Linting, Console Warnings & Run Verification**
   - Run the project's verification commands (e.g., `npm run lint`, `npm test`, and `npm run build` as applicable).
   - Ensure zero TypeScript/lint errors, runtime errors, React/browser console warnings (such as missing keys, invalid DOM nesting, or effect loops), and no leftover debug logs in the modified scope.

10. **Report Verified Results**
    - Summarize the files modified, the exact verification commands run after the final edit with observed pass/fail counts, and any manual UI checks remaining if a live browser run was not performed.
