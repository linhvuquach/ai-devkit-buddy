import fs from "fs-extra";
import matter from "gray-matter";
import path from "path";
import { LEARNING_ROOT, STACK_TEMPLATES_DIR, TEMPLATES_ROOT } from "../constants";
import { MAX_DESCRIPTION_CHARS, MAX_TOTAL_DESCRIPTION_CHARS } from "../services/doctor/known-skills";

/*
 * Deterministic, offline evals of the metadata a harness routes on: each skill's name and description,
 * judged across every bundled skill at once. No model calls, so this catches duplicates, bloat and
 * near-identical wording, not whether a model actually picks the right skill.
 */

export interface SkillMetadata {
  name: string;
  description: string;
}

export interface SimilarPair {
  a: string;
  b: string;
  score: number;
}

export type SkillPair = readonly [string, string];

/**
 * Jaccard similarity above which two descriptions are too alike to route between. On the bundled set the
 * highest unrelated pair scores 0.059, the one deliberate overlap 0.188, and hand-written paraphrases of a
 * bundled description 0.42 to 0.48. 0.15 leaves unrelated skills 2.5x headroom and still flags an overlap
 * as close as the deliberate one, which therefore has to be listed below.
 */
export const SIMILARITY_THRESHOLD = 0.15;

/**
 * Pairs that overlap by design and skip the similarity check only. `stack init` installs stack-policy as the
 * replacement for pstack-ai-devkit, so both describe the same routing job.
 */
export const INTENTIONAL_OVERLAPS: readonly SkillPair[] = [["pstack-ai-devkit", "stack-policy"]];

/** Function words and the "Use when the user says ..." boilerplate that nearly every description shares. */
const STOPWORDS = new Set(
  (
    "a an the and or nor but if then than so as at by for from in into of on onto to with without " +
    "is are be been being was were it its this that these those there here their them they he she you your i me my we our " +
    "do does did can could will would should may might must has have had not no only also just any all each both either " +
    "one two more most other another such same own when where which who whom what how why whether while " +
    "use used uses using user users want wants wanted ask asks asked say says said need needs"
  ).split(" ")
);

/** Lowercased words, minus stopwords and single characters, with plural "s" stripped. */
export function contentWords(text: string): Set<string> {
  const words = text.toLowerCase().match(/[a-z0-9#]+/g) ?? [];
  return new Set(
    words
      .filter((word) => word.length > 1 && !STOPWORDS.has(word))
      .map((word) => (word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word))
  );
}

/** Shared words over all words of the two sets: 0 is disjoint, 1 is identical vocabulary. */
export function jaccard(a: Set<string>, b: Set<string>): number {
  const shared = [...a].filter((word) => b.has(word)).length;
  const union = a.size + b.size - shared;
  return union ? shared / union : 0;
}

/** Every pair of skills, most similar first. */
export function rankPairs(skills: SkillMetadata[]): SimilarPair[] {
  const words = skills.map((skill) => contentWords(skill.description));
  const pairs: SimilarPair[] = [];
  skills.forEach((skill, i) => {
    for (let j = i + 1; j < skills.length; j++) {
      pairs.push({ a: skill.name, b: skills[j].name, score: jaccard(words[i], words[j]) });
    }
  });
  return pairs.sort((x, y) => y.score - x.score || `${x.a} ${x.b}`.localeCompare(`${y.a} ${y.b}`));
}

export function isExempt(pair: SimilarPair, exemptions: readonly SkillPair[]): boolean {
  return exemptions.some(([x, y]) => (pair.a === x && pair.b === y) || (pair.a === y && pair.b === x));
}

export function evaluateSkills(
  skills: SkillMetadata[],
  exemptions: readonly SkillPair[] = INTENTIONAL_OVERLAPS
): string[] {
  if (!skills.length) return ["no skills found"];
  const problems: string[] = [];

  const names = new Set<string>();
  for (const { name, description } of skills) {
    if (names.has(name)) problems.push(`duplicate skill name "${name}"`);
    names.add(name);
    if (!description.trim()) problems.push(`${name}: description is empty`);
    if (description.length > MAX_DESCRIPTION_CHARS) {
      problems.push(`${name}: description is ${description.length} chars (max ${MAX_DESCRIPTION_CHARS})`);
    }
  }

  const total = totalDescriptionChars(skills);
  if (total > MAX_TOTAL_DESCRIPTION_CHARS) {
    problems.push(`descriptions total ${total} chars (max ${MAX_TOTAL_DESCRIPTION_CHARS})`);
  }

  for (const pair of rankPairs(skills)) {
    if (pair.score <= SIMILARITY_THRESHOLD || isExempt(pair, exemptions)) continue;
    problems.push(
      `${pair.a} and ${pair.b}: descriptions are too similar (${pair.score.toFixed(3)} > ${SIMILARITY_THRESHOLD})`
    );
  }

  // A renamed or removed skill must not leave a silent exemption behind.
  for (const name of new Set(exemptions.flat())) {
    if (!names.has(name)) problems.push(`similarity exemption names unknown skill "${name}"`);
  }
  return problems;
}

export function totalDescriptionChars(skills: SkillMetadata[]): number {
  return skills.reduce((sum, skill) => sum + skill.description.length, 0);
}

export async function readSkill(dir: string): Promise<SkillMetadata> {
  const { data } = matter(await fs.readFile(path.join(dir, "SKILL.md"), "utf8"));
  return {
    name: typeof data.name === "string" ? data.name : path.basename(dir),
    description: typeof data.description === "string" ? data.description : "",
  };
}

/** The built-in and learning registries plus the stack-policy template, which lives outside both. */
export async function loadBundledSkills(): Promise<SkillMetadata[]> {
  const dirs: string[] = [];
  for (const root of [TEMPLATES_ROOT, LEARNING_ROOT]) {
    const entries = await fs.readdir(path.join(root, "skills"), { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory() || entry.isSymbolicLink()) dirs.push(path.join(root, "skills", entry.name));
    }
  }
  dirs.push(path.join(STACK_TEMPLATES_DIR, "policy"));
  return Promise.all(dirs.sort().map(readSkill));
}

function report(skills: SkillMetadata[]): number {
  console.log(`Description chars (max ${MAX_DESCRIPTION_CHARS} each):`);
  for (const { name, description } of [...skills].sort((a, b) => b.description.length - a.description.length)) {
    console.log(`  ${String(description.length).padStart(4)}  ${name}`);
  }
  console.log(`Total: ${totalDescriptionChars(skills)} / ${MAX_TOTAL_DESCRIPTION_CHARS}`);

  console.log(`\nMost similar description pairs (Jaccard over content words, max ${SIMILARITY_THRESHOLD}):`);
  for (const pair of rankPairs(skills).slice(0, 5)) {
    const note = isExempt(pair, INTENTIONAL_OVERLAPS) ? "  (intentional overlap, exempt)" : "";
    console.log(`  ${pair.score.toFixed(3)}  ${pair.a} <> ${pair.b}${note}`);
  }

  const problems = evaluateSkills(skills);
  for (const problem of problems) console.error(problem);
  console.log(problems.length ? `\n${problems.length} problem(s).` : `\n${skills.length} skills passed.`);
  return problems.length ? 1 : 0;
}

if (require.main === module) {
  loadBundledSkills().then((skills) => {
    process.exitCode = report(skills);
  });
}
