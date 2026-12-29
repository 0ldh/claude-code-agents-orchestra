#!/usr/bin/env python3
"""Update the plugin manifest and the README tables from the files in agents/.

Claude Code needs every agent file listed in plugin.json. Without the list, an
agent's name would include its folders, as in orchestra:development:mobile:mobile-developer.

    python3 scripts/sync_catalog.py          write the changes
    python3 scripts/sync_catalog.py --check  fail if anything is out of date
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / ".claude-plugin" / "plugin.json"
README = ROOT / "README.md"
START, END = "<!-- agents:start -->", "<!-- agents:end -->"

# Folder in agents/ -> README heading, in README order.
TEAMS = {
    "orchestration": "🧭 Orchestration",
    "architecture": "🏗️ Architecture",
    "development": "💻 Development",
    "language-experts": "✍️ Languages",
    "quality-assurance": "🛡️ Quality assurance",
    "devops-infra": "🚀 DevOps and infrastructure",
    "design": "🎨 Design",
    "content-docs": "📝 Documentation",
    "specialized-domains/data-ai": "🔬 Data and AI",
    "specialized-domains/finance-crypto": "💹 Finance and crypto",
    "specialized-domains/web3": "⛓️ Web3",
    "specialized-tools": "🛠️ Tools and platforms",
}


def read_agent(path):
    """Return the frontmatter of an agent file, or stop with a message that says what to fix."""
    file = path.relative_to(ROOT).as_posix()
    match = re.match(r"---\n(.*?)\n---\n", path.read_text(encoding="utf-8"), re.DOTALL)
    if not match:
        sys.exit(f"{file}: must start with frontmatter between --- lines")
    agent = {"file": file}
    for line in match[1].splitlines():
        key, separator, value = line.partition(":")
        if separator and not line.startswith((" ", "#")):
            agent[key] = value.strip().strip("\"'")
    for key in ("name", "description"):
        if agent.get(key, "") in ("", ">", "|", ">-", "|-"):
            sys.exit(f"{file}: needs a one-line {key}")
    if agent["name"] != path.stem:
        sys.exit(f"{file}: name is {agent['name']}, but the file is called {path.stem}")
    return agent


def team_of(agent):
    folder = agent["file"].removeprefix("agents/").rpartition("/")[0]
    for prefix in TEAMS:
        if f"{folder}/".startswith(f"{prefix}/"):
            return prefix
    sys.exit(f"{agent['file']}: add its folder to TEAMS in scripts/sync_catalog.py")


def tables(agents):
    lines = []
    for prefix, heading in TEAMS.items():
        members = [a for a in agents if team_of(a) == prefix]
        if not members:
            continue
        lines += [f"### {heading}", "", "| Agent | What it does | Model |", "| :-- | :-- | :-- |"]
        for a in members:
            summary = re.split(r"(?<=\.)\s+(?=[A-Z])", a["description"])[0].replace("|", "\\|")
            lines.append(f"| [{a['name']}]({a['file']}) | {summary} | {a.get('model', 'inherit').capitalize()} |")
        lines.append("")
    return "\n".join(lines)


def main():
    agents = [read_agent(p) for p in sorted((ROOT / "agents").rglob("*.md"))]
    names = [a["name"] for a in agents]
    if repeated := {n for n in names if names.count(n) > 1}:
        sys.exit(f"More than one agent is called {', '.join(sorted(repeated))}")

    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    manifest["agents"] = [f"./{a['file']}" for a in agents]
    readme = README.read_text(encoding="utf-8")
    before, _, rest = readme.partition(START)
    _, end, after = rest.partition(END)
    if not end:
        sys.exit(f"README.md: needs {START} and {END}")

    updated = {
        MANIFEST: json.dumps(manifest, indent=2, ensure_ascii=False) + "\n",
        README: f"{before}{START}\n\n{tables(agents)}\n{END}{after}",
    }
    stale = [f for f, text in updated.items() if f.read_text(encoding="utf-8") != text]
    if "--check" in sys.argv[1:]:
        if stale:
            files = " and ".join(f.relative_to(ROOT).as_posix() for f in stale)
            sys.exit(f"{files}: out of date with agents/. Run: python3 scripts/sync_catalog.py")
        print(f"{len(agents)} agents, everything is up to date")
        return
    for f in stale:
        f.write_text(updated[f], encoding="utf-8")
        print(f"Updated {f.relative_to(ROOT).as_posix()}")
    print(f"{len(agents)} agents")


if __name__ == "__main__":
    main()
