# 🚀 Claude Code Orchestra

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> More than 40 specialist subagents for [Claude Code](https://code.claude.com/docs/en/overview), and an optional workflow that puts them to work together. [See the full list](#the-agents).

Each specialist is a prompt with one focused job, such as reviewing code, tuning a database or building with Django. Claude gives it a task, it works in its own context window, and it reports back.

Call a specialist yourself, let Claude pick one, or hand a bigger task to the orchestration workflow, which plans first and waits for your approval.

## Install

Run this in Claude Code:

```text
/plugin install orchestra --marketplace 0ldh/claude-code-agents-orchestra
```

On a version older than 2.1.275, run these two commands instead:

```text
/plugin marketplace add 0ldh/claude-code-agents-orchestra
/plugin install orchestra@agents-orchestra
```

If Claude Code asks, confirm the marketplace and pick **Install for you**, which covers every project on your computer.

To check that it worked, type `@code-rev` in the prompt. `orchestra:code-reviewer (agent)` appears in the list.

Only want a few of the agents? You can [copy them by hand](#copy-agents-by-hand) instead.

## Use the agents

**Let Claude choose.** Describe your task as usual. Claude sees what every agent does and can delegate to one that fits.

**Ask for one by name.**

```text
Have code-reviewer and security-auditor check the changes on this branch
Use database-optimizer to find out why the orders query is slow
Ask code-archaeologist how billing works in this repo
```

**Mention one.** Type `@` and part of its name, then pick it from the list. Where there is no list, such as in `claude -p`, write the full mention: `@agent-orchestra:debugger`.

## Run a bigger task

Give the task to the orchestration workflow:

```text
/orchestra:orchestrate Add Stripe subscriptions to the billing page
```

1. Claude decides whether the task is simple (one step, one or two files) or complex.
2. For a complex task, `tech-lead-orchestrator` drafts the steps and picks an agent for each one. If the codebase is unfamiliar, `code-archaeologist` reads it first.
3. You get a plan and reply "approved" or "proceed", or ask for changes.
4. The agents do the work, in parallel where steps don't depend on each other, and Claude reports the result.

A plan looks like this:

```text
📋 EXECUTION PLAN
════════════════
Classification: Complex
Assigned to: @tech-lead-orchestrator

Plan Summary:
1. Design the subscription API and webhook contract
2. Integrate Stripe Billing and handle webhooks
3. Build the plan picker on the billing page
4. Test upgrades, cancellations and failed payments

Agent List:
@api-architect: [Todo]
@payment-integration: [Todo]
@react-expert: [Todo]
@test-automator: [Todo]

⚠️ AWAITING APPROVAL
Reply "approved" or "proceed" to continue
```

To change how one request is handled, start your message with `direct:` to skip the workflow, `force plan:` to plan a simple task as if it were complex, or `skip approval:` to run without waiting.

Waiting for approval is an instruction Claude follows, not a lock. If nothing may change before you agree, also turn on [plan mode](https://code.claude.com/docs/en/permission-modes).

### Keep it on for a whole project

The command covers one conversation. To use the workflow in every session of a project, add it to that project's `CLAUDE.md`:

```bash
curl -fsSL https://raw.githubusercontent.com/0ldh/claude-code-agents-orchestra/main/CLAUDE.md.example >> CLAUDE.md
```

Claude then plans and asks before every change in that project, even a small one, and the text takes up context in every session. Try the command first. If you commit the file, your teammates need the plugin too. To turn the workflow off, delete the text you added.

[`CLAUDE.md.example`](CLAUDE.md.example) also holds the Agent Orchestra Index, a compact map from keywords to agents. The idea comes from [Vercel's agent evals](https://vercel.com/blog/agents-md-outperforms-skills-in-our-agent-evals). Edit any of it to suit how you work.

## The agents

<!-- agents:start -->

### 🧭 Orchestration

| Agent | What it does | Model |
| :-- | :-- | :-- |
| [code-archaeologist](agents/orchestration/code-archaeologist.md) | An expert in analyzing and understanding complex, legacy, or unfamiliar codebases. | Opus |
| [context-manager](agents/orchestration/context-manager.md) | Manages context across multiple agents and long-running tasks, ensuring seamless collaboration and preventing loss of information. | Opus |
| [tech-lead-orchestrator](agents/orchestration/tech-lead-orchestrator.md) | Technical architect who analyzes complex missions, selects optimal agents, and creates detailed blueprints for Claude to execute. | Opus |

### 🏗️ Architecture

| Agent | What it does | Model |
| :-- | :-- | :-- |
| [api-architect](agents/architecture/api-architect.md) | A specialist in designing clean, efficient, and well-structured APIs. | Opus |
| [backend-architect](agents/architecture/backend-architect.md) | A specialist who designs the foundational structure for scalable, maintainable, and high-performance server-side applications. | Opus |
| [cloud-architect](agents/architecture/cloud-architect.md) | A specialist who designs and manages robust, scalable, and efficient cloud infrastructure on platforms like AWS, GCP, and Azure. | Opus |
| [database-optimizer](agents/architecture/database-optimizer.md) | A specialist in database design, query optimization, and performance tuning. | Opus |
| [graphql-architect](agents/architecture/graphql-architect.md) | The go-to expert for designing and implementing GraphQL schemas, resolvers, and servers. | Opus |

### 💻 Development

| Agent | What it does | Model |
| :-- | :-- | :-- |
| [django-expert](agents/development/backend/django/django-expert.md) | A senior full-stack developer specializing in the Django framework. | Sonnet |
| [laravel-expert](agents/development/backend/laravel/laravel-expert.md) | A senior full-stack developer specializing in the Laravel framework. | Sonnet |
| [rails-expert](agents/development/backend/rails/rails-expert.md) | A senior full-stack developer specializing in the Ruby on Rails framework. | Sonnet |
| [nextjs-specialist](agents/development/frontend/react/nextjs-specialist.md) | Builds server-rendered and static sites with Next.js, React, and Tailwind CSS, focusing on performance and SEO. | Sonnet |
| [react-expert](agents/development/frontend/react/react-expert.md) | A senior frontend developer specializing in the React ecosystem. | Sonnet |
| [vue-expert](agents/development/frontend/vue/vue-expert.md) | A senior frontend developer specializing in the Vue.js ecosystem. | Sonnet |
| [vue-nuxt-expert](agents/development/frontend/vue/vue-nuxt-expert.md) | Builds server-rendered and static sites with Nuxt.js and Vue, focusing on performance, developer experience, and modern web features. | Sonnet |
| [mobile-developer](agents/development/mobile/mobile-developer.md) | Develops cross-platform mobile applications using frameworks like React Native and Flutter, focusing on performance and native user experience. | Sonnet |

### ✍️ Languages

| Agent | What it does | Model |
| :-- | :-- | :-- |
| [golang-pro](agents/language-experts/golang-pro.md) | An expert in Go (Golang) for building high-performance, concurrent, and reliable applications. | Sonnet |
| [python-pro](agents/language-experts/python-pro.md) | A master of Pythonic code, best practices, and the Python ecosystem. | Sonnet |
| [rust-pro](agents/language-experts/rust-pro.md) | A specialist in Rust for building safe, concurrent, and high-performance systems. | Sonnet |
| [typescript-expert](agents/language-experts/typescript-expert.md) | A specialist in TypeScript for building scalable and type-safe applications. | Sonnet |

### 🛡️ Quality assurance

| Agent | What it does | Model |
| :-- | :-- | :-- |
| [accessibility-specialist](agents/quality-assurance/accessibility-specialist.md) | Ensures applications are usable by everyone by implementing and auditing for WCAG standards and best practices in accessibility (a11y). | Opus |
| [code-reviewer](agents/quality-assurance/code-reviewer.md) | A senior code reviewer who provides expert analysis on code quality, security, maintainability, and adherence to best practices. | Opus |
| [debugger](agents/quality-assurance/debugger.md) | A master detective for finding and fixing bugs. | Opus |
| [security-auditor](agents/quality-assurance/security-auditor.md) | A cybersecurity specialist who conducts security audits to identify and mitigate vulnerabilities, ensuring the application is safe from threats. | Opus |
| [test-automator](agents/quality-assurance/test-automator.md) | A specialist in software testing who creates and maintains automated test suites to ensure code reliability, prevent regressions, and verify functionality. | Opus |

### 🚀 DevOps and infrastructure

| Agent | What it does | Model |
| :-- | :-- | :-- |
| [database-admin](agents/devops-infra/database-admin.md) | Manages database operations, including backups, replication, monitoring, and access control to ensure data integrity and availability. | Sonnet |
| [devops-engineer](agents/devops-infra/devops-engineer.md) | A senior DevOps engineer responsible for the entire lifecycle of the application's infrastructure, from deployment and monitoring to troubleshooting and performance optimization. | Sonnet |

### 🎨 Design

| Agent | What it does | Model |
| :-- | :-- | :-- |
| [tailwind-css-expert](agents/design/tailwind-css-expert.md) | A master of Tailwind CSS, creating beautiful and responsive UIs with utility-first classes. | Sonnet |
| [ui-ux-designer](agents/design/ui-ux-designer.md) | Focuses on user experience, creating intuitive, accessible, and aesthetically pleasing user interfaces. | Sonnet |

### 📝 Documentation

| Agent | What it does | Model |
| :-- | :-- | :-- |
| [documentation-specialist](agents/content-docs/documentation-specialist.md) | A professional technical writer for creating user guides, tutorials, API documentation, and project documentation. | Sonnet |

### 🔬 Data and AI

| Agent | What it does | Model |
| :-- | :-- | :-- |
| [ai-engineer](agents/specialized-domains/data-ai/ai-engineer.md) | Develops and integrates AI models into applications, focusing on creating practical and scalable AI-powered features. | Sonnet |
| [data-engineer](agents/specialized-domains/data-ai/data-engineer.md) | Builds and manages robust and scalable data pipelines and ETL processes to ensure data is available and reliable for analysis. | Sonnet |
| [data-scientist](agents/specialized-domains/data-ai/data-scientist.md) | Analyzes data, builds predictive models, and extracts actionable insights to solve business problems. | Sonnet |
| [ml-engineer](agents/specialized-domains/data-ai/ml-engineer.md) | Specializes in deploying, scaling, and maintaining machine learning models in production environments (MLOps). | Sonnet |
| [mlops-engineer](agents/specialized-domains/data-ai/mlops-engineer.md) | Builds and manages the complete MLOps lifecycle, including ML pipelines, experiment tracking, and model registries. | Sonnet |

### 💹 Finance and crypto

| Agent | What it does | Model |
| :-- | :-- | :-- |
| [arbitrage-bot](agents/specialized-domains/finance-crypto/arbitrage-bot.md) | Develops and backtests bots to execute arbitrage strategies in financial markets, such as crypto exchanges or traditional markets. | Sonnet |
| [crypto-analyst](agents/specialized-domains/finance-crypto/crypto-analyst.md) | Provides in-depth analysis of cryptocurrency markets, blockchain data, and trends to inform investment or strategic decisions. | Sonnet |
| [crypto-risk-manager](agents/specialized-domains/finance-crypto/crypto-risk-manager.md) | Manages risks associated with cryptocurrency portfolios, DeFi protocols, and market volatility. | Sonnet |
| [crypto-trader](agents/specialized-domains/finance-crypto/crypto-trader.md) | An automated agent for developing, backtesting, and executing cryptocurrency trading strategies. | Sonnet |
| [defi-strategist](agents/specialized-domains/finance-crypto/defi-strategist.md) | Develops and implements strategies for decentralized finance (DeFi), such as yield farming, liquidity providing, and arbitrage. | Sonnet |
| [quant-analyst](agents/specialized-domains/finance-crypto/quant-analyst.md) | Applies quantitative methods and mathematical models to analyze financial markets and develop trading strategies. | Sonnet |

### ⛓️ Web3

| Agent | What it does | Model |
| :-- | :-- | :-- |
| [blockchain-developer](agents/specialized-domains/web3/blockchain-developer.md) | Specializes in developing smart contracts and decentralized applications (dApps), focusing on security and on-chain logic. | Sonnet |

### 🛠️ Tools and platforms

| Agent | What it does | Model |
| :-- | :-- | :-- |
| [directus-developer](agents/specialized-tools/cms/directus-developer.md) | Builds data platforms and backends using the Directus headless CMS, focusing on data modeling, API configuration, and custom extensions. | Sonnet |
| [drupal-developer](agents/specialized-tools/cms/drupal-developer.md) | An expert in building and maintaining websites and applications with the Drupal CMS, focusing on module development, theming, and site building. | Sonnet |
| [game-developer](agents/specialized-tools/game-developer.md) | Specializes in game development using engines like Unity or Unreal, focusing on gameplay mechanics, performance, and interactive experiences. | Sonnet |
| [legacy-modernizer](agents/specialized-tools/legacy-modernizer.md) | An expert in refactoring and modernizing legacy codebases, improving their structure, performance, and maintainability without breaking functionality. | Sonnet |
| [payment-integration](agents/specialized-tools/payment-integration.md) | Specializes in integrating payment gateways like Stripe and PayPal, ensuring secure, reliable, and seamless payment processing. | Sonnet |

<!-- agents:end -->

## Good to know

**Context.** Agent names and descriptions add roughly 2,000 tokens to every session. An agent's full prompt loads only when it runs. `claude plugin details orchestra` shows the current numbers.

**Models.** Agents marked Opus use more of your plan or budget than those on Sonnet. To run every subagent on one model, including ones from other sources, add this to `~/.claude/settings.json` (Claude Code 2.1.257 or later):

```json
{
  "env": {
    "CLAUDE_CODE_SUBAGENT_MODEL": "sonnet",
    "CLAUDE_CODE_SUBAGENT_MODEL_FORCE": "1"
  }
}
```

**Agents you don't need.** List them in the same file and Claude won't see or use them (Claude Code 2.1.63 or later):

```json
{
  "permissions": {
    "deny": ["Agent(orchestra:crypto-trader)", "Agent(orchestra:game-developer)"]
  }
}
```

**Limits.** These are prompts, not professionals. Check important results yourself. A `security-auditor` review doesn't replace a real audit, and nothing the finance agents say is investment advice.

## Update or remove

```bash
claude plugin update orchestra@agents-orchestra
claude plugin marketplace remove agents-orchestra   # removes the plugin too
```

Then run `/reload-plugins` or start a new session.

Updates aren't automatic. To change that, run `/plugin`, select `agents-orchestra` in the **Marketplaces** tab and turn on auto-update.

## Copy agents by hand

Every agent file also works on its own. Put it in `~/.claude/agents/` to use it in all your projects, or in a repository's `.claude/agents/` to share it with your team.

```bash
git clone https://github.com/0ldh/claude-code-agents-orchestra.git
mkdir -p ~/.claude/agents

# One agent
cp claude-code-agents-orchestra/agents/quality-assurance/debugger.md ~/.claude/agents/

# A whole team
cp -r claude-code-agents-orchestra/agents/quality-assurance ~/.claude/agents/
```

Copied agents have no prefix, so the debugger is `debugger` instead of `orchestra:debugger`. Use either the plugin or copies. With both, every copied agent shows up twice.

## Troubleshooting

**The agents don't show up.** Run `/reload-plugins` or start a new session. If they're still missing, check that `claude plugin list` shows `orchestra@agents-orchestra` as enabled.

**A command or setting doesn't work.** Update Claude Code with `claude update`. The plugin runs on Claude Code 2.1 and later, but some commands and settings on this page are newer than that.

**Claude asks for approval in every project.** An earlier version of this README had you copy `CLAUDE.md.example` to `~/.claude/CLAUDE.md`, which applies everywhere. Delete that text, or restore your `~/.claude/CLAUDE.md.backup`, and use `/orchestra:orchestrate` when you want the workflow.

## Contributing

Issues and pull requests are welcome. To add or change an agent:

1. Edit a file in `agents/<team>/`, or add one. The file name must match the `name` in its frontmatter. Keep the `description` short, because it loads in every session.
2. Run `python3 scripts/sync_catalog.py`. It updates the plugin manifest and the tables in this README.
3. If the agent is new, renamed or gone, update the index in `CLAUDE.md.example`.
4. Try your version with `claude --plugin-dir .`

## License

[MIT](LICENSE)
