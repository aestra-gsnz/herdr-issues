# Herdr Issues

A side panel beside Files and Changes that lists the GitHub issues of the repository the focused terminal is in, or the Linear issues of a team picked per space, with the issues that terminal mentions at the top, and a GitHub-style dialog to read an issue, comment, edit its labels, assign yourself, close and reopen it, or start an agent on it.

![Herdr Issues](preview.png)

## What you see

- **The Issues button**, at the right end of the tab bar after Files and Changes: a 26px pill with a circle-dot icon and "Issues", `selected` while its panel shows, `chrome` otherwise, like the tab bar's own panel buttons.
- **The panel**, in the side panel column (368px by default) as a card: 10px radius, 1px `border`, `background`.
  - A 42px header: a green (`ansi2`) circle-dot icon, a segmented "GitHub | Linear" switch, the repository (`owner/name`) or the Linear team's name with a small ▼ (11px, `dim`, truncated, right-aligned) and a bordered "Refresh" button with a round arrow icon, or a spinner and "Syncing".
  - A filter area: a text field ("Filter issues") with a sort button ("Newest ▼"); below it two segmented controls, "Open 177 | Closed 100" on the left and "All | Mine" on the right.
  - The list: rows of `#number` (40px wide, `dim`) and the title (wrapping). Linear rows show the identifier (`ENG-12`, 70px) after a 9px dot in the status's color, hollow for triage, backlog and unstarted, filled otherwise. When the focused terminal mentions issues, an "In this terminal" heading comes first with those rows (closed ones with a purple `ansi5` number), then a heading for the list below.
  - Before any repository has been seen: a centered circle-dot icon, "No repository yet" and "Focus a terminal inside a GitHub repository and its issues show up here." The header stays, so Linear can be chosen.
  - In Linear, before a team is chosen (or after clicking the team name): "Show issues from" and a row per team, key (54px, `dim`) and name, with a check on the current one. Without a key: "Linear API key needed", the `op` error and where to save the key, and a "Try again" button; while the first request runs, "Connecting to Linear…".
- **The issue dialog**, 86% by 90% of the window, drawn after github.com's issue page:
  - A top bar: the repository, a Back button after following a link, an error if the last action failed, a spinner while refreshing or saving, and Refresh, Start agent (a robot icon; not on pull requests), Copy, Open on GitHub and close buttons.
  - The title at 30px, regular weight, wrapping word by word with a `muted` `#number` after its last word. Below it a 32px state pill in GitHub's fixed colors (white on `#238636` Open, `#8957e5` Closed or Merged, `#6e7681` not planned) and an outlined pill per linked pull request.
  - Left, the timeline: full-width cards (6px radius, `border`) with a 38px `raised` header holding a 20px GitHub avatar, the login, "opened on Sep 26" or "29d ago", and pills for bot, Author and the GitHub role (Owner, Member, Contributor). Below the markdown, reaction pills (emoji and count). Events sit between the cards on a 2px line 20px in: a 28px round icon (tag, person, pencil, signpost, link, commit; filled purple for closed, green for reopened, grey for not planned), a 16px avatar, the bold login and what happened ("added Bug label", "closed this as completed", "mentioned this" with the referencing issue or pull request below, "added a commit that references this issue" with its short SHA). Then "Add a comment": a card with Write and Preview tabs, a textarea growing from 4 to 14 rows, "Close issue" (with a ▾ for completed or not planned) or "Reopen issue", and a green "Comment" button.
  - Right, a 264px sidebar of sections split by lines: Assignees ("No one · Assign yourself"), Labels (GitHub-style chips, with Edit), Milestone, Development (the linked pull requests) and Participants (avatars).
