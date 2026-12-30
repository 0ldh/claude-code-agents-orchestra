import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadCatalog, mcnemar, readPlan, score, validateTasks } from './lib.ts';
import type { Task } from './lib.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '../..');
const NAMES = ['code-archaeologist', 'code-reviewer', 'debugger', 'react-expert', 'tech-lead-orchestrator', 'test-automator'];
const temp = mkdtempSync(join(tmpdir(), 'routing-eval-test-'));
after(() => rmSync(temp, { recursive: true, force: true }));

const task = (needs: string[][], more: Partial<Task> = {}): Task => ({ id: 't', group: 'named', lang: 'en', prompt: 'p', needs, ...more });
const planFor = (agents: string) => `📋 EXECUTION PLAN\nAssigned to: @tech-lead-orchestrator\n\nAgent List:\n${agents}\n\n⚠️ AWAITING APPROVAL\nReply "approved"`;

test('tasks.json fits the agents in this checkout', () => {
  const tasks = JSON.parse(readFileSync(join(HERE, 'tasks.json'), 'utf8'));
  assert.deepEqual(validateTasks(tasks, loadCatalog(join(REPO, 'agents')).map((a) => a.name)), []);
});

test('readPlan finds who owns the work', () => {
  const cases: [string, string, string[]][] = [
    ['plain names', planFor('[@react-expert]: fix it'), ['tech-lead-orchestrator', 'react-expert']],
    ['plugin names', planFor('- [@orchestra:react-expert]: fix it'), ['tech-lead-orchestrator', 'react-expert']],
    ['no @', planFor('- `orchestra:react-expert`: fix it\n- debugger — find it'), ['tech-lead-orchestrator', 'react-expert', 'debugger']],
    ['an indented list', planFor('  - @react-expert: fix it\n\t- @debugger - find it\n  1. @test-automator: test it'), ['tech-lead-orchestrator', 'react-expert', 'debugger', 'test-automator']],
    ['Korean headings', '**담당:** @orchestra:react-expert\n\n**에이전트 목록:**\n- [@orchestra:debugger]: 원인 찾기\n\n⚠️ **승인 대기 중**\n@test-automator', ['react-expert', 'debugger']],
    ['an agent inside a to-do', planFor('[@react-expert]: fix it, then hand over to @test-automator'), ['tech-lead-orchestrator', 'react-expert']],
    ['a remark in brackets', 'Assigned to: @Plan (no tech-lead-orchestrator is installed)', []],
    ['no specialist fits', planFor('[@react-expert]: fix it\n[@general-purpose]: the rest'), ['tech-lead-orchestrator', 'react-expert', 'general-purpose']],
  ];
  for (const [name, reply, agents] of cases) assert.deepEqual(readPlan(reply, NAMES)?.agents, agents, name);
  assert.deepEqual(readPlan(planFor('@frontend: build it\n@general-purpose: the rest'), NAMES)?.unknown, ['frontend']);
  // Claude Code's own agents have no prefix.
  for (const reply of ['Assigned to: orchestra:general-purpose', 'Assigned to: @orchestra:general-purpose', 'Agent List:\n- `orchestra:general-purpose`: do it']) {
    assert.deepEqual(readPlan(reply, NAMES), { agents: [], unknown: ['orchestra-general-purpose'] }, reply);
  }
  assert.equal(readPlan('My agent list has only Explore and Plan, no debugger.', NAMES), null);
});

test('score', () => {
  const mission = task([['react-expert'], ['test-automator', 'debugger']], { group: 'mission' });
  const half = score(mission, planFor('@react-expert: a\n@code-reviewer: b'), NAMES, NAMES);
  assert.deepEqual([half.covered, half.hit, half.extras], [1, false, ['code-reviewer']]);
  assert.equal(score(mission, planFor('@react-expert: a\n@debugger: b'), NAMES, NAMES).hit, true);

  const decoy = score(task([['react-expert']], { decoys: ['debugger'] }), planFor('@debugger: a\n@react-expert: b'), NAMES, ['debugger']);
  assert.deepEqual([decoy.hit, decoy.first, decoy.decoy], [true, false, true]);
  assert.deepEqual(decoy.uncallable, ['tech-lead-orchestrator', 'react-expert']);

  // Agents that plan or prepare only count when the request is about that.
  assert.deepEqual(score(task([['code-archaeologist']]), planFor('@code-archaeologist: a'), NAMES, NAMES).first, true);
  assert.deepEqual(score(task([['react-expert']]), planFor('@code-archaeologist: a\n@react-expert: b'), NAMES, NAMES).first, true);
  // general-purpose is right when no specialist fits, and never counts as an extra specialist.
  const nobody = task([['general-purpose']]);
  const fallback = score(nobody, planFor('@general-purpose: a'), NAMES, NAMES);
  assert.deepEqual([fallback.hit, fallback.first, fallback.uncallable], [true, true, []]);
  assert.deepEqual(score(nobody, planFor('@react-expert: a'), NAMES, NAMES).hit, false);
  assert.deepEqual(['general-purpose', 'orchestra:general-purpose', 'Explore'].map((name) => score(nobody, 'Assigned to: @Plan', NAMES, NAMES, [name]).hit), [true, false, false]);
  assert.deepEqual(score(task([['react-expert']]), planFor('@general-purpose: a\n@react-expert: b'), NAMES, NAMES).extras, []);
  // Old checkouts still have merged and removed agents.
  assert.equal(score(task([['ml-engineer']]), 'Assigned to: @mlops-engineer', ['mlops-engineer'], ['mlops-engineer']).hit, true);
  const django = task([['django-expert']]);
  const old = ['devops-engineer', 'django-expert'];
  assert.deepEqual(['django-expert', 'devops-engineer', 'general-purpose'].map((name) => score(django, `Assigned to: @${name}`, old, old).hit), [true, false, false]);
  assert.deepEqual(score(django, 'Assigned to: @django-expert', old, ['devops-engineer']).uncallable, ['django-expert']);
  assert.deepEqual(['django-expert', 'react-expert', 'general-purpose'].map((name) => score(django, `Assigned to: @${name}`, NAMES, NAMES).hit), [false, false, true]);
});

