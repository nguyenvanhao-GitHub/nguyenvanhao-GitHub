import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT, 'profile', 'config.json');
const OUT_PATH = path.join(ROOT, 'profile', 'data', 'github.json');

const token = process.env.GITHUB_TOKEN?.trim();
if (!token) {
  console.log('GITHUB_TOKEN is not set. Skipping GitHub GraphQL fetch (renderer will use sample data).');
  process.exit(0);
}

const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
const username = config.username;

const query = `
query($login: String!) {
  user(login: $login) {
    followers {
      totalCount
    }
    pullRequests {
      totalCount
    }
    issues {
      totalCount
    }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC, orderBy: { field: UPDATED_AT, direction: DESC }) {
      totalCount
      nodes {
        name
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            weekday
          }
        }
      }
    }
  }
}
`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': 'github-profile-cards'
  },
  body: JSON.stringify({ query, variables: { login: username } })
});

if (!res.ok) {
  const body = await res.text();
  console.error(`GitHub GraphQL request failed (${res.status}): ${body}`);
  process.exit(1);
}

const json = await res.json();
if (json.errors) {
  console.error('GitHub GraphQL errors:', JSON.stringify(json.errors, null, 2));
  process.exit(1);
}

const user = json.data?.user;
if (!user) {
  console.error(`GitHub user "${username}" not found.`);
  process.exit(1);
}

const repos = user.repositories.nodes ?? [];
const stars = repos.reduce((sum, repo) => sum + (repo.stargazerCount ?? 0), 0);

const langMap = new Map();
for (const repo of repos) {
  for (const edge of repo.languages?.edges ?? []) {
    const name = edge.node.name;
    const prev = langMap.get(name) ?? { name, color: edge.node.color || '#E1141A', bytes: 0 };
    prev.bytes += edge.size;
    langMap.set(name, prev);
  }
}

const totalBytes = [...langMap.values()].reduce((s, l) => s + l.bytes, 0) || 1;
const languages = [...langMap.values()]
  .sort((a, b) => b.bytes - a.bytes)
  .map((l) => ({
    name: l.name,
    color: l.color,
    bytes: l.bytes,
    pct: Number(((l.bytes / totalBytes) * 100).toFixed(2))
  }));

const calendar = user.contributionsCollection.contributionCalendar;
const days = calendar.weeks.flatMap((w) => w.contributionDays);

function computeStreaks(dayList) {
  let longest = { count: 0, start: null, end: null };
  let run = { count: 0, start: null, end: null };

  for (const d of dayList) {
    if (d.contributionCount > 0) {
      if (run.count === 0) run.start = d.date;
      run.count += 1;
      run.end = d.date;
      if (run.count >= longest.count) {
        longest = { ...run };
      }
    } else {
      run = { count: 0, start: null, end: null };
    }
  }

  let current = { count: 0, start: null, end: null };
  for (let i = dayList.length - 1; i >= 0; i--) {
    const d = dayList[i];
    if (i === dayList.length - 1 && d.contributionCount === 0) {
      continue;
    }
    if (d.contributionCount > 0) {
      if (current.count === 0) current.end = d.date;
      current.start = d.date;
      current.count += 1;
    } else {
      break;
    }
  }

  return { current, longest };
}

const { current, longest } = computeStreaks(days);

const payload = {
  fetchedAt: new Date().toISOString(),
  username,
  stats: {
    commits: (user.contributionsCollection.totalCommitContributions ?? 0) +
      (user.contributionsCollection.restrictedContributionsCount ?? 0),
    prs: user.pullRequests.totalCount ?? 0,
    issues: user.issues.totalCount ?? 0,
    stars,
    repos: user.repositories.totalCount ?? 0,
    followers: user.followers.totalCount ?? 0
  },
  languages,
  calendar: {
    totalContributions: calendar.totalContributions ?? 0,
    weeks: calendar.weeks,
    currentStreak: current,
    longestStreak: longest
  }
};

await fs.mkdir(path.dirname(OUT_PATH), { recursive: true });
await fs.writeFile(OUT_PATH, JSON.stringify(payload, null, 2) + '\n', 'utf8');
console.log(`Saved GitHub data for ${username} to ${path.relative(ROOT, OUT_PATH)}`);
