import { div, svg } from "gpui-kit";
import { v_flex, h_flex, TextView, Textarea } from "gpui-base";
import { exec, checking, theme, closeOverlay, setShared } from "herdr";
import { Viewer, ago, openUrl, labelChip, copyMenu } from "./viewer.js";

// Linear, through its GraphQL API. The personal API key comes from 1Password
// (`op read`) once per run and stays in memory: it is never written to disk.
// data/issues/linear.json can name another secret reference: { "key": "op://…" }.
import { keyRef } from "./linear-key.js";
export { DEFAULT_REF, keyRef } from "./linear-key.js";

export class KeyError extends Error {}

let key = null;
export function apiKey() {
  if (checking()) return Promise.reject(new KeyError("Not read during a check"));
  key ??= (async () => {
    const ref = await keyRef();
    const r = await exec("op", ["read", "--no-newline", ref], { timeout: 120000 }).catch((e) => ({ code: 1, stderr: String(e?.message ?? e) }));
    if (r.code !== 0 || !r.stdout?.trim()) {
      key = null;
      throw new KeyError(`Couldn't read the Linear API key from 1Password (${ref}): ${(r.stderr || "empty").trim()}`);
    }
    return r.stdout.trim();
  })();
  return key;
}

export async function gql(query, variables = {}) {
  const k = await apiKey();
  const r = await fetch("https://api.linear.app/graphql", {
    method: "POST", headers: { Authorization: k, "Content-Type": "application/json" }, body: JSON.stringify({ query, variables }),
  });
  if (r.status === 401) { key = null; throw new KeyError("Linear refused the API key (401). Check the 1Password item."); }
  const j = JSON.parse(await r.text());
  if (j.errors?.length) throw new Error(j.errors.map((e) => e.message).join("; "));
  if (!r.ok) throw new Error(`Linear: HTTP ${r.status}`);
  return j.data;
}

// ---- the panel's data ----

const LIST = `id identifier number title url updatedAt createdAt priority
  state { name type color } assignee { id displayName }
  comments(first: 25) { nodes { id } }`;
const CLOSED_TYPES = ["completed", "canceled"];

// A Linear issue in the shape the panel's list sorts and filters (as gh gives GitHub's).
export function normalize(i) {
  return {
    id: i.id, number: i.number, identifier: i.identifier, title: i.title, url: i.url, updatedAt: i.updatedAt, createdAt: i.createdAt,
    state: CLOSED_TYPES.includes(i.state?.type) ? "CLOSED" : "OPEN", stateName: i.state?.name, stateColor: i.state?.color, stateType: i.state?.type,
    assignees: i.assignee ? [{ id: i.assignee.id, login: i.assignee.displayName }] : [],
    comments: i.comments?.nodes ?? [],
  };
}

export async function whoami() {
  const d = await gql(`{ viewer { id displayName } teams(first: 100) { nodes { id key name } } }`);
  return { me: d.viewer, teams: d.teams.nodes.sort((a, b) => a.name.localeCompare(b.name)) };
}

async function pages(filter, limit) {
  const out = [];
  let after = null;
  while (out.length < limit) {
    const d = await gql(`query($filter: IssueFilter, $after: String, $first: Int) {
      issues(filter: $filter, first: $first, after: $after, orderBy: updatedAt) { nodes { ${LIST} } pageInfo { hasNextPage endCursor } } }`,
      { filter, after, first: Math.min(100, limit - out.length) });
    out.push(...d.issues.nodes);
    if (!d.issues.pageInfo.hasNextPage) break;
    after = d.issues.pageInfo.endCursor;
  }
  return out.map(normalize);
}

export const openIssues = (team, limit) => pages({ team: { id: { eq: team } }, state: { type: { nin: CLOSED_TYPES } } }, limit);
export const closedIssues = (team, limit) => pages({ team: { id: { eq: team } }, state: { type: { in: CLOSED_TYPES } } }, limit);
export const changedSince = (team, iso) => pages({ team: { id: { eq: team } }, updatedAt: { gte: iso } }, 200);

export async function oneIssue(identifier) {
  const d = await gql(`query($id: String!) { issue(id: $id) { ${LIST} } }`, { id: identifier }).catch(() => null);
  return d?.issue ? normalize(d.issue) : null;
}

