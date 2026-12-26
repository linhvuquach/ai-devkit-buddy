---
phase: design
title: System Design & Architecture
description: Define the technical architecture, components, and data models
---

# Design

```mermaid
flowchart LR
  CLI[cli.ts] --> D[doctor.service] --> FS[(project skill dirs)]
  CLI --> I[installer.service] -->|copy| T[target dir] --> P[manual-only patch]
```

- `skill-frontmatter.ts`: parse frontmatter for doctor; set `disable-model-invocation: true` by editing only that line.
- `doctor/doctor.service.ts`: returns `Finding[]`; rendering stays in the command.
- Security: patch only a real directory holding a regular SKILL.md, so a symlink can never redirect the write into the cache or elsewhere.
- Codex may ignore `disable-model-invocation`; not verified.
