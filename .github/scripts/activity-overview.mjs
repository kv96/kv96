// Generates an "Activity overview" card (like GitHub's native profile widget)
// as an SVG, from the user's public contribution data. Run daily by
// .github/workflows/contribution-graph.yml; output goes to the output branch.
import { mkdirSync, writeFileSync } from "node:fs";

const login = process.env.LOGIN || process.env.GITHUB_REPOSITORY_OWNER || "kv96";
const token = process.env.GITHUB_TOKEN;

const QUERY = `
query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      totalPullRequestReviewContributions
      commitContributionsByRepository(maxRepositories: 10) {
        repository { nameWithOwner }
        contributions { totalCount }
      }
    }
  }
}`;

async function fetchData() {
  if (process.argv.includes("--mock")) {
    return {
      totalCommitContributions: 180,
      totalPullRequestContributions: 4,
      totalIssueContributions: 2,
      totalPullRequestReviewContributions: 0,
      commitContributionsByRepository: [
        { repository: { nameWithOwner: "kv96/Leet_C0de-DSA" }, contributions: { totalCount: 120 } },
        { repository: { nameWithOwner: "kv96/fasal" }, contributions: { totalCount: 30 } },
        { repository: { nameWithOwner: "kv96/AI-Learning-Journey" }, contributions: { totalCount: 12 } },
      ],
    };
  }
  if (!token) throw new Error("Missing GITHUB_TOKEN");
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "activity-overview-card",
    },
    body: JSON.stringify({ query: QUERY, variables: { login } }),
  });
  if (!res.ok) throw new Error(`GitHub GraphQL HTTP ${res.status}`);
  const json = await res.json();
  if (json.errors?.length) throw new Error(JSON.stringify(json.errors));
  return json.data.user.contributionsCollection;
}

const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function render(c) {
  const parts = [
    { label: "Code review", value: c.totalPullRequestReviewContributions, dx: 0, dy: -1 },
    { label: "Issues", value: c.totalIssueContributions, dx: 1, dy: 0 },
    { label: "Pull requests", value: c.totalPullRequestContributions, dx: 0, dy: 1 },
    { label: "Commits", value: c.totalCommitContributions, dx: -1, dy: 0 },
  ];
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  const maxPct = Math.max(...parts.map((p) => (p.value / total) * 100), 1);

  const W = 840, H = 280, cx = 620, cy = 140, R = 82;
  const points = parts.map((p) => {
    const pct = (p.value / total) * 100;
    const r = (pct / maxPct) * R;
    return { ...p, pct, x: cx + p.dx * r, y: cy + p.dy * r };
  });
  const polygon = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  const repos = (c.commitContributionsByRepository || [])
    .slice()
    .sort((a, b) => b.contributions.totalCount - a.contributions.totalCount)
    .map((r) => r.repository.nameWithOwner);
  const shown = repos.slice(0, 3);
  const rest = repos.length - shown.length;
  const repoLines = [];
  if (shown.length) {
    repoLines.push(`Contributed to ${shown[0]}${shown.length > 1 ? "," : ""}`);
    if (shown[1]) repoLines.push(`${shown[1]}${shown.length > 2 ? "," : ""}`);
    if (shown[2]) repoLines.push(shown[2]);
    if (rest > 0) repoLines.push(`and ${rest} other repositor${rest === 1 ? "y" : "ies"}`);
  } else {
    repoLines.push("No public contributions yet");
  }

  const labelFor = (p) => {
    const lx = cx + p.dx * (R + 14);
    const ly = cy + p.dy * (R + 14);
    const anchor = p.dx === 1 ? "start" : p.dx === -1 ? "end" : "middle";
    const pctText = p.pct >= 1 ? `${Math.round(p.pct)}%` : "";
    const lines =
      p.dy === -1
        ? [{ t: p.label, y: ly - 4 }]
        : p.dy === 1
          ? [
              ...(pctText ? [{ t: pctText, y: ly + 12 }] : []),
              { t: p.label, y: ly + (pctText ? 30 : 14) },
            ]
          : [
              ...(pctText ? [{ t: pctText, y: ly - 4 }] : []),
              { t: p.label, y: ly + (pctText ? 14 : 4) },
            ];
    return lines
      .map(
        (l) =>
          `<text x="${lx}" y="${l.y}" text-anchor="${anchor}" class="lbl">${esc(l.t)}</text>`
      )
      .join("\n      ");
  };

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Activity overview for ${esc(login)}">
  <style>
    .bg { fill: #0d1117; stroke: #30363d; }
    .title { fill: #e6edf3; font: 600 17px -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif; }
    .body { fill: #e6edf3; font: 15px -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif; }
    .repo { fill: #58a6ff; font: 15px -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif; }
    .lbl { fill: #8b949e; font: 13px -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif; }
    .axis { stroke: #238636; stroke-width: 1.5; }
    .shape { fill: rgba(63,185,80,0.25); stroke: #3fb950; stroke-width: 2; }
    .dot { fill: #3fb950; }
    .divider { stroke: #30363d; }
  </style>
  <rect class="bg" x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="8"/>
  <text x="28" y="44" class="title">Activity overview</text>
  ${repoLines
    .map((line, i) => {
      const isRepo = shown.some((r) => line.includes(r));
      return `<text x="28" y="${86 + i * 26}" class="${isRepo ? "repo" : "body"}">${esc(line)}</text>`;
    })
    .join("\n  ")}
  <line class="divider" x1="420" y1="24" x2="420" y2="${H - 24}"/>
  <line class="axis" x1="${cx}" y1="${cy - R}" x2="${cx}" y2="${cy + R}"/>
  <line class="axis" x1="${cx - R}" y1="${cy}" x2="${cx + R}" y2="${cy}"/>
  <polygon class="shape" points="${polygon}"/>
  ${points.map((p) => `<circle class="dot" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.5"/>`).join("\n  ")}
      ${points.map(labelFor).join("\n      ")}
</svg>
`;
}

const data = await fetchData();
mkdirSync("dist", { recursive: true });
writeFileSync("dist/activity-overview.svg", render(data));
console.log("Wrote dist/activity-overview.svg for", login);
