# Herdr Issues

![Herdr Issues: GitHub issues right next to your terminals and coding agents](social.png)

A GitHub and Linear issues panel for the [Herdr](https://herdr.dev) desktop app. It sits next to Files and Changes in the tab bar, follows the repository of the terminal you're in (or the Linear team you pick), and opens issues in a GitHub-style view where you can comment, edit labels, assign yourself, close and reopen, or hand the issue to a new agent.

![Issues panel](preview.png)

- **Follows your focus.** The panel shows the issues of the GitHub repository of the focused terminal. Each space remembers its own repository, so a terminal outside any repository keeps showing that one.
- **In this terminal.** Issue numbers (`#123`) and issue or pull request links on the focused terminal's screen are listed at the top, newest first, so an agent's "fixed #55" is one click away. This covers local terminals only: reading a remote one every few seconds made typing in it lag.
- **Open and closed, sorted your way.** Filter on open or closed, all or assigned to you, or by text, and sort the way GitHub does: newest, oldest, recently updated, least recently updated, most commented.
- **Copy it.** Copy an issue's link, `owner/repo#123` or `#123` from the issue view, or by right-clicking it in the list.
- **Fast.** Issues are cached per repository. After the first fetch, only what changed since the last sync is fetched, every 30 seconds while the panel is open.
- **Linear too.** A GitHub | Linear switch in the panel's header, remembered per space. In Linear, pick a team per space; its issues list, filter and sort the same way (completed and canceled count as closed), `ENG-123` on the terminal's screen is listed at the top, and the issue view lets you comment and change status, assignee and labels.
- **Start agent.** A button in the issue view opens a new tab in the same space and folder running `claude`, with the issue as its first message: it reads a GitHub issue with `gh`, and a Linear one through Claude's Linear MCP connector.
- **A GitHub-style issue view.** The timeline as github.com draws it: comments with avatars, roles and reactions, and the events between them (labels, assignments, references, commits, closing). Markdown with tables, code and screenshots (also from private repositories), `#123` links that open in place with Back, a comment box with preview, and a sidebar for assignees, labels, milestone, linked pull requests and participants.

![Issue view](issue.png)

## Install

You need the [GitHub CLI](https://cli.github.com) (`gh`), logged in with `gh auth login`.

For Linear you also need the [1Password CLI](https://developer.1password.com/docs/cli/) (`op`) and a Linear personal API key (Linear → Settings → Security & access → Personal API keys). Save the key in 1Password as an API Credential named **Linear API Key** in your **Personal** vault, or point the mod at another item in `~/.config/herdr-app/data/issues/linear.json`:

```json
{ "key": "op://Vault/Item/field" }
```

The key is read with `op read` the first time the Linear view needs it (1Password may ask you to approve it), kept in memory for that run, and sent only to `api.linear.app` and `uploads.linear.app`.

Start agent runs `claude` ([Claude Code](https://claude.com/claude-code)); for Linear issues it expects Claude to have Linear's MCP connector.

Clone this repository and link the mod into Herdr's home, so a `git pull` updates it:

```sh
git clone https://github.com/jankeesvw/herdr-issues.git ~/Documents/github.com/jankeesvw/herdr-issues
ln -s ~/Documents/github.com/jankeesvw/herdr-issues/mods/issues ~/.config/herdr-app/mods/issues
cp ~/Documents/github.com/jankeesvw/herdr-issues/layouts/main-issues.json ~/.config/herdr-app/layouts/
herdr-app do layout.switch --name main-issues
```

`main-issues` is Herdr's own `main` layout (0.1.9) with the Issues panel and its button added. `ctrl-shift-l` switches back to any other layout.

### Your own layout

Already have a layout of your own? Add two blocks to it. The panel goes in the side panel stack with Files and Changes:

```json
{ "id": "panel-body", "type": "stack", "children": [
  { "id": "files", "type": "block", "content": { "mod": "files" } },
  { "id": "changes", "type": "block", "content": { "mod": "changes" } },
  { "id": "issues", "type": "block", "content": { "mod": "issues" } } ] }
```

And the Issues button next to the tab bar, which opens and closes that panel:

```json
{ "id": "tab-bar", "type": "row", "size": { "px": 42 }, "resizable": false, "children": [
  { "id": "tabs", "type": "block", "window_drag": true, "content": { "mod": "tabs" } },
  { "id": "issues-button", "type": "block", "size": { "px": 78 }, "window_drag": true, "content": { "mod": "issues", "props": { "button": true } } } ] }
```

The mod also works as a pane of its own: `herdr-app do pane.split --direction right --mod issues`.

## What it runs and stores

The mod runs `gh` (on the machine of the space, for remote spaces) and `hc read` on the focused terminal to find issue numbers. For Linear it calls Linear's GraphQL API with `fetch` and runs `op read` for the key. It changes issues only when you press a button in the issue view; Start agent opens a tab running `claude`. Its cache lives in `~/.config/herdr-app/data/issues/`, next to the icons, GitHub avatars and issue images it saves there (Herdr doesn't load images from a symlinked mod folder). Images on github.com are fetched with your `gh` token, which only goes to github.com; images on uploads.linear.app with your Linear key, piped from `op read`. Linear caches sit beside GitHub's as `repo-linear__KEY.json`.

## License

MIT
