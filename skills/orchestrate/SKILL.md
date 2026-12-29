---
name: orchestrate
description: Plan a task with the orchestra specialists, wait for approval, then delegate each step.
argument-hint: <task>
disable-model-invocation: true
---

Run the task below with the orchestration framework at the end of this message. Keep following the framework for the rest of this conversation, until the user asks you to stop.

Task: $ARGUMENTS

If no task is given, ask the user what they want to build or fix.

This plugin installs the specialists as subagents, so read the framework this way:

- `@name` means the subagent `orchestra:name`. Pass `orchestra:name` as the subagent type when you delegate.
- Don't open the agent files to plan. Each subagent already has its full prompt, and your list of available agents describes what each one does.

@"${CLAUDE_PLUGIN_ROOT}/CLAUDE.md.example"
