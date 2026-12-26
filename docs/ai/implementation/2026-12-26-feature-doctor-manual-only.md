---
phase: implementation
title: Implementation Guide
description: Technical implementation notes, patterns, and code guidelines
---

# Implementation

- `skill-frontmatter.ts`, `doctor/doctor.service.ts`, `commands/doctor.ts`; installer and config carry `manualOnly`.
- Review found: BOM or trailing-space fences produced a second frontmatter block; patched existing copies were reported as skipped. Both fixed with tests.
- Deviation: built on the session branch, no `feature-*` worktree. Task tracing unavailable.
