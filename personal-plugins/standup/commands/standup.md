---
description: Summarize recent git activity into a short standup update
argument-hint: [since, e.g. "2 days ago" (default: "1 day ago")]
allowed-tools: Bash(git log:*), Bash(git status:*), Bash(git branch:*), Bash(git rev-parse:*)
---

Write a short standup update for this repository.

Time window: $ARGUMENTS (if empty, use "1 day ago").

Steps:
1. Run `git rev-parse --abbrev-ref HEAD` to get the current branch.
2. Run `git log --since="<window>" --no-merges --pretty=format:'%h %s' --all` to list recent commits. Use the window from above.
3. Run `git status --short` to list uncommitted work.

Then reply with exactly these sections, in plain bullet points, no preamble:

**Done**
- Group the commits into 2 to 5 themes. Name the theme, not each commit.

**In progress**
- Uncommitted changes from `git status`, or "Nothing uncommitted".

**Next / blockers**
- Write "None noted" unless a commit message or file clearly signals a blocker or follow-up.

Keep the whole update under 120 words. Do not invent commits, files or blockers that the commands did not show.