// KEY-123 and linear.app/…/issue/KEY-123 of this team: the lowest line on screen first.
export function linearMentions(text, teamKey) {
  const found = [], pattern = new RegExp(`(?:^|[^\\w-])${teamKey}-(\\d{1,6})(?![\\w])`, "g");
  for (const line of text.split("\n").reverse()) {
    for (const m of line.matchAll(pattern)) {
      const n = Number(m[1]);
      if (!found.includes(n)) found.push(n);
    }
  }
  return found;
}

// ---- one issue ----

const DETAIL = `id identifier number title url description createdAt updatedAt priority priorityLabel
  creator { id displayName avatarUrl } assignee { id displayName avatarUrl }
  state { id name type color }
  team { id key name states { nodes { id name type color position } } labels(first: 250) { nodes { id name color description } } }
  labels { nodes { id name color } }
  project { name } cycle { number name }
  attachments { nodes { title subtitle url sourceType } }
  comments(first: 100) { nodes { id body createdAt user { id displayName avatarUrl } botActor { name avatarUrl } parent { id } } }`;
const LINEAR_URL = /^https:\/\/linear\.app\/[^/]+\/issue\/([A-Z][A-Z0-9]*-\d+)/;
const PRIORITY = ["No priority", "Urgent", "High", "Medium", "Low"];
const TYPE_ORDER = { triage: 0, backlog: 1, unstarted: 2, started: 3, completed: 4, canceled: 5 };
const hex = (c) => (c ?? "#888888").replace(/^#/, "");
const chip = (l, t) => labelChip({ name: l.name, color: hex(l.color) }, t);

// The Linear issue dialog: the same look as the GitHub one (it reuses its
// cards, buttons and picture handling), with Linear's own data and changes.
// props { identifier, data?, me, keys } where keys are the workspace's team keys.
export class LinearViewer extends Viewer {
  constructor({ identifier, data, me, keys, space, folder }, overlay, cx) {
    // The base keeps its place in history as repo + number: here the team key and identifier.
    super({ repo: identifier.split("-")[0], number: identifier, on: null, data: null, me, keys, space, folder }, overlay, cx);
  }

  // The agent reads the issue itself through its Linear MCP connector.
  agentTask(i) {
    return `Work on Linear issue ${i.identifier}: "${i.title}" (${i.url}). `
      + `Use the Linear MCP tools to read the issue and its comments first, then plan and do the work in this folder. `
      + `Mention ${i.identifier} in commits and the pull request.`;
  }

  // The base constructor stores its props in fields, then calls load.
  load(cx) {
    const identifier = this.number, id = this.id(), current = () => this.id() === id;
    this.issue = this.cache[id] ?? null; this.error = null; this.loading = true;
    cx.spawn(async (cx) => {
      try {
        const d = await gql(`query($id: String!) { issue(id: $id) { ${DETAIL} } }`, { id: identifier });
        if (!d.issue) throw new Error(`${identifier} not found`);
        this.cache[id] = d.issue;
        if (current()) this.issue = d.issue;
      } catch (e) { if (current()) this.error = String(e?.message ?? e); }
      finally { if (current()) { this.loading = false; cx.notify(); } }
    });
  }

  go(team, identifier, cx) { super.go(identifier.split("-")[0], identifier, cx); }

  link(url, cx) {
    const m = LINEAR_URL.exec(url);
    if (m) this.go(null, m[1], cx); else if (/^https?:\/\//i.test(url)) openUrl(url);
  }

  // KEY-123 of the workspace's teams outside code become links, as in Linear.
  linkify(markdown) {
    const keys = this.keys?.length ? this.keys : [this.repo];
    const base = (this.issue?.url ?? "").replace(/\/issue\/.*$/, "") || "https://linear.app/issue";
    const pattern = new RegExp(`(^|[\\s(])((?:${keys.join("|")})-\\d+)\\b`, "g");
    return markdown.split(/(```[\s\S]*?```|`[^`\n]*`|\[[^\]]*\]\([^)]*\))/).map((part, n) => n % 2 ? part
      : part.replace(pattern, (_m, pre, ident) => `${pre}[${ident}](${base}/issue/${ident})`)).join("");
  }

  // Runs a mutation, then reloads the issue and tells the panel.
  change(label, query, variables, cx, after) {
    if (this.busy) return;
    const identifier = this.number, id = this.id();
    this.busy = label; this.error = null; this.statusMenu = false;
    cx.spawn(async (cx) => {
      try { await gql(query, variables); after?.(); }
      catch (e) { this.error = String(e?.message ?? e); }
      finally {
        this.busy = null;
        setShared("issues.changed", { linear: true, identifier, at: Date.now() });
        if (this.id() === id) this.load(cx);
        cx.notify();
      }
    });
    cx.notify();
  }

  comment(cx) {
    const body = this.reply.value().trim();
    if (body) this.change("Commenting", `mutation($input: CommentCreateInput!) { commentCreate(input: $input) { success } }`,
      { input: { issueId: this.issue.id, body } }, cx, () => this.cleared());
  }

  update(label, input, cx) {
    this.change(label, `mutation($id: String!, $input: IssueUpdateInput!) { issueUpdate(id: $id, input: $input) { success } }`, { id: this.issue.id, input }, cx);
  }

  toggleLabel(l, cx) {
    const has = this.issue.labels.nodes.some((x) => x.id === l.id);
    this.issue.labels.nodes = has ? this.issue.labels.nodes.filter((x) => x.id !== l.id) : [...this.issue.labels.nodes, l];
    this.change("Saving labels", `mutation($id: String!, $label: String!) { ${has ? "issueRemoveLabel" : "issueAddLabel"}(id: $id, labelId: $label) { success } }`,
      { id: this.issue.id, label: l.id }, cx);
  }

  // ---- drawing ----

  stateDot(s, size = 12) {
    const color = s?.color ?? "#888888", done = s?.type === "completed", gone = s?.type === "canceled";
    return div().size(size).flex_none().rounded(size / 2).border_2().border_color(color).when(done || gone, (e) => e.bg(color))
      .when(s?.type === "started", (e) => e.bg(`${color}66`));
  }

  thread(i, t, cx) {
    const person = (u, bot) => ({ login: `linear:${u?.displayName ?? bot?.name ?? "Linear"}`, name: u?.displayName ?? bot?.name ?? "Linear", avatar: u?.avatarUrl ?? bot?.avatarUrl });
    const first = { kind: "comment", first: true, ...person(i.creator), at: i.createdAt, body: i.description };
    const comments = [...i.comments.nodes].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
      .map((c) => ({ kind: "comment", ...person(c.user, c.botActor), at: c.createdAt, body: c.body, reply: Boolean(c.parent) }));
    return [this.card("issue-body", first, t, cx), ...comments.flatMap((c, n) => [this.joint(t), this.card(`issue-comment-${n}`, c, t, cx)])];
  }

  card(key, c, t, cx) {
    return v_flex().flex_none().rounded(6).border_1().border_color(t.border).overflow_hidden().bg(t.background).when(c.reply, (e) => e.ml(24))
      .child(h_flex().h(38).px(12).gap(8).items_center().bg(t.raised).border_b(1).border_color(t.border).text_size(13)
        .child(this.pic(c.login, c.avatar, 20, t, cx))
        .child(div().font_semibold().text_color(t.foreground).child(c.name))
        .child(div().text_color(t.muted).child(c.first ? `created ${ago(c.at)}` : ago(c.at)))
        .child(div().flex_1()))
      .child(div().px(16).py(14).text_size(14).child(c.body?.trim()
        ? this.markdown(key, c.body, t, cx)
        : div().text_color(t.muted).italic().child("No description provided.")));
  }

  composer(i, t, cx) {
    const busy = Boolean(this.busy), text = Boolean(this.replying);
    const tab = (id, label) => div().id(`issue-tab-${id}`).h(32).px(14).flex().items_center().rounded_t(6).text_size(13).cursor_pointer()
      .when(this.tab === id, (e) => e.bg(t.background).border_1().border_b(0).border_color(t.border).text_color(t.foreground))
      .when(this.tab !== id, (e) => e.text_color(t.muted).hover((s) => s.text_color(t.foreground)))
      .on_click((_e, cx) => { this.tab = id; cx.notify(); }).child(label);
    return v_flex().flex_none().gap(10)
      .child(div().text_size(16).font_semibold().child("Add a comment"))
      .child(v_flex().rounded(6).border_1().border_color(t.border).overflow_hidden()
        .child(h_flex().px(8).pt(8).gap(4).items_end().bg(t.raised).border_b(1).border_color(t.border)
          .child(tab("write", "Write")).child(tab("preview", "Preview")))
        .child(this.tab === "write"
          ? div().id("issue-reply").px(12).py(10).bg(t.background).cursor_text().child(Textarea.new(this.reply).w_full().text_size(14).text_color(t.foreground))
          : div().px(16).py(14).min_h(110).bg(t.background).text_size(14).child(text
            ? TextView.markdown("issue-preview", this.linkify(this.reply.value())).on_link_click((url, cx) => this.link(url, cx))
            : div().text_color(t.muted).child("Nothing to preview")))
        .child(h_flex().px(12).py(10).gap(8).items_center().bg(t.background).border_t(1).border_color(t.border)
          .child(div().flex_1().text_size(12).text_color(t.muted).child("Markdown is supported · Ctrl+Enter comments"))
          .child(this.button("issue-comment", "Comment", t, (_e, cx) => this.comment(cx), { primary: true, enabled: text && !busy }))));
  }

  sidebar(i, t, cx) {
    const none = (text) => div().text_size(12).text_color(t.muted).child(text);
    const action = (id, label, onClick) => div().id(id).text_size(12).font_normal().text_color("#4493f8").cursor_pointer().hover((s) => s.underline()).on_click(onClick).child(label);
    const mine = i.assignee?.id === this.me?.id;
    const states = [...i.team.states.nodes].sort((a, b) => (TYPE_ORDER[a.type] - TYPE_ORDER[b.type]) || a.position - b.position);
    const labels = [...i.team.labels.nodes].sort((a, b) => a.name.localeCompare(b.name));
    return v_flex().id("issue-sidebar").w(264).flex_none().min_h(0).overflow_y_scrollbar().pl(8).pr(24).pt(6)
      .child(this.section("Status", t, this.statusMenu
        ? v_flex().gap(1).children(states.map((s) => h_flex().id(`state-${s.id}`).px(6).py(5).gap(8).items_center().rounded(6).cursor_pointer()
          .hover((e) => e.bg(t.hover)).on_click((_e, cx) => this.update("Moving", { stateId: s.id }, cx))
          .child(div().w(14).flex_none().text_size(12).text_color("#4493f8").child(s.id === i.state.id ? "✓" : ""))
          .child(this.stateDot(s)).child(div().text_size(13).child(s.name))))
        : h_flex().gap(8).items_center().text_size(13).font_semibold().child(this.stateDot(i.state)).child(i.state.name),
        action("issue-status-edit", this.statusMenu ? "Done" : "Edit", (_e, cx) => { this.statusMenu = !this.statusMenu; cx.notify(); })))
      .child(this.section("Assignee", t, i.assignee
        ? h_flex().gap(8).items_center().text_size(13).font_semibold().child(this.pic(`linear:${i.assignee.displayName}`, i.assignee.avatarUrl, 20, t, cx)).child(i.assignee.displayName)
        : h_flex().gap(4).child(none("No one ·")).when(Boolean(this.me?.id), (e) => e.child(action("issue-assign", "Assign yourself", (_e, cx) => this.update("Assigning", { assigneeId: this.me.id }, cx)))),
        mine ? action("issue-unassign", "Unassign me", (_e, cx) => this.update("Unassigning", { assigneeId: null }, cx)) : null))
      .child(this.section("Priority", t, div().text_size(13).font_semibold().child(i.priorityLabel || PRIORITY[i.priority] || "No priority")))
      .child(this.section("Labels", t, this.editing
        ? v_flex().gap(1).children(labels.map((l) => {
          const on = i.labels.nodes.some((x) => x.id === l.id);
          return h_flex().id(`label-${l.id}`).px(6).py(5).gap(8).items_start().rounded(6).cursor_pointer().hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => this.toggleLabel(l, cx))
            .child(div().w(14).flex_none().text_size(12).text_color("#4493f8").child(on ? "✓" : ""))
            .child(div().mt(3).size(12).flex_none().rounded(6).bg(l.color))
            .child(v_flex().flex_1().min_w(0).child(div().text_size(13).font_semibold().child(l.name))
              .when(Boolean(l.description), (e) => e.child(div().text_size(12).text_color(t.muted).truncate().child(l.description))));
        }))
        : i.labels.nodes.length ? h_flex().gap(4).flex_wrap().children(i.labels.nodes.map((l) => chip(l, t))) : none("No labels"),
        action("issue-labels-edit", this.editing ? "Done" : "Edit", (_e, cx) => { this.editing = !this.editing; cx.notify(); })))
      .child(this.section("Project", t, i.project ? div().text_size(13).font_semibold().child(i.project.name) : none("No project")))
      .child(this.section("Cycle", t, i.cycle ? div().text_size(13).font_semibold().child(i.cycle.name || `Cycle ${i.cycle.number}`) : none("No cycle")))
      .child(this.section("Links", t, i.attachments.nodes.length
        ? v_flex().gap(8).children(i.attachments.nodes.map((a, n) => v_flex().id(`issue-link-${n}`).cursor_pointer().text_size(13)
          .on_click(() => /^https?:\/\//i.test(a.url) && openUrl(a.url))
          .child(div().font_semibold().hover((s) => s.text_color("#4493f8")).child(a.title || a.url))
          .when(Boolean(a.subtitle), (e) => e.child(div().text_size(12).text_color(t.muted).truncate().child(a.subtitle)))))
        : none("No pull requests or links")));
  }

  render(cx) {
    const t = theme(), i = this.issue;
    const bar = h_flex().h(32).gap(8).items_center()
      .when(this.history.length > 0, (e) => e.child(this.button("issue-back", "Back", t, (_e, cx) => this.back(cx), { glyph: "back" })))
      .child(div().text_size(13).text_color(t.muted).child(i ? `Linear · ${i.team.name}` : "Linear"))
      .child(div().flex_1().min_w(0).text_size(12).text_color(t.ansi1).truncate().child(i && this.error ? this.error : ""))
      .when(this.loading || Boolean(this.busy), (e) => e.child(h_flex().gap(6).items_center().text_size(12).text_color(t.muted)
        .child(svg("mods/workspace-chrome/spinner.svg").size(12).text_color(t.working).spin(900)).child(this.busy ?? "Refreshing")))
      .when(Boolean(i) && !this.loading && !this.busy, (e) => e.child(this.button("issue-refresh", "Refresh", t, (_e, cx) => { this.load(cx); cx.notify(); }, { glyph: "refresh" })))
      .when(Boolean(i), (e) => e.child(this.button("issue-agent", "Start agent", t, () => this.startAgent(), { glyph: "agent" })))
      .when(Boolean(i), (e) => e.child(this.button("issue-copy", "Copy", t, () => copyMenu({ identifier: i.identifier, title: i.title, url: i.url }), { glyph: "copy" })))
      .when(Boolean(i), (e) => e.child(this.button("issue-open", "Open in Linear", t, () => openUrl(i.url), { glyph: "external" })))
      .child(this.button("issue-close", "", t, () => closeOverlay(this.overlay), { glyph: "close" }));
    if (!i) return v_flex().id("issue").size_full().bg(t.background).text_color(t.foreground).text_size(14).px(32).pt(16).gap(20)
      .child(bar)
      .child(this.loading ? div().text_color(t.muted).child(`Loading ${this.number}…`) : div().text_color(t.ansi1).child(this.error ?? ""));

    return v_flex().id("issue").size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(14)
      .on_size_change((size, cx) => { if (size.width !== this.width) { this.width = size.width; cx.notify(); } })
      .child(v_flex().flex_none().px(32).pt(14).pb(18).gap(14).border_b(1).border_color(t.border)
        .child(bar)
        .child(h_flex().flex_wrap().gap_x(8).text_size(30).children(i.title.split(/\s+/).filter(Boolean).map((w) => div().child(w)))
          .child(div().text_color(t.muted).child(i.identifier)))
        .child(h_flex().gap(8).items_center().flex_wrap()
          .child(h_flex().h(32).px(12).gap(8).items_center().rounded(16).border_1().border_color(i.state.color).bg(`${i.state.color}26`)
            .text_size(14).font_semibold().child(this.stateDot(i.state, 14)).child(i.state.name))
          .when(i.priority > 0, (e) => e.child(this.badge(PRIORITY[i.priority], t)))
          .when(Boolean(i.assignee), (e) => e.child(div().text_size(13).text_color(t.muted).child(`Assigned to ${i.assignee.displayName}`)))))
      .child(h_flex().flex_1().min_h(0).items_start()
        .child(v_flex().id(`issue-thread-${this.id()}`).flex_1().min_w(0).h_full().overflow_y_scrollbar().pl(32).pr(24).py(20)
          .children(this.thread(i, t, cx))
          .child(div().flex_none().h(28)).child(this.composer(i, t, cx))
          .child(div().flex_none().h(24)))
        .child(this.sidebar(i, t, cx)));
  }
}
