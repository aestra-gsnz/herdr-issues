import * as fs from "fs/promises";
import { appHome, exec } from "herdr";

// Linear, through its GraphQL API: the data side of the panel's Linear source.
// The personal API key is read from data/issues/linear-key (create one in
// Linear under Settings → Security & access) and sent only to Linear.
// Instead, data/issues/linear.json can name a command that prints it, such as
// { "keyCommand": ["op", "read", "op://Private/Linear/credential"] }: the key
// then stays in a password manager and in memory, never in a file.

export const KEY_FILE = () => `${appHome()}/data/issues/linear-key`;

// There's no usable key: the panel says how to add one and waits. `command`
// says it came from the key command, so the panel shows why that failed.
export class KeyError extends Error {
  constructor(message, command = false) { super(message); this.command = command; }
}

export async function keyCommand() {
  const config = JSON.parse(await fs.readFile(`${appHome()}/data/issues/linear.json`, "utf8").catch(() => "{}"));
  return Array.isArray(config.keyCommand) && config.keyCommand.length ? config.keyCommand.map(String) : null;
}

// Read once a session, and shared while it's being read, so a password
// manager asks once.
let key = null;

function apiKey() {
  key ??= readKey().catch((e) => { key = null; throw e; });
  return key;
}

async function readKey() {
  const command = await keyCommand();
  if (command) {
    // Long enough to approve a password manager's prompt.
    const r = await exec(command[0], command.slice(1), { timeout: 120000 }).catch((e) => ({ code: 1, stdout: "", stderr: String(e?.message ?? e) }));
    const got = r.code === 0 && r.stdout.trim().split("\n")[0];
    if (!got) throw new KeyError(`${command.join(" ")} printed no key${r.stderr?.trim() ? `: ${r.stderr.trim().split("\n").pop()}` : ""}`, true);
    return got;
  }
  const got = (await fs.readFile(KEY_FILE(), "utf8").catch(() => "")).trim();
  if (!got) throw new KeyError(`No Linear API key in ${KEY_FILE()}`);
  return got;
}

export async function gql(query, variables = {}) {
  const r = await fetch("https://api.linear.app/graphql", {
    method: "POST",
    headers: { Authorization: await apiKey(), "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (r.status === 401) { key = null; throw new KeyError("Linear refused the API key"); }
  const j = JSON.parse(await r.text());
  if (j.errors?.length) throw new Error(j.errors.map((e) => e.message).join("; "));
  if (!r.ok) throw new Error(`Linear answered ${r.status}`);
  return j.data;
}

// Completed and canceled count as closed; triage, backlog, unstarted and
// started as open, so the panel's Open and Closed work as they do for GitHub.
const CLOSED = ["completed", "canceled"];
const FIELDS = `id identifier number title url createdAt updatedAt
  state { name type color } assignee { id displayName } project { id name } comments(first: 25) { nodes { id } }`;

// The shape the panel sorts and filters, as gh gives GitHub's, plus the
// identifier (ENG-12) and the status's name, type and color.
function normalize(i) {
  return {
    id: i.id, identifier: i.identifier, number: i.number, title: i.title, url: i.url, createdAt: i.createdAt, updatedAt: i.updatedAt,
    state: CLOSED.includes(i.state.type) ? "CLOSED" : "OPEN", status: i.state,
    assignees: i.assignee ? [{ id: i.assignee.id, login: i.assignee.displayName }] : [], project: i.project,
    comments: i.comments.nodes,
  };
}

// Who is asking, and the workspace's teams: a team plays the part of a repository.
export async function workspace() {
  const d = await gql(`{ viewer { id displayName } teams(first: 100) { nodes { id key name } } }`);
  return { me: d.viewer, teams: d.teams.nodes.sort((a, b) => a.name.localeCompare(b.name)) };
}

// ENG-12 and linear.app/…/issue/ENG-12 of one team in a terminal's text,
// as numbers: the lowest line on screen first, each line left to right.
export function mentions(text, teamKey) {
  const found = [], pattern = new RegExp(`(?:^|[^\\w-])${teamKey}-(\\d{1,6})(?!\\w)`, "g");
  for (const line of text.split("\n").reverse()) {
    for (const m of line.matchAll(pattern)) {
      const n = Number(m[1]);
      if (!found.includes(n)) found.push(n);
    }
  }
  return found;
}

// One issue in the list's shape: after a change in the dialog, or one a terminal mentions.
export async function issue(identifier) {
  const d = await gql(`query($id: String!) { issue(id: $id) { ${FIELDS} } }`, { id: identifier });
  return d.issue ? normalize(d.issue) : null;
}

// A team's projects, for the Project field.
export async function projects(teamId) {
  const d = await gql(`query($id: String!) { team(id: $id) { projects(first: 100) { nodes { id name } } } }`, { id: teamId });
  return d.team.projects.nodes.sort((a, b) => a.name.localeCompare(b.name));
}

async function list(filter, limit) {
  const out = [];
  let after = null;
  while (out.length < limit) {
    const { issues } = await gql(`query($filter: IssueFilter, $first: Int, $after: String) {
      issues(filter: $filter, first: $first, after: $after, orderBy: updatedAt) { nodes { ${FIELDS} } pageInfo { hasNextPage endCursor } } }`,
      { filter, first: Math.min(100, limit - out.length), after });
    out.push(...issues.nodes);
    if (!issues.pageInfo.hasNextPage) break;
    after = issues.pageInfo.endCursor;
  }
  return out.map(normalize);
}

const team = (id) => ({ team: { id: { eq: id } } });
export const openIssues = (teamId, limit) => list({ ...team(teamId), state: { type: { nin: CLOSED } } }, limit);
export const closedIssues = (teamId, limit) => list({ ...team(teamId), state: { type: { in: CLOSED } } }, limit);
export const updatedSince = (teamId, iso) => list({ ...team(teamId), updatedAt: { gte: iso } }, 200);