- **The Linear issue dialog**, the same size and drawn with the same parts: the top bar says "Linear · Team" and has Open in Linear; the title is followed by the `muted` identifier; below it a 32px pill in the status's color (a 14px status dot and its name on a 15% tint) and a priority badge. The timeline is the description card ("created 3d ago") and the comments, replies indented 24px, then "Add a comment" with Write, Preview and Comment only. The sidebar: Status (Edit lists the team's statuses by type, then position), Assignee, Priority, Labels (Edit lists the team's labels), Project, Cycle and Links (attachments such as pull requests).
- **The copy menu**, a 300 by 222 popup (170 high for Linear, with no reference line): Copy link, Copy reference (`owner/repo#27`), Copy number (`#27`) and Copy number and title, each with the text it copies below it.
- **The sort menu**, a popup: "Sort by" and Newest, Oldest, Recently updated, Least recently updated, Most commented, with a check on the current one.

## How it behaves

- The panel follows the focused terminal's folder (`panes()[i].cwd`), resolved to a repository with `gh repo view`. Each space remembers the repository its terminals were last in (across restarts): a folder outside any GitHub repository keeps it, and a space that never had one shows the empty state, never another space's repository.
- A repository's issues show at once from the cache. The first time, and every 6 hours, the panel fetches all open issues (up to 300) and the 100 most recently closed, in full. Every 30 seconds in between it fetches only issues updated since the last sync (`--search updated:>=…`, two minutes of overlap), in either state, and merges them. Refresh syncs now.
- While the panel isn't the shown side panel, it doesn't sync or read terminals; showing it syncs at once.
- Every 3 seconds it reads the focused terminal (`hc read --lines 300`) for `#123` and links to the repository's issues or pull requests, newest line first and each line left to right, up to 8. Numbers that aren't open issues are looked up once (`gh issue view`) and remembered, including ones that don't exist. A remote terminal (addressed `machine/t1`) isn't read: doing that every few seconds made typing in it lag.
- Filtering matches `#number` and title. Mine keeps issues assigned to the `gh` user. The counts on Open and Closed are of the cache.
- Clicking a row opens the dialog with the cached issue, which shows at once and refreshes behind it.
- In the dialog, `#123` and `owner/repo#123` outside code are links: issue and pull request links open in the dialog, with Back; other links open in the browser.
- Opening an issue loads it in full (`gh issue view` with milestone, linked pull requests and reactions) and its timeline (`gh api --paginate --slurp repos/…/issues/N/timeline`); label changes by one person within a minute are one line, and project and subscription events are left out. Avatars are downloaded once (`curl` from the timeline's `avatar_url`, else `github.com/<login>.png`) into `data/issues/avatars/`; bots without one get an initial.
- Images in a body or comment (`![alt](url)`, `<img src width>`, outside code) are cut out of the markdown, which draws none, and drawn between its runs: downloaded once into `data/issues/images/`, measured from the file's header (PNG, JPEG, GIF, WebP, SVG), at their width attribute or own width but never wider than the thread column. github.com URLs (private repositories' attachments) go with the `gh` token, piped to `curl -H @-` and dropped by curl on the redirect to GitHub's storage host. Clicking one opens the file.
- Copy (in the issue's top bar, or right-clicking a row in the panel) opens the copy menu; picking a line writes it to the clipboard (`cx.write_to_clipboard`) and shows a "Copied" toast.
- Comment posts the box (also Ctrl+Enter); Preview renders it. Close and Reopen take the box's text along as a comment. Edit lists the repository's labels with a check on the issue's; clicking one adds or removes it at once. Every change runs `gh issue …`, reloads the issue and tells the panel through shared state, which fetches that one issue so the list is current.
- The tab bar remembers each space's side panel only if it's in shared `workspace.panels`; the button adds `issues` there.
- The GitHub | Linear switch and the Linear team are kept per space (`localStorage` `sources` and `linearTeams`).
- Linear: the first request reads the API key with `op read --no-newline <ref>` (the ref from `data/issues/linear.json`'s `key`, else `op://Personal/Linear API Key/credential`), once per run, and keeps it in memory; a 401 forgets it. It then loads the viewer and the workspace's teams. The team's issues sync like a repository's: open ones (up to 300) and the 100 most recently updated completed or canceled ones in full, then every 30 seconds `updatedAt >= last sync - 2 min`, through `fetch` to `https://api.linear.app/graphql`. Open and Closed follow the status type. Mine compares the assignee with the viewer's id.
- Linear mentions: `KEY-123` of the chosen team on the focused terminal, newest line first, looked up once with `issue(id: "KEY-123")`. In the dialog, identifiers of any of the workspace's teams outside code are links that open in place, with Back.
- Linear changes: Comment (`commentCreate`), a status (`issueUpdate` `stateId`), Assign yourself or Unassign me (`assigneeId`), and labels (`issueAddLabel`, `issueRemoveLabel`, shown at once). Each reloads the issue and sets shared `issues.changed` with `{ linear: true, identifier }`; the panel refetches that issue.
- Start agent runs `tab.new` with `name` (`#12` or `ENG-12`), `argv: ["claude"]`, the space and the focused terminal's folder from when the panel opened the dialog, and a `task`: for GitHub, work on `owner/repo#12` (title, link), read it with `gh issue view 12 -R owner/repo --comments` first and reference it in commits and the pull request; for Linear the same with the identifier, read through the Linear MCP tools. The dialog closes.

## Built from

- **Layout** (`layouts/main-issues.json`): Herdr's `main` 0.1.9. The `tabs` block sits in a 42px row `tab-bar` with a 78px block `issues-button` (`{ mod: "issues", props: { button: true } }`, `window_drag`). The `panel-body` stack gets a third child `issues` (`{ mod: "issues" }`).
- **Mod** `mods/issues/`: `main.js` is the panel, the button (props `button`), the sort menu (overlay props `sortMenu`) and the dialog (overlay props `issue: { repo, number, on, data, me }`), which `viewer.js` draws. `icons.js` writes its Lucide icons to `data/issues/icons/` and downloads avatars to `data/issues/avatars/`; `pictures.js` splits markdown around its images and downloads and measures them. The copy menu is overlay props `copyMenu: { url, ref, number, title }`. `linear.js` is the Linear client (key, `gql`, list sync, mentions) and `LinearViewer`, which extends `Viewer` and overrides `load`, `link`, `linkify`, `change`, `thread`, `card`, `composer`, `sidebar`, `render` and `agentTask`; the panel opens it with overlay props `linear: { identifier, me, keys, space, folder }`. `linear-key.js` says where the key is.
- **herdr**: `spaces`, `panes`, `focused`, `layout`, `theme`, `exec`, `hc`, `checking`, `run` (`layout.select`, `layout.show`, `layout.hide`, `tab.new`), `openOverlay`, `closeOverlay`, `props`, `shared` / `setShared` (`issues.sort`, `issues.changed`, `workspace.panels`), `appHome`, `localStorage` (repositories per folder, the `gh` login, the last repository), `fs/promises` (the cache).
- **gpui-base**: `TextView.markdown` with `on_link_click`, `TextareaState` / `Textarea`, `InputState` / `Input`.
- **Programs**: `gh` (`repo view`, `api user`, `issue list`, `issue view`, `issue comment`, `issue close`, `issue reopen`, `issue edit`, `label list`, `api …/timeline`), `curl` (avatars and images), `op` (`read`, the Linear key), `claude` (started by Start agent).
- **Network**: `fetch` POST to `https://api.linear.app/graphql` with the key in `Authorization`.

## Watch out

- Herdr doesn't draw SVGs or images from a symlinked mod folder (JavaScript loads fine), so icons and avatars live in the data folder and are drawn only once they're on disk; drawing a missing file first would leave it blank.
- The markdown view (`TextView.markdown`) draws no images at all, not even the alt text.
- There's no inline styled text: the title is one element per word in a wrapping row, so the muted number can follow its last word.
- Saving a mod file reloads it; a dialog that was loading at that moment shows "interrupted". Reopen it.
- Herdr doesn't dock a symlinked mod from `mod.json`; `place` is `none` and the layout places it.
- `init`'s first argument isn't the overlay's props: read them with `props()`.
- The cache file holds full issues (bodies and comments) and is around 1 MB for 400 issues. A cache without `version: 2` starts with a full fetch.
- GitHub search can lag a few seconds behind a change, which the two minute overlap covers; the dialog's own changes don't wait for it.
- Pull requests open in the dialog read-only: no comment box, labels or state buttons.
- `exec` has no stdin and `fetch` returns no bytes, so Linear's private uploads go through `sh -c 'op read … | sed … | curl -H @-'`: the key stays out of every command line.
- `herdr-app check` runs `init`; the key is never read while `checking()`, so a check doesn't ask 1Password.
- `run` returns nothing, so Start agent can't report a failed `tab.new`; Herdr shows its own toast.
- A subclass constructor can't set fields before `super()`, and `Viewer`'s constructor calls `load`: `LinearViewer` passes everything through the base's props.
- Linear has no repository: the team is a choice per space, and nothing guesses it from the folder.
- Linear's query complexity limit: list pages ask for 100 issues with `comments(first: 25)` only to count them for Most commented.

## Done when

- `herdr-app check ~/.config/herdr-app/mods/issues` passes.
- The tab bar shows Files, Changes and Issues; Issues opens and closes the panel, and switching spaces restores it.
- In a terminal inside a GitHub repository, the panel lists its open issues; Closed, Mine, the filter and each sort order change the list.
- `echo "#12"` in that terminal puts #12 under "In this terminal" within 3 seconds.
- A row opens the dialog at once; a `#number` link in the body opens that issue with Back.
- A comment, a label change, close and reopen show on github.com and in the panel's list.
- Linear: without the 1Password item, the panel shows "Linear API key needed"; with it, choosing a team lists its issues, and `echo "ENG-12"` puts it under "In this terminal".
- In a Linear issue, a comment, a status, Assign yourself and a label change show in Linear and in the list.
- Start agent opens a tab named after the issue, in the same folder, with `claude` working on it.
