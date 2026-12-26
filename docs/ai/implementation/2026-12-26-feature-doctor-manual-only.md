---
phase: implementation
title: Implementation Guide
description: Technical implementation notes, patterns, and code guidelines
---

# Implementation

- `skill-frontmatter.ts`, `doctor/doctor.service.ts`, `commands/doctor.ts`; installer and config carry `manualOnly`.
- Review found: BOM or trailing-space fences produced a second frontmatter block; patched existing copies were reported as skipped. Both fixed with tests.
- Deviation: built on the session branch, no `feature-*` worktree. Task tracing unavailable.

## Independent review
A second agent reproduced 9 failures after self-review passed, among them code execution from `---js` frontmatter and writes into registry content. All fixed, with tests in `hardening.test.ts`.
Not covered: a symlinked skills dir pointing into a different local registry is only detected for that skill's own registry and the cache.
