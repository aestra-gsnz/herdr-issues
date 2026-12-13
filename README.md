# Herdr Issues

![Herdr Issues: GitHub issues right next to your terminals and coding agents](social.png)

A GitHub issues panel for the [Herdr](https://herdr.dev) desktop app. It sits next to Files and Changes in the tab bar, follows the repository of the terminal you're in, and opens issues in a GitHub-style view where you can comment, edit labels, assign yourself, close and reopen.

![Issues panel](preview.png)

- **Follows your focus.** The panel shows the issues of the GitHub repository of the focused terminal. Each space remembers its own repository, so a terminal outside any repository keeps showing that one.
- **Or pick one.** The labelled Repository field lists your repositories with issues, so you can open one without a terminal in it; the choice holds until you focus a terminal in another folder. To list other accounts' or organizations' repositories, name them in `~/.config/herdr-app/data/issues/github.json`: `{ "owners": ["your-org", "another-account"] }`.
- **In this terminal.** Issue numbers (`#123`) and issue or pull request links on the focused terminal's screen are listed at the top, newest first, so an agent's "fixed #55" is one click away. This covers local terminals only: reading a remote one every few seconds made typing in it lag.
- **Open and closed, sorted your way.** Filter on open or closed, all or assigned to you, or by text, and sort the way GitHub does: newest, oldest, recently updated, least recently updated, most commented.
- **Copy it.** Copy an issue's link, `owner/repo#123` or `#123` from the issue view, or by right-clicking it in the list.
- **Fast.** Issues are cached per repository. After the first fetch, only what changed since the last sync is fetched, every 30 seconds while the panel is open.
- **A GitHub-style issue view.** The timeline as github.com draws it: comments with avatars, roles and reactions, and the events between them (labels, assignments, references, commits, closing). Markdown with tables, code and screenshots (also from private repositories), `#123` links that open in place with Back, a comment box with preview, and a sidebar for assignees, labels, milestone, linked pull requests and participants.

![Issue view](issue.png)

## Linear

The panel can show a [Linear](https://linear.app) team's issues instead, next to GitHub's: a **GitHub | Linear** switch in its header picks the source, per space.

- **Team.** Linear has no link to a repository, so each space picks a team in the labelled Team field. The list, filters and sort work as for GitHub; completed and canceled issues count as closed, and each row has a dot in its status's color.
- **Project.** A labelled Project field beside Team narrows the list to one of the team's projects, or shows all of them. Each team remembers its own.
- **In this terminal.** The team's identifiers (`ENG-12`) and Linear issue links on the focused terminal's screen are listed at the top, as `#123` is for GitHub.
- **Issue view.** A Linear issue opens in the same dialog as GitHub's: its description and comments (replies indented), and a sidebar with status, assignee, priority, labels, project, cycle and links such as pull requests. Screenshots uploaded to Linear show as on GitHub. Identifiers in its text are links that open in place, with Back. Comment (with preview), change the status, assign or unassign yourself and edit labels there; the panel's list follows.
- **Setup.** Create a personal API key in Linear (Settings → Security & access → Personal API keys) and save it, on its own, in `~/.config/herdr-app/data/issues/linear-key`. Until there is one, the panel says how to add it.
- **Or from a password manager.** To keep the key out of files, name a command that prints it in `~/.config/herdr-app/data/issues/linear.json`, and it's used instead of the key file. It runs once a session, so the password manager asks once:

  ```json
  { "keyCommand": ["op", "read", "op://Private/Linear/credential"] }
  ```

  That's the 1Password CLI; on a Mac, `["security", "find-generic-password", "-s", "linear", "-w"]` reads it from the Keychain.

## Install

You need the [GitHub CLI](https://cli.github.com) (`gh`), logged in with `gh auth login`.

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

The mod runs `gh` (on the machine of the space, for remote spaces) and `hc read` on the focused terminal to find issue numbers. It changes issues, on GitHub or Linear, only when you press a button in the issue view. Its cache lives in `~/.config/herdr-app/data/issues/`, next to the icons, GitHub avatars and issue images it saves there (Herdr doesn't load images from a symlinked mod folder). Images on github.com are fetched with your `gh` token, which only goes to github.com. For Linear it reads the API key from `data/issues/linear-key` (or runs your `keyCommand`) and sends it only to `api.linear.app` and, for images, `uploads.linear.app`, and caches a team's issues there too.

## License

MIT
