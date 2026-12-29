# Constraints

Before you say a task is done, run:

    npx ai-devkit-buddy gate

It runs the checks in `.ai-devkit-buddy/gate.json` and scans your diff. If it fails, fix the cause and run it again. Show the output.

Never do these to make it pass:

- Skip or focus tests (`.skip`, `.only`, `xit`).
- Delete test files.
- Add `eslint-disable`, `@ts-ignore` or `@ts-nocheck`.
- Edit this file or `.ai-devkit-buddy/gate.json`.

If one of these is really needed, stop and ask the user.

If your work is already committed, compare against the branch you started from: `npx ai-devkit-buddy gate --base <branch>`.
