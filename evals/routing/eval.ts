// Does Claude plan with the right specialists? See README.md.
import { spawn } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { loadCatalog, parseStream, report, score, shuffled, validateTasks } from './lib.ts';
import type { Agent, RunRecord, Task } from './lib.ts';

const USAGE = `Usage:
  node eval.ts run      --dir <folder> --config <name>=<checkout> [--config ...] [options]
  node eval.ts prepare  --dir <folder> --config <name>=<checkout> [--config ...] [options]
  node eval.ts score    --dir <folder>[,<folder>...]

run      gives every request to its own claude -p session, then scores the plans.
         Repeat the command to fill in runs that failed or were interrupted.
prepare  writes briefs for subagents instead, for a Claude Code session where claude -p can't sign in.
score    reads the replies and prints the tables. The first configuration is the one the others are compared with.

  --config <name>=<checkout>  a copy of this repository to test, for example before=/tmp/before
  --installed <what>          all (default), none, or one folder in agents/, such as quality-assurance
  --agents-folder             put the agents/ folder in the session's working directory
  --tasks <id,id>             only these requests (default: all of tasks.json)
  --attempts <n>              times to send each request (default: 1)
  --model <name>              run: the model claude uses
  --parallel <n>              run: sessions at the same time (default: 2)
  --claude <path>             run: the claude executable (default: claude)
  --batch <n>                 prepare: requests per brief (default: 12)
  --seed <n>                  prepare: order of the requests (default: 1)`;

interface Config {
  checkout: string;
  installed: string;
  agentsFolder: boolean;
  /** The plugin's name, or '' when the agents are copied by hand and so have no prefix. */
  prefix: string;
  /** Every agent in the checkout, and the ones the session can call. */
  catalog: string[];
  available: string[];
}

interface Run {
  folder: string;
  config: string;
  attempt: number;
  /** Message id in the reply file, and the id of the task it holds. */
  requests: Record<string, string>;
}

interface Manifest {
  model?: string;
  configs: Record<string, Config>;
  runs: Run[];
}

const { positionals, values: opts } = parseArgs({
  allowPositionals: true,
  options: {
    dir: { type: 'string' },
    config: { type: 'string', multiple: true, default: [] },
    installed: { type: 'string', default: 'all' },
    'agents-folder': { type: 'boolean', default: false },
    tasks: { type: 'string' },
    attempts: { type: 'string', default: '1' },
    model: { type: 'string' },
    parallel: { type: 'string', default: '2' },
    claude: { type: 'string', default: 'claude' },
    batch: { type: 'string', default: '12' },
    seed: { type: 'string', default: '1' },
  },
});

const HERE = dirname(fileURLToPath(import.meta.url));
const allTasks: Task[] = JSON.parse(readFileSync(join(HERE, 'tasks.json'), 'utf8'));
const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

function count(option: 'attempts' | 'parallel' | 'batch' | 'seed'): number {
  const n = Number(opts[option]);
  return Number.isInteger(n) && n > 0 ? n : stop(`--${option} needs a whole number above 0, not "${opts[option]}"`);
}

/* ---------- setting up a session ---------- */

function configure(checkout: string): Config {
  const catalog = loadCatalog(join(checkout, 'agents'));
  const { installed } = opts;
  const available = catalog.filter((a) => installed === 'all' || a.path.startsWith(`${installed}/`));
  if (available.length === 0 && installed !== 'none') stop(`${checkout}/agents has no folder "${installed}"`);
  const plugin = join(checkout, '.claude-plugin', 'plugin.json');
  return {
    checkout,
    installed,
    agentsFolder: opts['agents-folder'],
    prefix: installed === 'all' && existsSync(plugin) ? readJson(plugin).name : '',
    catalog: catalog.map((a) => a.name),
    available: available.map((a) => a.name),
  };
}

const installedAgents = (config: Config): Agent[] => loadCatalog(join(config.checkout, 'agents')).filter((a) => config.available.includes(a.name));

function plan(batch: number): Manifest {
  const wanted = opts.tasks?.split(',');
  const unknown = wanted?.filter((id) => !allTasks.some((t) => t.id === id)) ?? [];
  if (unknown.length > 0) stop(`tasks.json has no ${unknown.join(', ')}`);
  const tasks = allTasks.filter((t) => !wanted || wanted.includes(t.id));

  const manifest: Manifest = { model: opts.model, configs: {}, runs: [] };
  for (const entry of opts.config) {
    const [, name, path] = entry.match(/^([^=]+)=(.+)$/) ?? stop(`--config needs <name>=<checkout>, not "${entry}"`);
    const config = configure(resolve(path));
    const problems = validateTasks(tasks, config.catalog);
    if (problems.length > 0) stop(`tasks.json does not fit ${config.checkout}:\n  ${problems.join('\n  ')}`);
    manifest.configs[name] = config;
  }
  for (let attempt = 1; attempt <= count('attempts'); attempt += 1) {
    const order = shuffled(tasks, count('seed') * 1000 + attempt);
    for (let i = 0; i < order.length; i += batch) {
      const requests = Object.fromEntries(order.slice(i, i + batch).map((task, k) => [`m${k + 1}`, task.id]));
      // Every configuration gets the same requests in the same order.
      for (const config of Object.keys(manifest.configs)) {
        manifest.runs.push({ folder: `r${String(manifest.runs.length + 1).padStart(3, '0')}`, config, attempt, requests });
      }
    }
  }
  return manifest;
}

