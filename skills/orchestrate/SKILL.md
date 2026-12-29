---
name: orchestrate
description: Plan a task with the orchestra specialists, wait for approval, then delegate each step.
argument-hint: <task>
disable-model-invocation: true
---

Run the task below with the orchestration framework at the end of this message. The specialists it names are installed as `orchestra:<name>` subagents. Keep following the framework for the rest of this conversation, until the user asks you to stop.

Task: $ARGUMENTS

If no task is given, ask the user what they want to build or fix.

@"${CLAUDE_PLUGIN_ROOT}/CLAUDE.md.example"
