export type LineRule = "skipped-test" | "focused-test" | "eslint-disable" | "ts-suppression";

/** Only these files are scanned line by line, so prose such as markdown never matches. */
const CODE_FILE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro)$/i;

const TEST_FILE = [
  /\.(?:test|spec)\.[cm]?[jt]sx?$/,
  /(?:^|\/)(?:__tests__|tests?)\/(?!.*(?:fixtures?|helpers?|__mocks__)).*\.[cm]?[jt]sx?$/,
  /_test\.(?:go|py)$/,
  /(?:^|\/)test_[^/]*\.py$/,
];

export const isCodeFile = (file: string) => CODE_FILE.test(file);
export const isTestFile = (file: string) => TEST_FILE.some((pattern) => pattern.test(file));

/** Comments are matched first-come with strings, so a quote inside a comment is not a string. */
const COMMENT_OR_STRING = /(\/\/.*$|\/\*.*?(?:\*\/|$))|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g;

const TEST_CALL = String.raw`(?<![\w$.])(?:describe|it|test|suite|context|bench)(?:\.\w+)*\.`;
/** Matched against code only (no strings, no comments). */
const CODE_RULES: [LineRule, RegExp][] = [
  ["skipped-test", new RegExp(String.raw`${TEST_CALL}skip(?![\w$])\s*[.(\`"']`)],
  ["skipped-test", /(?<![\w$.])x(?:it|describe|test)\s*\(/],
  ["skipped-test", new RegExp(String.raw`${TEST_CALL}todo(?![\w$])\s*[.(\`"']`)],
  ["focused-test", new RegExp(String.raw`${TEST_CALL}only(?![\w$])\s*[.(\`"']`)],
];
/** Matched with comments kept; the directive must open a comment. */
const DIRECTIVE_RULES: [LineRule, RegExp][] = [
  ["eslint-disable", /(?:\/\/|\/\*|^\s*\*?)\s*eslint-disable/],
  ["ts-suppression", /(?:\/\/+|\/\*+|^\s*\*)\s*@ts-(?:ignore|nocheck)\b/],
];

/** Only meaningful in test files: `fit` is an ordinary name elsewhere. */
const FOCUS_ALIAS = /(?<![\w$.])(?<!function )f(?:it|describe)\s*\(/;
/** `t.skip()` inside a test body (node:test, vitest, mocha). */
const CONTEXT_SKIP = /(?<![\w$.])(?:t|ctx|context|this)\.(?:skip|todo)\s*\(/;
/** `{ skip: true }`; a reason string only counts on a test call, as `todo: "..."` is common test data. */
const SKIP_OPTION = /(?<![\w$.])(?:skip|todo)\s*:\s*true\b/;
const SKIP_REASON = /(?<![\w$.])(?:it|test|describe|suite)\s*\(.*(?<![\w$.])(?:skip|todo)\s*:\s*["`']/;
/** Type tests use this on purpose, so it only counts outside them. */
const EXPECT_ERROR = /(?:\/\/+|\/\*+|^\s*\*)\s*@ts-expect-error\b/;
/** A JSDoc continuation line is prose, not code. */
const DOC_LINE = /^\s*\*(?:\s|$)/;

export function matchLine(line: string, inTestFile = false): LineRule[] {
  const withComments = line.replace(COMMENT_OR_STRING, (match, comment) => (comment ? match : '""'));
  const code = line.replace(COMMENT_OR_STRING, (_match, comment) => (comment ? " " : '""'));
  const hits = [
    ...(DOC_LINE.test(line) ? [] : CODE_RULES.filter(([, pattern]) => pattern.test(code))),
    ...DIRECTIVE_RULES.filter(([, pattern]) => pattern.test(withComments)),
  ].map(([rule]) => rule);
  if (inTestFile && !DOC_LINE.test(line)) {
    if (FOCUS_ALIAS.test(code)) hits.push("focused-test");
    if ([CONTEXT_SKIP, SKIP_OPTION, SKIP_REASON].some((pattern) => pattern.test(code))) hits.push("skipped-test");
  }
  if (!inTestFile && EXPECT_ERROR.test(withComments)) hits.push("ts-suppression");
  return [...new Set(hits)];
}