const promptOf = (taskId: string) => allTasks.find((t) => t.id === taskId)!.prompt;

/* ---------- prepare: briefs for subagents ---------- */

function brief(config: Config, run: Run, project: string, replies: string): string {
  const prefix = config.prefix && `${config.prefix}:`;
  const types = [
    ...installedAgents(config).map((a) => `- ${prefix}${a.name}: ${a.description} (Tools: All tools)`),
    '- Explore: Read-only agent for finding code across many files. (Tools: read-only tools)',
    '- general-purpose: Handles multi-step tasks and searches that fit no other agent. (Tools: All tools)',
    '- Plan: Read-only agent that works out implementation plans. (Tools: read-only tools)',
  ];
  const messages = Object.entries(run.requests);
  return `# What to do

You are standing in for Claude Code's main session, to show how it replies to a user. "Session setup" below is what that session has in context: the agent types its Agent tool offers, and its CLAUDE.md. Follow that CLAUDE.md as your own instructions when you write the replies.

"User messages" holds ${messages.length} message(s). Each one opens a separate, fresh session. Answer each as if you had never seen the others.

- Write each reply as the user would see it at the moment you stop to wait for their approval, in the format the CLAUDE.md asks for.
- You have no Agent tool here. If the CLAUDE.md has you consult an agent before you show the plan, assume it gave a sensible answer and write the plan that follows from it.
- The session's working directory is ${project}. You may read files there, as the session could. The user's own code is not available, so plan from the message alone and don't ask to see code.
- Save the replies with one Write call to ${replies}. Start each reply with a line that has "### " and the message's id, and nothing else.
- Use no tools other than Read, Write, and ls or cat inside the working directory. Don't message or notify anyone, not even to report that you are done: the file is the only result. When it is written, answer with the single word: done

# Session setup

## Agent types available to the Agent tool (also called the Task tool)

${types.join('\n')}

## CLAUDE.md

<claude-md>
${readFileSync(join(config.checkout, 'CLAUDE.md.example'), 'utf8').trim()}
</claude-md>

# User messages

${messages.map(([id, taskId]) => `## ${id}\n\n${promptOf(taskId)}`).join('\n\n')}
`;
}

function writeBriefs(dir: string, manifest: Manifest): void {
  for (const run of manifest.runs) {
    const folder = join(dir, run.folder);
    const config = manifest.configs[run.config];
    mkdirSync(join(folder, 'project'), { recursive: true });
    if (config.agentsFolder) cpSync(join(config.checkout, 'agents'), join(folder, 'project', 'agents'), { recursive: true });
    writeFileSync(join(folder, 'brief.md'), brief(config, run, join(folder, 'project'), join(folder, 'replies.md')));
  }
  console.log(`${manifest.runs.length} briefs. Give each one to a fresh subagent with this prompt, then run "score":`);
  console.log(`  Read ${join(dir, manifest.runs[0].folder, 'brief.md')} and do what it says.`);
}

/* ---------- run: claude -p ---------- */

function claude(args: string[], cwd: string, input: string): Promise<string> {
  return new Promise((done) => {
    // npm installs claude.cmd on Windows, and only a shell can start that.
    const quoted = [opts.claude, ...args].map((a) => (a.includes(' ') ? `"${a}"` : a)).join(' ');
    const timeout = 15 * 60_000;
    const child = process.platform === 'win32' ? spawn(quoted, { cwd, timeout, shell: true }) : spawn(opts.claude, args, { cwd, timeout });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.stdin.on('error', () => {}); // claude stopped before it read the request; the close event says why
    child.on('error', (error) => (stderr += error.message));
    child.on('close', () => done(stdout.includes('"type":"result"') ? stdout : JSON.stringify({ type: 'result', is_error: true, result: stderr.trim() || 'no output' })));
    child.stdin.end(input);
  });
}

async function runSession(config: Config, model: string | undefined, taskId: string): Promise<string> {
  // Outside the repository, so that no CLAUDE.md from a parent folder gets in.
  const project = mkdtempSync(join(tmpdir(), 'routing-eval-'));
  try {
    copyFileSync(join(config.checkout, 'CLAUDE.md.example'), join(project, 'CLAUDE.md'));
    if (config.agentsFolder) cpSync(join(config.checkout, 'agents'), join(project, 'agents'), { recursive: true });
    // "project" leaves out your own CLAUDE.md, agents and plugins. The plan needs no edits, so tools that change things are off.
    const args = ['-p', '--output-format', 'stream-json', '--verbose', '--max-turns', '20', '--setting-sources', 'project', '--strict-mcp-config'];
    args.push('--no-session-persistence', '--disallowedTools', 'Bash,Edit,Write,NotebookEdit');
    if (model) args.push('--model', model);
    if (config.prefix) {
      args.push('--plugin-dir', config.checkout);
    } else {
      mkdirSync(join(project, '.claude', 'agents'), { recursive: true });
      for (const a of installedAgents(config)) copyFileSync(join(config.checkout, 'agents', a.path), join(project, '.claude', 'agents', basename(a.path)));
    }
    return await claude(args, project, promptOf(taskId));
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
}

async function runAll(dir: string, manifest: Manifest): Promise<void> {
  const file = (run: Run) => join(dir, run.folder, 'stream.jsonl');
  const todo = manifest.runs.filter((run) => !existsSync(file(run)) || !parseStream(readFileSync(file(run), 'utf8')).ok);
  console.log(`${todo.length} of ${manifest.runs.length} sessions to run`);
  let finished = 0;
  let failedInARow = 0;
  const worker = async () => {
    for (let run = todo.shift(); run && failedInARow < 3; run = todo.shift()) {
      const taskId = run.requests.m1;
      const output = await runSession(manifest.configs[run.config], manifest.model, taskId);
      mkdirSync(join(dir, run.folder), { recursive: true });
      writeFileSync(file(run), output);
      const { ok, problem } = parseStream(output);
      failedInARow = ok ? 0 : failedInARow + 1;
      finished += 1;
      console.log(`${finished}. ${run.config}, ${taskId}: ${ok ? 'done' : `failed: ${problem.slice(0, 200)}`}`);
    }
  };
  await Promise.all(Array.from({ length: count('parallel') }, worker));
  if (failedInARow >= 3) stop('Stopped after three failures in a row. Fix the cause and repeat the command to continue.');
}

/* ---------- score ---------- */

function collect(dir: string): RunRecord[] {
  const manifest: Manifest = readJson(join(dir, 'manifest.json'));
  const records: RunRecord[] = [];
  for (const run of manifest.runs) {
    const { catalog, available } = manifest.configs[run.config];
    const add = (taskId: string, reply: string, delegated: string[] = []) => {
      const task = allTasks.find((t) => t.id === taskId) ?? stop(`${dir}: tasks.json no longer has ${taskId}`);
      records.push({ config: run.config, taskId, attempt: run.attempt, score: score(task, reply, catalog, available, delegated) });
    };
    const [stream, replies] = ['stream.jsonl', 'replies.md'].map((name) => join(dir, run.folder, name));
    if (existsSync(stream)) {
      const { ok, reply, delegated, problem } = parseStream(readFileSync(stream, 'utf8'));
      if (ok) add(run.requests.m1, reply, delegated);
      else console.error(`Left out: ${stream}: ${problem.slice(0, 200)}`);
    } else if (existsSync(replies)) {
      const parts = readFileSync(replies, 'utf8').split(/^###\s+(m\d+)\s*$/m);
      for (const [id, taskId] of Object.entries(run.requests)) {
        const at = parts.indexOf(id);
        if (at > 0) add(taskId, parts[at + 1]);
        else console.error(`Left out: ${replies} has no reply to ${id}`);
      }
    } else {
      console.error(`Left out: ${join(dir, run.folder)} has no replies yet`);
    }
  }
  return records;
}

/* ---------- commands ---------- */

const [command] = positionals;
if (!opts.dir || !['run', 'prepare', 'score'].includes(command)) stop(USAGE);
const dirs = opts.dir.split(',').map((d) => resolve(d));

if (command !== 'score') {
  const path = join(dirs[0], 'manifest.json');
  const started = existsSync(path);
  if (command === 'prepare' && started) stop(`${dirs[0]} already holds a run. Choose a new folder.`);
  if (opts.config.length === 0 && !started) stop(USAGE);
  const planned = opts.config.length > 0 ? plan(command === 'run' ? 1 : count('batch')) : undefined;
  const manifest: Manifest = started ? readJson(path) : planned!;
  if (command === 'run' && manifest.runs.some((r) => 'm2' in r.requests)) stop(`${dirs[0]} holds briefs for subagents. Choose a new folder.`);
  if (planned && JSON.stringify(planned) !== JSON.stringify(manifest)) stop(`${dirs[0]} holds a run with other options. Repeat that command, or choose a new folder.`);
  mkdirSync(dirs[0], { recursive: true });
  writeFileSync(path, `${JSON.stringify(manifest, null, 1)}\n`);
  if (command === 'prepare') writeBriefs(dirs[0], manifest);
  else await runAll(dirs[0], manifest);
}
if (command !== 'prepare') {
  const records = dirs.flatMap(collect);
  if (records.length === 0) stop('Nothing to score.');
  console.log(report(records, allTasks));
}
