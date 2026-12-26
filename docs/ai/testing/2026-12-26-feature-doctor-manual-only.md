---
phase: testing
title: Testing Strategy
description: Define testing approach, test cases, and quality assurance
---

# Test scenarios
- [x] manual-only adds the key, keeps other bytes, is idempotent
- [x] manual-only copies and leaves the registry source unchanged
- [x] manual-only with link mode fails; symlinked target is a conflict
- [x] install reproduces manualOnly in a fresh clone
- [x] doctor: each error and warning; manual-only skills do not count as conflicts