test('mcnemar', () => {
  assert.equal(mcnemar(2, 2), 1);
  assert.equal(mcnemar(0, 3), 0.25);
  assert.equal(mcnemar(1, 9).toFixed(4), '0.0215');
});

const run = (...args: string[]) => spawnSync(process.execPath, [join(HERE, 'eval.ts'), ...args], { encoding: 'utf8' });

test('prepare writes briefs and score reads the replies', () => {
  const dir = join(temp, 'briefs');
  const prepared = run('prepare', '--dir', dir, '--config', `a=${REPO}`, '--config', `b=${REPO}`, '--installed', 'quality-assurance', '--tasks', 'profile-save-fails,ko-playwright-login');
  assert.equal(prepared.status, 0, prepared.stderr);
  const brief = readFileSync(join(dir, 'r001', 'brief.md'), 'utf8');
  assert.match(brief, /^- debugger: /m);
  assert.doesNotMatch(brief, /^- react-expert: /m);

  const { runs } = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  assert.deepEqual(runs[0].requests, runs[1].requests);
  writeFileSync(join(dir, 'r001', 'replies.md'), `### m1\n${planFor('@debugger: a\n@test-automator: b')}\n\n### m2\n${planFor('@debugger: a\n@test-automator: b')}\n`);
  writeFileSync(join(dir, 'r002', 'replies.md'), '### m1\nNo plan, sorry.\n');
  const scored = run('score', '--dir', dir);
  assert.match(scored.stdout, /^\| a \| 100% \(2\/2\) \|/m);
  assert.match(scored.stdout, /^\| b \| 0% \(0\/1\) \|/m);
  assert.match(scored.stdout, /no plan found/);
  assert.match(scored.stderr, /has no reply to m2/);
});

test('run asks claude, leaves failures out and picks up where it stopped', () => {
  // Stands in for claude: fails while the file "down" exists.
  const script = join(temp, 'claude.mjs');
  writeFileSync(script, `
import { existsSync, readdirSync, readFileSync } from 'node:fs';
const args = process.argv.slice(2);
let prompt = '';
for await (const chunk of process.stdin) prompt += chunk;
if (existsSync(${JSON.stringify(join(temp, 'down'))})) { console.error('not signed in'); process.exit(1); }
if (!readFileSync('CLAUDE.md', 'utf8').includes('EXECUTION PLAN')) throw new Error('no framework');
const agents = args.includes('--plugin-dir') || readdirSync('.claude/agents').includes('react-expert.md');
const plan = 'Assigned to: @' + (agents && prompt.includes('React') ? 'react-expert' : 'debugger');
console.log(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Agent', input: { subagent_type: 'orchestra:code-archaeologist' } }] } }));
console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: plan }));
`);
  const windows = process.platform === 'win32';
  const claude = join(temp, windows ? 'claude.cmd' : 'claude');
  writeFileSync(claude, windows ? `@"${process.execPath}" "${script}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`, { mode: 0o755 });

  const args = ['run', '--dir', join(temp, 'cli'), '--config', `now=${REPO}`, '--tasks', 'react-context-rerender,vue-calendar-split', '--claude', claude, '--parallel', '1'];
  mkdirSync(join(temp, 'down'));
  const down = run(...args);
  assert.equal(down.status, 1);
  assert.match(down.stdout, /failed: not signed in/);
  assert.match(down.stderr, /Nothing to score/);

  rmSync(join(temp, 'down'), { recursive: true });
  const up = run(...args);
  assert.match(up.stdout, /^2 of 2 sessions to run/m);
  assert.match(up.stdout, /^\| now \| 50% \(1\/2\) \|/m);
  assert.match(run(...args).stdout, /^0 of 2 sessions to run/m);
  // Without --tasks this would be a different run, so the finished one must not pass for it.
  assert.match(run(...args.toSpliced(args.indexOf('--tasks'), 2)).stderr, /holds a run with other options/);
});
