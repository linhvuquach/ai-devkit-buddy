# Constraints

The quality bar. Changing this file needs human review.

## Blocking (checked by `npm run gate`, locally and in CI)

- Type check passes.
- All tests pass.
- The build succeeds.

## Blocking (checked in review)

- No new `@ts-ignore`, `@ts-expect-error` or lint suppressions without a reason in the same line.
- No skipped, deleted or weakened tests to get to green.
- No unimplemented stubs.
- No secrets in the repository.
- Code that reads registry content or writes to user directories keeps its path containment checks, with tests.

## Not enforced yet

- Test coverage threshold: measure first, then hold the line.
- Skill template validation (`npm run validate-skills`): currently fails on `pattern-match-algorithm`.
- Dependency audit.
