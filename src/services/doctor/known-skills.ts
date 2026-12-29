/** Skills that act as a front door: each one claims to decide which workflow runs next. */
export const ROUTER_SKILLS: readonly string[] = ["poteto-mode", "using-agent-skills", "ask-matt"];

export const LIFECYCLE_SKILL = "dev-lifecycle";
export const POTETO_SKILL = "poteto-mode";

/** Skills that carry the precedence policy between skill sets. */
export const POLICY_SKILLS: readonly string[] = ["stack-policy", "pstack-ai-devkit"];

export const TDD_SKILLS: readonly string[] = ["tdd", "test-driven-development"];

export const MAX_DESCRIPTION_CHARS = 600;
export const MAX_TOTAL_DESCRIPTION_CHARS = 8000;
