# standup

A Claude Code plugin with one slash command, `/standup`, that turns recent git activity into a short standup update.

## Install (local)

From inside Claude Code in this repo:

```
/plugin marketplace add ./personal-plugins
/plugin install standup@personal-plugins
```

If the marketplace step fails in your Claude Code version, check `/plugin` for the current way to load a local plugin directory.

## Use

```
/standup              # last 1 day
/standup "3 days ago" # custom window
```
