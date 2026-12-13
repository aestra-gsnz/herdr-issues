import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, closeOverlay } from "herdr";
import { Viewer, ago, openUrl, labelChip, copyMenu } from "./viewer.js";
import { gql } from "./linear.js";

// One Linear issue in the issue dialog. It draws with the GitHub view's parts
// (cards, buttons, markdown, pictures) and replaces what differs: the data, one
// GraphQL query, and the sidebar. Props { identifier, me }.

const DETAIL = `id identifier title url description createdAt priority priorityLabel
  creator { displayName avatarUrl } assignee { id displayName avatarUrl }
  state { id name type color }
  team { name }
  labels { nodes { id name color } }
  project { name } cycle { number name }
  attachments { nodes { title subtitle url } }
  comments(first: 100) { nodes { body createdAt parent { id } user { displayName avatarUrl } botActor { name avatarUrl } } }`;
const PRIORITY = ["No priority", "Urgent", "High", "Medium", "Low"];
const LINK = "#4493f8";

// Linear's colors come with a #; labelChip takes GitHub's, without.
const chip = (l, t) => labelChip({ name: l.name, color: l.color.replace(/^#/, "") }, t);
// Avatars are cached by name, next to GitHub logins: Linear's get a prefix.
const person = (user, bot) => {
  const name = user?.displayName ?? bot?.name ?? "Linear";
  return { login: `linear:${name}`, name, avatar: user?.avatarUrl ?? bot?.avatarUrl };
};

export class LinearViewer extends Viewer {
  constructor({ identifier, me }, overlay, cx) {
    // The base keys its cache and history by repo + number: the team key and the identifier.
    super({ repo: identifier.split("-")[0], number: identifier, on: null, data: null, me }, overlay, cx);
  }

  load(cx) {
    const identifier = this.number, id = this.id(), current = () => this.id() === id;
    this.issue = this.cache[id] ?? null; this.error = null; this.loading = true;
    cx.spawn(async (cx) => {
      try {
        const { issue } = await gql(`query($id: String!) { issue(id: $id) { ${DETAIL} } }`, { id: identifier });
        if (!issue) throw new Error(`${identifier} not found`);
        this.cache[id] = issue;
        if (current()) this.issue = issue;
      } catch (e) { if (current()) this.error = String(e?.message ?? e); }
      finally { if (current()) { this.loading = false; cx.notify(); } }
    });
  }

  // Read-only: GitHub's #123 isn't a reference here, and links open in the browser.
  linkify(markdown) { return markdown; }
  link(url) { if (/^https?:\/\//i.test(url)) openUrl(url); }
  comment() {}

  // Linear's status mark: hollow before work starts, half filled while it's
  // going, filled when it's done or canceled.
  statusDot(s, size = 12) {
    return div().size(size).flex_none().rounded(size / 2).border_2().border_color(s.color)
      .when(s.type === "started", (e) => e.bg(`${s.color}66`))
      .when(s.type === "completed" || s.type === "canceled", (e) => e.bg(s.color));
  }

  // The description, then the comments in order (replies indented).
  thread(i, t, cx) {
    const first = { first: true, ...person(i.creator), at: i.createdAt, body: i.description };
    const comments = [...i.comments.nodes].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
      .map((c) => ({ ...person(c.user, c.botActor), at: c.createdAt, body: c.body, reply: Boolean(c.parent) }));
    return [this.card("issue-body", first, t, cx), ...comments.flatMap((c, n) => [this.joint(t), this.card(`issue-comment-${n}`, c, t, cx)])];
  }

  card(key, c, t, cx) {
    return v_flex().flex_none().rounded(6).border_1().border_color(t.border).overflow_hidden().bg(t.background).when(c.reply, (e) => e.ml(24))
      .child(h_flex().h(38).px(12).gap(8).items_center().bg(t.raised).border_b(1).border_color(t.border).text_size(13)
        .child(this.pic(c.login, c.avatar, 20, t, cx))
        .child(div().font_semibold().text_color(t.foreground).child(c.name))
        .child(div().text_color(t.muted).child(c.first ? `created ${ago(c.at)}` : ago(c.at))))
      .child(div().px(16).py(14).text_size(14).child(c.body?.trim()
        ? this.markdown(key, c.body, t, cx)
        : div().text_color(t.muted).italic().child("No description provided.")));
  }

  sidebar(i, t, cx) {
    const none = (text) => div().text_size(12).text_color(t.muted).child(text);
    const value = (text) => div().text_size(13).font_semibold().child(text);
    return v_flex().id("issue-sidebar").w(264).flex_none().min_h(0).overflow_y_scrollbar().pl(8).pr(24).pt(6)
      .child(this.section("Status", t, h_flex().gap(8).items_center().text_size(13).font_semibold().child(this.statusDot(i.state)).child(i.state.name)))
      .child(this.section("Assignee", t, i.assignee
        ? h_flex().gap(8).items_center().text_size(13).font_semibold().child(this.pic(`linear:${i.assignee.displayName}`, i.assignee.avatarUrl, 20, t, cx)).child(i.assignee.displayName)
        : none("No one")))
      .child(this.section("Priority", t, value(i.priorityLabel || PRIORITY[i.priority] || PRIORITY[0])))
      .child(this.section("Labels", t, i.labels.nodes.length ? h_flex().gap(4).flex_wrap().children(i.labels.nodes.map((l) => chip(l, t))) : none("No labels")))
      .child(this.section("Project", t, i.project ? value(i.project.name) : none("No project")))
      .child(this.section("Cycle", t, i.cycle ? value(i.cycle.name || `Cycle ${i.cycle.number}`) : none("No cycle")))
      .child(this.section("Links", t, i.attachments.nodes.length
        ? v_flex().gap(8).children(i.attachments.nodes.map((a, n) => v_flex().id(`issue-link-${n}`).cursor_pointer().text_size(13)
          .on_click(() => { if (/^https?:\/\//i.test(a.url)) openUrl(a.url); })
          .child(div().font_semibold().hover((s) => s.text_color(LINK)).child(a.title || a.url))
          .when(Boolean(a.subtitle), (e) => e.child(div().text_size(12).text_color(t.muted).truncate().child(a.subtitle)))))
        : none("No pull requests or links")));
  }

  render(cx) {
    const t = theme(), i = this.issue;
    const bar = h_flex().h(32).gap(8).items_center()
      .when(this.history.length > 0, (e) => e.child(this.button("issue-back", "Back", t, (_e, cx) => this.back(cx), { glyph: "back" })))
      .child(div().text_size(13).text_color(t.muted).child(i ? `Linear · ${i.team.name}` : "Linear"))
      .child(div().flex_1().min_w(0).text_size(12).text_color(t.ansi1).truncate().child(i && this.error ? this.error : ""))
      .when(this.loading, (e) => e.child(h_flex().gap(6).items_center().text_size(12).text_color(t.muted)
        .child(svg("mods/workspace-chrome/spinner.svg").size(12).text_color(t.working).spin(900)).child("Refreshing")))
      .when(Boolean(i) && !this.loading, (e) => e.child(this.button("issue-refresh", "Refresh", t, (_e, cx) => { this.load(cx); cx.notify(); }, { glyph: "refresh" })))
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
            .text_size(14).font_semibold().child(this.statusDot(i.state, 14)).child(i.state.name))
          .when(i.priority > 0, (e) => e.child(this.badge(PRIORITY[i.priority], t)))))
      .child(h_flex().flex_1().min_h(0).items_start()
        .child(v_flex().id(`issue-thread-${this.id()}`).flex_1().min_w(0).h_full().overflow_y_scrollbar().pl(32).pr(24).py(20)
          .children(this.thread(i, t, cx))
          .child(div().flex_none().h(24)))
        .child(this.sidebar(i, t, cx)));
  }
}
