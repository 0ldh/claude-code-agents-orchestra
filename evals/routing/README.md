# Routing eval

Does Claude plan with the right agents? This eval sends Claude 84 requests with the workflow in [`CLAUDE.md.example`](../../CLAUDE.md.example) turned on, stops at the approval gate, and checks which agents the plan names. Nothing is built, so it says nothing about how well an agent then does the work.

Run it after you change `CLAUDE.md.example` or an agent's `description`.

## Run it

You need Node.js 22.18 or later and a signed-in `claude`. From the root of the repository, compare your version with `main`, starting with two requests:

```bash
git worktree add --detach ../orchestra-main main
node evals/routing/eval.ts run --dir ../routing-try --config before=../orchestra-main --config after=. --tasks ko-modal-focus,paid-plans
```

For the full test, leave out `--tasks` and give `--dir` a new folder. It sends all 84 requests to each version. Every request is its own Claude Code session and counts toward your usage. If it stops halfway, repeat the same command to continue.

`node evals/routing/eval.ts` lists the options, such as `--model`, or `--installed quality-assurance` to test with one team of agents. `node --test evals/routing/eval.test.ts` checks the eval itself without calling Claude.

If `claude -p` can't sign in, for example in a cloud session, use `prepare` instead of `run`. It writes briefs that a Claude Code session can hand to its subagents, and `score` reads their replies.

## The requests

[`tasks.json`](tasks.json) has five groups. 20 of the 84 requests are in Korean.

| Group | Requests | Example |
| :-- | --: | :-- |
| `named`: names the technology | 18 | Move the validation in our Laravel RegisterController into a form request class. |
| `symptom`: only describes the problem | 18 | Most people give up on step 3 of our 5-step onboarding. |
| `misleading`: its wording points to the wrong agent | 18 | Every component under our React context provider re-renders. (`context` was a keyword for context-manager.) |
| `neighbor`: two agents look plausible | 18 | Set up a standby copy of our MySQL database. (database-admin, not database-optimizer) |
| `mission`: needs several specialists | 12 | Add Stripe subscriptions, a server-rendered pricing page and browser tests. |

In 15 requests, at least one piece of the work has no specialist, such as a change to a Django app. The right answer there is Claude Code's own `general-purpose`. `tasks.json` names the agent that used to do this work, because it's still the right one in an older version that has it.

A second model, which saw the agent definitions but not the expected answers, agreed with every label. Where it named another agent that fits as well, that agent counts too.

## The numbers

- **Right agents in the plan** is the one that matters: every piece of the work has a right agent.
- **Right agent first** and **Decoy first** look only at the first specialist in the plan. The right one may come second for a good reason, such as writing tests before a refactoring.
- **Names an agent it can't call** means the plan would fail when Claude carries it out. `orchestra:general-purpose` is one, because Claude Code's own agents have no prefix.
- The second table compares each version with the first one. A high p or an interval that includes 0 means the gap could be chance.

## Results: six agents removed

In December 2026, six agents were removed, because in a separate comparison they didn't improve Claude's work: accessibility-specialist, defi-strategist, devops-engineer, django-expert, graphql-architect and python-pro. This eval then checked who gets the requests they used to get.

| Plans with every right agent | 45 agents | 39 agents | 39 agents and a clearer rule |
| :-- | --: | --: | --: |
| Sonnet 5.6 | 84 of 84 | 79 of 84 | 84 of 84 |
| Haiku 5.5 | 84 of 84 | 78 of 84 | 84 of 84 |

"If none fits, use `general-purpose`" wasn't enough. Haiku gave some of the work to a neighbor, such as a GraphQL field to the REST architect. Sonnet mostly wrote `orchestra:general-purpose`, which doesn't exist. "Choosing a specialist" in `CLAUDE.md.example` now names the fields without a specialist and says who gets their work.

## Results: the Agent Orchestra Index

Until December 2026, `CLAUDE.md.example` held an index: every agent with its file path, tags and trigger keywords, about 3,800 tokens in each session. This eval was built to find out if it helps.

**It doesn't once the agents are installed.** Claude Code already shows Claude each agent's name and description, and Claude never missed the right one.

| Plans with every right agent | With the index | Without it |
| :-- | --: | --: |
| Sonnet 5.6, old descriptions | 72 of 72 | 72 of 72 |
| Haiku 5.5, old descriptions | 72 of 72 | 72 of 72 |
| Opus 5.6, old descriptions, the two hardest groups | 36 of 36 | 36 of 36 |
| Sonnet 5.6, new descriptions | 84 of 84 | 84 of 84 |
| Haiku 5.5, new descriptions | 84 of 84 | 84 of 84 |

In the last two rows, "without" is the short section that replaced the index, "Choosing a specialist". The first three rows leave the section out and have no missions.

**It only helped when the agents weren't installed** and Claude could merely read the `agents/` folder: 72 of 72 with the index, 12 of 72 without. But a plan like that names agents Claude can't call. The new section has Claude say that they are missing instead:

| Replies that link to the install steps, 24 requests each | With the index | New section |
| :-- | --: | --: |
| No agents installed | 0 | 24 |
| No agents installed, `agents/` in the working directory | not tested | 24 |
| Only the quality-assurance team installed | 0 | 0, as it should be |

### Limits

- Subagents stood in for the main conversation, because `claude -p` couldn't sign in where this ran. Each one answered up to 12 requests in a row. In a check with 8 requests, one per subagent, the plans were right as well.
- With no misses in 84 requests, a difference of up to about 4 percentage points could still be hidden.
- The clearer rule was written after seeing which plans missed, and then tested on the same requests. On others it may help less.
- The right agent isn't always listed first, because tests or data preparation can come before it. It was first in 79 plans with the index and 81 without for Sonnet, 75 and 72 for Haiku. Both gaps are within chance (p = 0.50 and 0.25).
- Claude wrote the requests, the labels and the plans.
