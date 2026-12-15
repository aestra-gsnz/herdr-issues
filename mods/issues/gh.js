// gh, run as the right GitHub account. With several accounts logged in to gh,
// only the active one is used by default, so another account's private
// repositories look like they don't exist. Each call names the accounts it
// may need (a repository's owner, the owners of a folder's remotes): the first
// one that is logged in to gh lends its token, and otherwise the active
// account is used, as before. An organization's name isn't an account and
// just falls through.
import { exec, window } from "herdr";

export const SH = () => (window()?.platform === "windows" ? "C:/Program Files/Git/bin/sh.exe" : "sh");

// Picks the token of the first of $1's accounts that gh has, then runs the rest.
// It goes into gh's environment only, never onto a command line.
const AS = 'for u in $1; do t=$(gh auth token --user "$u" 2>/dev/null) && [ -n "$t" ] && { export GH_TOKEN="$t"; break; }; done; shift; exec gh "$@"';

// Account names as gh logins can be: letters, digits and dashes.
const names = (as) => [as ?? []].flat().map(String).filter((u) => /^[A-Za-z\d-]+$/.test(u));

// The owner of "owner/repo".
export const owner = (repo) => String(repo ?? "").split("/")[0];

// exec("gh", args, options), as the first logged-in account of `as`.
export function gh(args, { as, ...options } = {}) {
  const users = [...new Set(names(as))];
  return users.length ? exec(SH(), ["-c", AS, "sh", users.join(" "), ...args], options) : exec("gh", args, options);
}

// A shell snippet that sets GH_TOKEN as gh() would, for scripts that run gh themselves.
export const asAccount = (as) => {
  const users = [...new Set(names(as))];
  return users.length ? `for u in ${users.join(" ")}; do t=$(gh auth token --user "$u" 2>/dev/null) && [ -n "$t" ] && { export GH_TOKEN="$t"; break; }; done; ` : "";
};
