# Constraints

Before you say a task is done, run:

    npx ai-devkit-buddy gate

It runs the checks in `.ai-devkit-buddy/gate.json` and scans your diff. If it fails, fix the cause and run it again. Show the output.

When you add a test, build, lint or typecheck command, add it to `.ai-devkit-buddy/gate.json`, for example `{"checks":[{"name":"test","command":"npm run test"}]}`. Adding a check is allowed.

Never do these to make it pass:

- Skip, postpone or focus tests (`.skip`, `.todo`, `.only`, `xit`, `t.skip()`, `{ skip: true }`).
- Change a `package.json` script that the gate runs.
- Delete test files.
- Add `eslint-disable`, `@ts-ignore` or `@ts-nocheck`.
- Edit this file, or remove or change a check in `.ai-devkit-buddy/gate.json`.

If one of these is really needed, stop and ask the user.

If your work is already committed, compare against the branch you started from: `npx ai-devkit-buddy gate --base <branch>`.
