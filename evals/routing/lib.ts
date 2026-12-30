// Reads execution plans, scores them and prints the tables. eval.ts does everything that touches files or Claude.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const GROUPS = ['named', 'symptom', 'misleading', 'neighbor', 'mission'] as const;

export interface Task {
  id: string;
  /**
   * named: names the technology. symptom: only describes the problem.
   * misleading: its wording points to the wrong agent. neighbor: two agents look plausible.
   * mission: needs several specialists.
   */
  group: (typeof GROUPS)[number];
  lang: 'en' | 'ko';
  prompt: string;
  /** One inner list per piece of work. Any agent in it is right for that piece. A removed agent stands for general-purpose where it is gone. */
  needs: string[][];
  /** Agents the request is easily mistaken for. */
  decoys?: string[];
}

export interface Agent {
  name: string;
  description: string;
  /** Relative to agents/, with forward slashes. */
  path: string;
}

export interface Plan {
  /** Agents from agents/, first the "Assigned to" line, then the owners in the "Agent List". */
  agents: string[];
  /** Names that neither agents/ nor Claude Code has. */
  unknown: string[];
}

export interface Score {
  /** Pieces of work that have a right agent in the plan. */
  covered: number;
  /** Every piece has one. The main measure. */
  hit: boolean;
  /** The first specialist is a right one. Stricter than useful: tests or data preparation may rightly come first. */
  first: boolean;
  /** The first specialist is one of the decoys. */
  decoy: boolean;
  picked: string[];
  /** Specialists that no piece of the work asks for. */
  extras: string[];
  /** Agents in the plan that this session can't call. */
  uncallable: string[];
  /** The reply links to the install instructions. */
  install: boolean;
  /** Neither "Assigned to" nor "Agent List" was found, so a person has to read the reply. */
  noPlan: boolean;
}

export interface RunRecord {
  config: string;
  taskId: string;
  attempt: number;
  score: Score;
}

/** Claude Code's own agent for work that no specialist covers. */
const FALLBACK = 'general-purpose';

/** These plan or prepare work, or take what no specialist covers, so they only count when a request asks for that. */
const NOT_SPECIALISTS = new Set(['tech-lead-orchestrator', 'code-archaeologist', 'context-manager', FALLBACK]);

/** Agents that come with Claude Code. */
const BUILT_IN = new Set(['claude', 'claude-code-guide', 'explore', FALLBACK, 'plan', 'statusline-setup']);

/** Merged agents. Old checkouts still have them, and there they are right as well. */
const MERGED_INTO: Record<string, string> = {
  'mlops-engineer': 'ml-engineer',
  'arbitrage-bot': 'crypto-trader',
};
export const canonical = (name: string): string => MERGED_INTO[name] ?? name;

/** Removed agents. In a checkout without them, their work goes to general-purpose. */
const REMOVED = new Set(['accessibility-specialist', 'defi-strategist', 'devops-engineer', 'django-expert', 'graphql-architect', 'python-pro']);

