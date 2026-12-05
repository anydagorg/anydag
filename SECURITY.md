# Security policy

AnyDag runs on your machine and edits the files in your folders, so we take reports about it
seriously. Thank you for taking the trouble to send one.

## Reporting a vulnerability

**Please do not open a public issue, pull request or discussion for a security problem.**

Report it privately with GitHub's private vulnerability reporting:

**<https://github.com/mouhcineToumi/anydag/security/advisories/new>**

Only the maintainer ([@mouhcineToumi](https://github.com/mouhcineToumi)) can see the report. If that
form is not available to you, contact @mouhcineToumi privately on GitHub and ask for a private way to
send the details; do not put them in the message itself.

### What to include

The more of this you can give, the faster it can be fixed:

- what is affected and the **version** (Settings → About, or `anydag --version`), and the OS;
- how it runs: the desktop app, `anydag serve`, `anydag mcp`, or the sync server;
- **steps to reproduce**, or a proof of concept, and what an attacker gains (read or write files,
  run code, reach the token, leak notes or keys);
- what the attacker must already have or do (a malicious note or board someone opens, a web page
  open in the browser, a hostile sync server, another local user);
- any suggested fix, if you have one.

Please do not include real secrets, a person's vault, or anything you are not allowed to share.

## What to expect

AnyDag is maintained by one person, so these are intentions and not a contract:

- the report is acknowledged, usually within a few days;
- it is assessed and you hear whether it is accepted, and if not, why;
- a fix is prepared privately, released, and then disclosed in a GitHub security advisory, crediting
  you unless you would rather not be named;
- please give a reasonable time to ship a fix before you publish your own write-up, and we will say
  if we need longer than you expected.

We do not run a bug bounty.

## If a secret was committed

The repository is public, so a secret that reached GitHub — in a commit, a branch, a pull request or
an issue — is published. Forks, clones and caches keep it whatever happens to the history. In order:

1. **Revoke or rotate it at its source** (the GitHub token, the API key, the database password)
   before anything else. Until then it works for whoever copied it.
2. Remove it from the code and put it where it belongs: the environment, or a git-ignored file.
3. If it is ours (the maintainer's or a deployment's), say so in a private report as above, so the
   deployment is checked for use of it.

`scripts/secrets.sh` runs gitleaks in the pre-commit hook and in CI on every pull request and push, and
over the whole history every night. GitHub's secret scanning and push protection are on for the
repository as well.

## Supported versions

Only the **latest stable release** receives security fixes. Nightly builds
(`X.Y.Z-nightly.…`) are previews of `develop` and are not supported; if a problem exists in `main`
or the latest stable release, say so and it will be fixed there first.

| Version | Supported |
|---|---|
| the latest stable release | yes |
| older stable releases | no — please update |
| nightly pre-releases | no |

## Scope

In scope — anything that lets someone who is not the person at the keyboard read, change or run
something they should not:

- **The local server's gate.** Every request to the API must carry the per-launch token *and* a
  `Host` of `127.0.0.1`, `localhost` or `[::1]`. A bypass (a request that reaches a route without
  both, DNS rebinding, a cross-site request that writes into a vault, a token written to a log or
  into page script, `/?token=` handling) is in scope. So is anything that lets the `anydag serve`
  cookie reach another port of this machine, or reveals the secret path it is bound to
  (`/s/<secret>/`, minted per launch and kept by the page in its own origin's storage): a cookie is
  not bound to a port, so that path is the only thing keeping another local user who listens on a
  loopback port from receiving it. The known limit: a secret that leaks reopens that attack until the
  server restarts.
- **The desktop shell.** The `anydag://` scheme and its page key for writes, window isolation and
  sandboxing, what is allowed to open in the OS (`shell.openExternal`), deep links, the `anydag` shim,
  key storage through `safeStorage`, and the updater.
- **File handling.** Path traversal or escape from a vault, serving an attachment in a way that runs
  script on the app's origin, the trash, the unpack of an export or import.
- **The sync server and client.** Anything that lets the server, or another account, read plaintext
  or learn paths; weakening of the end-to-end encryption or the pairing flow; quota and
  rate-limit bypasses that cause real harm; the open `/v1/logs` endpoint.
- **The MCP server and the Assistant.** An agent reaching beyond the tools, vault or mode it was
  given: the Assistant's request guard, approvals and grants, and chat Undo and Redo confinement to
  the vault.
- **Logs.** Anything that makes the opt-in logs carry more than their documented vocabulary, or send
  without a yes.
- **Other calendars** (#738). The one place the local server asks a host somebody else runs for
  something on its own: it reads the calendar addresses a person adds in Settings → This computer →
  Other calendars, when the calendar opens and when they ask, never on a timer. In scope: an address
  that leaks (into a vault, what sync sends, a log or the anonymous logs, an error, any answer of a
  route or an MCP tool after it is saved, or a file in the app's home readable by another user — it
  is kept in `<home>/calendars.json`, mode `0600`); an agent or a page other than Settings adding,
  reading or removing one; a fetch that gets past what it refuses; and a calendar file whose content
  runs or loads anything on the page. **What the fetch refuses** (`server/calendars.ts`,
  `server/fetch.ts`, each limit a named constant): any scheme but `https:` (`webcal:` is read as
  `https:`); a name or a password in the address; an address whose host resolves to anything but a
  public address — this machine, its own network, link-local, and every other reserved range — checked
  again at every redirect (five at most), with the connection made to the address that was checked;
  more than 5 MB; more than 15 seconds for all of it; and an answer that is not a calendar. **So a
  calendar served on the person's own network is not read**, by design for now. What comes back is
  read as untrusted text: every value is cut to a length, kept as text and drawn as text.

Out of scope:

- an attacker who already has your user account, your unlocked machine or the contents of your app
  home (the token is a per-launch secret on your own machine, not a defence against local malware);
- problems in a model provider, Claude Code, OpenCode, Codex, or another tool that AnyDag only calls;
- a note, board or attachment that is *only* ugly, broken or crashes the page when opened (a bug —
  please file an issue);
- denial of service by a huge file on a machine the attacker already controls;
- reports from automated scanners with no demonstrated impact, and missing hardening headers on a
  server that is bound to loopback;
- the unsigned state of the desktop builds, which is known and documented in the README.

If you are unsure whether something is in scope, report it privately anyway.
