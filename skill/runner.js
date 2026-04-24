import 'dotenv/config';
/**
 * pr-watchdog/runner.js
 * OpenClaw skill runner for GitHub PR monitoring
 *
 * Reads env vars injected by OpenClaw:
 *   GITHUB_TOKEN, WATCHED_REPOS, STALE_THRESHOLD_HRS, OPENCLAW_SEND
 *
 * Run: node runner.js
 */


import { Octokit } from "@octokit/rest";

// ─── Config ──────────────────────────────────────────────────────────────────

const GITHUB_TOKEN       = process.env.GITHUB_TOKEN;
const WATCHED_REPOS      = (process.env.WATCHED_REPOS || "").split(",").map(r => r.trim()).filter(Boolean);
const STALE_HRS          = parseInt(process.env.STALE_THRESHOLD_HRS || "24", 10);

// OpenClaw injects this function to send messages to your connected channel
const send = globalThis.OPENCLAW_SEND || (msg => console.log("[ALERT]", msg));

// ─── State (persisted by OpenClaw between runs) ───────────────────────────────

const state = globalThis.OPENCLAW_STATE || {};

function getState(prUrl) {
  return state[prUrl] || {
    last_ci_status:  null,
    last_review_id:  null,
    alerted_stale:   false,
    snoozed_until:   null,
  };
}

function setState(prUrl, updates) {
  state[prUrl] = { ...getState(prUrl), ...updates };
}

// ─── GitHub client ────────────────────────────────────────────────────────────

const octokit = new Octokit({ auth: GITHUB_TOKEN });

// ─── Helpers ──────────────────────────────────────────────────────────────────

function hoursAgo(isoDate) {
  return (Date.now() - new Date(isoDate).getTime()) / 3_600_000;
}

function snippet(text, max = 80) {
  if (!text) return "";
  const clean = text.replace(/\n+/g, " ").trim();
  return clean.length > max ? clean.slice(0, max) + "…" : clean;
}

// ─── Check a single PR ────────────────────────────────────────────────────────

async function checkPR(owner, repo, pr) {
  const url   = pr.html_url;
  const label = `${owner}/${repo} / ${pr.head.ref}`;
  const s     = getState(url);

  // Skip if snoozed
  if (s.snoozed_until && new Date(s.snoozed_until) > new Date()) return;

  // ── CI status ────────────────────────────────────────────────────────────────
  const { data: checks } = await octokit.checks.listForRef({
    owner, repo, ref: pr.head.sha, per_page: 10,
  }).catch(() => ({ data: { check_runs: [] } }));

  const runs       = checks.check_runs || [];
  const failed     = runs.filter(r => r.conclusion === "failure");
  const allPassed  = runs.length > 0 && runs.every(r => r.conclusion === "success");
  const ciStatus   = failed.length > 0 ? "failure" : allPassed ? "success" : "pending";

  if (ciStatus === "failure" && s.last_ci_status !== "failure") {
    send(`🔴 CI Failed — ${label}\n  ↳ ${failed.length} check${failed.length > 1 ? "s" : ""} failed\n  View: ${pr.html_url}/checks`);
  }
  if (ciStatus === "success" && s.last_ci_status === "failure") {
    send(`🟢 CI Recovered — ${label}\n  All checks passing`);
  }
  setState(url, { last_ci_status: ciStatus });

  // ── New reviews ───────────────────────────────────────────────────────────────
  const { data: reviews } = await octokit.pulls.listReviews({
    owner, repo, pull_number: pr.number, per_page: 20,
  }).catch(() => ({ data: [] }));

  const latestReview = reviews.at(-1);
  if (latestReview && latestReview.id !== s.last_review_id) {
    const who   = latestReview.user?.login ?? "someone";
    const body  = snippet(latestReview.body);
    const state_str = latestReview.state === "CHANGES_REQUESTED"
      ? "❌ Changes requested"
      : latestReview.state === "APPROVED"
      ? "✅ Approved"
      : "💬 New review";

    send(`${state_str} — ${label}\n  @${who}: "${body}"\n  Reply "reply ${pr.number} <text>" to respond`);
    setState(url, { last_review_id: latestReview.id });
  }

  // ── Ready to merge ─────────────────────────────────────────────────────────
  const approvals   = reviews.filter(r => r.state === "APPROVED").length;
  const noConflicts = pr.mergeable !== false;

  if (approvals >= 1 && allPassed && noConflicts && !s.alerted_ready) {
    send(`✅ Ready to merge — ${label}\n  ${approvals} approval${approvals > 1 ? "s" : ""} · CI passing · No conflicts\n  Reply "merge ${pr.number}" to merge`);
    setState(url, { alerted_ready: true });
  }

  // ── Stale PR ──────────────────────────────────────────────────────────────
  const ageHrs = hoursAgo(pr.updated_at);
  if (ageHrs >= STALE_HRS && !s.alerted_stale) {
    send(`⏳ Stale PR — ${label}\n  Open ${Math.round(ageHrs)}h with no activity\n  Reply "remind ${pr.number} in 2h" to snooze`);
    setState(url, { alerted_stale: true });
  }
  if (ageHrs < STALE_HRS) {
    setState(url, { alerted_stale: false, alerted_ready: false });
  }
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function run() {
  if (!GITHUB_TOKEN)     throw new Error("GITHUB_TOKEN is not set");
  if (!WATCHED_REPOS.length) throw new Error("WATCHED_REPOS is empty");

  for (const fullRepo of WATCHED_REPOS) {
    const [owner, repo] = fullRepo.split("/");
    if (!owner || !repo) { console.warn(`Skipping invalid repo: ${fullRepo}`); continue; }

    const { data: prs } = await octokit.pulls.list({
      owner, repo, state: "open", per_page: 30, sort: "updated",
    });

    for (const pr of prs) {
      await checkPR(owner, repo, pr).catch(err =>
        console.error(`Error checking PR #${pr.number} in ${fullRepo}:`, err.message)
      );
    }
  }
}

run().catch(err => {
  console.error("PR Watchdog failed:", err.message);
  process.exit(1);
});