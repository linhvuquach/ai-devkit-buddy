---
phase: requirements
title: Requirements & Problem Understanding
description: Clarify the problem space, gather requirements, and define success criteria
---

# Requirements: skill doctor and manual-only install

## Problem
Mixing skills from several repos can leave two routers or two TDD policies that fire on their own. Nothing warns about it.

## Goals
- `ai-devkit-buddy doctor` reports conflicts and broken installs, read-only, exit 1 on errors.
- `skill add --manual-only` installs a skill that only runs when a person calls it, and `install` reproduces that.

## Non-goals
- Inspecting plugins (for example pstack installed by Claude Code) or global skills.
- Auto-fixing.

## Decisions (approved by the agent acting for the user)
1. Errors: two or more auto-invocable routers, duplicate skill names, configured skill missing, unreadable SKILL.md. Warnings: two or more TDD skills, name differs from folder, missing description, description over 1024 characters.
2. Routers are recognised by a fixed list of names. Judging this from prose is out of scope.
3. `--manual-only` always copies; it never writes into the shared registry cache. With `--mode link` it is an error.
4. The choice is stored as `manualOnly` in `.ai-devkit-buddy.json`.
