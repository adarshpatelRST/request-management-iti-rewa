---
name: scan
description: >-
  Performs a structured read-only architectural scan of the workspace codebase
  covering entry points, routing, state management, data flow, module and
  service dependencies, and error handling. Use this skill when the user asks
  to scan, map, or establish situational context for the codebase prior to
  bug-fixing tasks, or explicitly invokes the scan skill.
---

# Codebase Architectural Scan

Analyze the entire codebase in this workspace to build a comprehensive architectural map. I will be assigning bug-fixing tasks in subsequent prompts, so you must establish full situational context before we begin.

Perform a structured scan and report back with the following:

1. **Entry Points & Routing**:
   - Identify application bootstrap files, route definitions, and primary layout wrappers.

2. **State Management & Data Flow**:
   - Map out global/local state stores, persistence layers (e.g., `localStorage`, `IndexedDB`, server caches), and primary custom hooks/services.
   - List the critical domain schemas, models, or TypeScript interfaces governing data transfer.

3. **Module & Service Dependencies**:
   - Identify the main feature modules and how they interact with shared utilities or API layers.

4. **Error Handling & Side Effects**:
   - Note where error boundaries, global toast/alert handlers, and async request wrappers are implemented.

Do not suggest refactors or write code yet. Provide a concise architectural map covering these 4 points, and confirm you are ready to receive specific bug-fix instructions.
