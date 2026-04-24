# 🦞 PR Watchdog — OpenClaw Skill

Monitor your GitHub pull requests and get smart Telegram alerts when something needs your attention. No dashboards. No tab switching. Just a message.

## What it alerts on

- 🔴 CI failed (or recovered)
- 💬 New review comments or change requests
- ✅ PR approved and ready to merge
- ⏳ PR gone stale (no activity past your threshold)

## Reply to take action

| Reply | Action |
|---|---|
| `reply 42 Sounds good, will fix` | Post a review comment on PR #42 |
| `merge 42` | Squash-merge PR #42 |
| `close 42` | Close PR #42 |
| `remind 42 in 2h` | Snooze stale alert for 2 hours |
| `status` | Summary of all open PRs |

---

## Setup

### Prerequisites

- Node.js 22.16+ (Node 24 recommended)
- [OpenClaw](https://openclaw.ai) installed and running
- Telegram account

---

### Step 1 — Install OpenClaw

```bash
npm install -g openclaw@latest
openclaw onboard --install-daemon
```

Follow the prompts to set up your workspace and connect your first channel.

---

### Step 2 — Create a Telegram Bot

1. Open Telegram and search for **@BotFather**
2. Send `/newbot` and follow the prompts to name your bot
3. Copy the **API token** BotFather gives you (looks like `123456:ABC-DEF...`)
4. In OpenClaw, connect Telegram:

```bash
openclaw channel add telegram
# Paste your bot token when prompted
```

5. Start a chat with your new bot in Telegram, then send `/start`

---

### Step 3 — Create a GitHub Personal Access Token

1. Go to [github.com/settings/tokens](https://github.com/settings/tokens) → **Generate new token (classic)**
2. Select scopes: `repo` (full) + `read:org` (if watching org repos)
3. Copy the token

---

### Step 4 — Install the Skill

```bash
# Clone this repo
git clone https://github.com/prezzo43-spec/openclaw-pr-watchdog
cd openclaw-pr-watchdog

# Install dependencies
npm install

# Add the skill to OpenClaw
openclaw skill add ./skill/SKILL.md

# Set your secrets
openclaw secret set GITHUB_TOKEN ghp_your_token_here
openclaw secret set WATCHED_REPOS myorg/api,myorg/frontend

# Optional: customise the stale threshold (default: 24 hours)
openclaw config set STALE_THRESHOLD_HRS 12
```

---

### Step 5 — Test it

```bash
# Run once manually to verify everything works
openclaw skill run pr-watchdog

# Check your Telegram — you should see a status message
```

If it works, OpenClaw's daemon will run it automatically every 20 minutes from now on.

---

## Configuration

| Variable | Default | Description |
|---|---|---|
| `GITHUB_TOKEN` | — | GitHub PAT (required) |
| `WATCHED_REPOS` | — | Comma-separated `owner/repo` list (required) |
| `STALE_THRESHOLD_HRS` | `24` | Hours before a PR is flagged stale |
| `ALERT_CHANNEL` | `telegram` | Channel to send alerts to |

---

## Project structure

```
openclaw-pr-watchdog/
├── skill/
│   ├── SKILL.md      # OpenClaw skill definition + LLM instructions
│   └── runner.js     # Node.js polling & alert logic
├── package.json
└── README.md
```

---

## Troubleshooting

**No alerts are coming through**
- Run `openclaw skill run pr-watchdog` manually and check the output
- Confirm `GITHUB_TOKEN` has `repo` scope: `curl -H "Authorization: token $GITHUB_TOKEN" https://api.github.com/user`
- Make sure you started a chat with your Telegram bot and sent `/start`

**Getting alerts for closed PRs**
- The skill only fetches open PRs. If you're seeing stale data, run `openclaw skill state clear pr-watchdog` to reset state.

**CI status not showing**
- Your repos need to use GitHub Actions or a CI provider that reports to GitHub Checks API. Classic Travis CI status badges won't work.

---

## License

MIT