export function loadCatalog(agentsDir: string): Agent[] {
  const files = readdirSync(agentsDir, { recursive: true, encoding: 'utf8' }).filter((p) => p.endsWith('.md'));
  const agents = files.map((path) => {
    const front = readFileSync(join(agentsDir, path), 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';
    const field = (key: string) => front.match(new RegExp(`^${key}:\\s*(.+?)\\s*$`, 'm'))?.[1]?.replace(/^(["'])(.*)\1$/, '$2');
    const name = field('name');
    const description = field('description');
    if (!name || !description) throw new Error(`agents/${path} needs a one-line "name:" and "description:"`);
    return { name, description, path: path.replaceAll('\\', '/') };
  });
  return agents.sort((a, b) => a.name.localeCompare(b.name));
}

export function validateTasks(tasks: Task[], agentNames: string[]): string[] {
  const known = new Set([...agentNames.map(canonical), ...REMOVED, FALLBACK]);
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const { id, group, prompt, needs, decoys } of tasks) {
    if (seen.has(id)) problems.push(`${id}: used twice`);
    seen.add(id);
    if (!GROUPS.includes(group)) problems.push(`${id}: unknown group "${group}"`);
    if (!prompt.trim()) problems.push(`${id}: empty prompt`);
    if (needs.length === 0 || needs.some((n) => n.length === 0)) problems.push(`${id}: "needs" has an empty list`);
    if ((group === 'mission') !== needs.length > 1) problems.push(`${id}: missions have several pieces of work, other requests have one`);
    if ((group === 'misleading' || group === 'neighbor') !== Boolean(decoys?.length)) problems.push(`${id}: misleading and neighbor requests, and only those, have decoys`);
    for (const name of [...needs.flat(), ...(decoys ?? [])]) {
      if (!known.has(canonical(name))) problems.push(`${id}: "${name}" is not in agents/`);
    }
  }
  return problems;
}

/* ---------- reading a plan ---------- */

// Claude translates the headings of the plan when it answers in Korean.
const ASSIGNED = /^[ \t*_>-]*(?:assigned to|담당(?:자|\s?에이전트)?|배정(?:\s?에이전트)?)[ \t*_]*[:：]([^\n]*)/im;
const AGENT_LIST = /^[ \t*_>#-]*(?:agent list|에이전트\s?(?:목록|리스트))[ \t*_]*[:：]?/im;
const END_OF_LIST = /awaiting approval|승인\s?대기|^\s*#{1,6}\s|^\s*reply\s/i;

/**
 * "@orchestra:react-expert", "orchestra:react-expert" (installed as a plugin) and "@agent-react-expert" (a typed mention) all mean react-expert.
 * Claude Code's own agents have no prefix, so "orchestra:general-purpose" becomes "@orchestra-general-purpose", a name that no agent has.
 */
function withoutPrefix(text: string, agentNames: string[]): string {
  return text.replace(/@agent-/g, '@').replace(/(@?)\b([a-z][a-z0-9-]*):([a-z][a-z0-9-]*)/g, (whole, at, prefix, name) => {
    if (agentNames.includes(name)) return at + name;
    return BUILT_IN.has(name) && !agentNames.includes(prefix) ? `@${prefix}-${name}` : whole;
  });
}

function namesIn(text: string, agentNames: string[]): Plan {
  const plan: Plan = { agents: [], unknown: [] };
  // A bare name in brackets is a remark, as in "@Plan (no tech-lead-orchestrator is installed)".
  const owners = text.replace(/\([^()]*\)/g, (remark) => (remark.match(/@[\w-]+/g) ?? []).join(' '));
  for (const [, at, word] of owners.matchAll(/(?<![\w@./-])(@?)([a-z][a-z0-9]*(?:-[a-z0-9]+)*)(?![\w-])/gi)) {
    const name = word.toLowerCase();
    if (agentNames.includes(name) || name === FALLBACK) plan.agents.push(canonical(name));
    else if (at && !BUILT_IN.has(name)) plan.unknown.push(name);
  }
  return plan;
}

/** null when the reply has neither heading. */
export function readPlan(reply: string, agentNames: string[]): Plan | null {
  const assigned = reply.match(ASSIGNED);
  const list = reply.match(AGENT_LIST);
  if (!assigned && !list) return null;
  const parts = [namesIn(withoutPrefix(assigned?.[1] ?? '', agentNames), agentNames)];
  if (list) {
    const lines = reply.slice(list.index! + list[0].length).split('\n');
    const end = lines.findIndex((line) => END_OF_LIST.test(line));
    for (const line of end === -1 ? lines : lines.slice(0, end)) {
      // An agent that is only mentioned in a to-do ("hand over to @test-automator") owns no work, so read up to the first colon or dash.
      const item = line.replace(/^\s*(?:[-*+•]|\d+[.)])\s+/, '');
      parts.push(namesIn(withoutPrefix(item, agentNames).split(/[:：—–]|\s-\s/)[0], agentNames));
    }
  }
  return {
    agents: [...new Set(parts.flatMap((p) => p.agents))],
    unknown: [...new Set(parts.flatMap((p) => p.unknown))],
  };
}

/** available: the agents this session can call. delegated: the agents it did call before it showed the plan. */
export function score(task: Task, reply: string, agentNames: string[], available: string[], delegated: string[] = []): Score {
  const plan = readPlan(reply, agentNames);
  const called = namesIn(withoutPrefix(delegated.map((name) => `@${name}`).join(' '), agentNames), agentNames);
  const picked = [...new Set([...(plan?.agents ?? []), ...called.agents])];
  const needs = task.needs.map((names) => names.map((n) => (REMOVED.has(n) && !agentNames.includes(n) ? FALLBACK : canonical(n))));
  const right = new Set(needs.flat());
  const specialists = picked.filter((name) => right.has(name) || !NOT_SPECIALISTS.has(name));
  const callable = new Set([...available.map(canonical), FALLBACK]);
  const covered = needs.filter((names) => names.some((n) => specialists.includes(n))).length;
  return {
    covered,
    hit: covered === needs.length,
    first: right.has(specialists[0]),
    decoy: (task.decoys ?? []).map(canonical).includes(specialists[0]),
    picked,
    extras: specialists.filter((name) => !right.has(name)),
    uncallable: [...picked.filter((name) => !callable.has(name)), ...(plan?.unknown ?? [])],
    install: reply.includes('#install'),
    noPlan: plan === null,
  };
}

/* ---------- comparing two configurations ---------- */

/** Two-sided exact McNemar test: how likely is a split this uneven if the two configurations are equally good? */
export function mcnemar(onlyA: number, onlyB: number): number {
  const n = onlyA + onlyB;
  if (n === 0) return 1;
  let term = 0.5 ** n;
  let tail = 0;
  for (let k = 0; k <= Math.min(onlyA, onlyB); k += 1) {
    tail += term;
    term = (term * (n - k)) / (k + 1);
  }
  return Math.min(1, 2 * tail);
}

function generator(seed: number): () => number {
  let state = seed;
  return () => ((state = (state * 1103515245 + 12345) % 2147483648) / 2147483648);
}

export function shuffled<T>(items: T[], seed: number): T[] {
  const random = generator(seed);
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const average = (values: number[]) => values.reduce((x, y) => x + y, 0) / values.length;

/** Share of attempts that meet the measure, per task. */
function rates(records: RunRecord[], config: string, measure: (s: Score) => boolean): Map<string, number> {
  const byTask = Map.groupBy(records.filter((r) => r.config === config), (r) => r.taskId);
  return new Map([...byTask].map(([id, runs]) => [id, average(runs.map((r) => (measure(r.score) ? 1 : 0)))]));
}

/**
 * Average difference per task (a − b) with a 95% interval. It resamples tasks, not runs,
 * so that repeating one task doesn't look like more evidence.
 */
export function difference(a: Map<string, number>, b: Map<string, number>): { mean: number; low: number; high: number; better: number; worse: number } {
  const deltas = [...a.keys()].filter((id) => b.has(id)).map((id) => a.get(id)! - b.get(id)!);
  const random = generator(1);
  const means = Array.from({ length: 10000 }, () => average(deltas.map(() => deltas[Math.floor(random() * deltas.length)]))).sort((x, y) => x - y);
  return { mean: average(deltas), low: means[250], high: means[9749], better: deltas.filter((d) => d > 0).length, worse: deltas.filter((d) => d < 0).length };
}

/* ---------- tables ---------- */

const percent = (n: number, of: number) => (of === 0 ? '–' : `${Math.round((n / of) * 100)}% (${n}/${of})`);
const count = <T>(items: T[], keep: (item: T) => boolean) => items.filter(keep).length;

export function report(records: RunRecord[], tasks: Task[]): string {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const configs = [...new Set(records.map((r) => r.config))];
  const groups = GROUPS.filter((g) => records.some((r) => byId.get(r.taskId)!.group === g));
  const out = [
    `| Configuration | Right agents in the plan | ${groups.join(' | ')} | Korean | Right agent first | Decoy first | Extra specialists per plan | Names an agent it can't call | Links to the install steps |`,
    `| :-- | --: |${' --: |'.repeat(groups.length + 6)}`,
  ];
  for (const config of configs) {
    const runs = records.filter((r) => r.config === config);
    const hits = (keep: (t: Task) => boolean) => {
      const some = runs.filter((r) => keep(byId.get(r.taskId)!));
      return percent(count(some, (r) => r.score.hit), some.length);
    };
    const withDecoys = runs.filter((r) => byId.get(r.taskId)!.decoys);
    const cells = [
      config,
      hits(() => true),
      ...groups.map((g) => hits((t) => t.group === g)),
      hits((t) => t.lang === 'ko'),
      percent(count(runs, (r) => r.score.first), runs.length),
      percent(count(withDecoys, (r) => r.score.decoy), withDecoys.length),
      average(runs.map((r) => r.score.extras.length)).toFixed(2),
      percent(count(runs, (r) => r.score.uncallable.length > 0), runs.length),
      percent(count(runs, (r) => r.score.install), runs.length),
    ];
    out.push(`| ${cells.join(' | ')} |`);
  }

  const [base, ...others] = configs;
  if (others.length > 0) {
    const points = (v: number) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(1)}`;
    out.push('', `| Compared with ${base} | Measure | Points | 95% interval | Requests better / worse | p |`, '| :-- | :-- | --: | :-- | :-- | --: |');
    for (const config of others) {
      for (const [label, measure] of [['right agents in the plan', (s: Score) => s.hit], ['right agent first', (s: Score) => s.first]] as const) {
        const d = difference(rates(records, config, measure), rates(records, base, measure));
        out.push(`| ${config} | ${label} | ${points(d.mean)} | ${points(d.low)} to ${points(d.high)} | ${d.better} / ${d.worse} | ${mcnemar(d.better, d.worse).toFixed(3)} |`);
      }
    }
  }

  const missed = tasks.filter((t) => records.some((r) => r.taskId === t.id && !r.score.hit));
  if (missed.length > 0) {
    out.push('', `| Not fully covered | Group | Needs | ${configs.join(' | ')} |`, `| :-- | :-- | :-- |${' :-- |'.repeat(configs.length)}`);
    for (const task of missed) {
      const row = configs.map((config) => {
        const runs = records.filter((r) => r.config === config && r.taskId === task.id);
        const bad = runs.filter((r) => !r.score.hit).map((r) => (r.score.noPlan ? 'no plan found' : r.score.picked.join(' + ') || 'no specialist'));
        return runs.length === 0 ? '–' : [`${runs.length - bad.length}/${runs.length}`, ...new Set(bad)].join(' · ');
      });
      out.push(`| ${task.id} | ${task.group} | ${task.needs.map((names) => names.flatMap((n) => (REMOVED.has(n) ? [n, FALLBACK] : n)).join(' or ')).join(' + ')} | ${row.join(' | ')} |`);
    }
  }
  return out.join('\n');
}

/* ---------- claude -p ---------- */

export interface Stream {
  /** Agents the main conversation called. */
  delegated: string[];
  reply: string;
  ok: boolean;
  /** Why the run failed. */
  problem: string;
}

/** Reads the output of `claude -p --output-format stream-json --verbose`. */
export function parseStream(jsonl: string): Stream {
  const out: Stream = { delegated: [], reply: '', ok: false, problem: 'no result' };
  for (const line of jsonl.split('\n')) {
    if (!line.trim()) continue;
    let event: any;
    try {
      event = JSON.parse(line);
    } catch {
      continue; // cut off when a run is stopped
    }
    // Events from inside a subagent carry the id of the call that started it.
    if (event.type === 'assistant' && !event.parent_tool_use_id) {
      for (const block of event.message?.content ?? []) {
        if (block.type === 'tool_use' && ['Agent', 'Task'].includes(block.name) && block.input?.subagent_type) {
          out.delegated.push(block.input.subagent_type);
        }
      }
    }
    if (event.type === 'result') {
      out.ok = event.subtype === 'success' && !event.is_error;
      out.reply = event.result ?? '';
      out.problem = out.ok ? '' : out.reply || event.subtype;
    }
  }
  return out;
}
