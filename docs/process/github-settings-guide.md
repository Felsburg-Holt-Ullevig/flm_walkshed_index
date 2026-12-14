# GitHub settings for the project lead

Purpose: Settings the project lead changes by hand on GitHub, with where to find each and what it does.
Status: Current
Read when: Setting up or reviewing repository protections, or after the documentation-check work in [`documentation-organization-brief.md`](documentation-organization-brief.md) merges.

This guide is for a reader who is not a developer. Each item says what the setting does in plain terms, where to find it, and what to choose. GitHub renames menu items from time to time. If a name here does not match what you see, look for the closest match on the same page.

Agents cannot change these settings, and project rules say they must not. These steps are yours.

The Git and pull request rules for agents in `AGENTS.md` and `DEVELOPER.md` stay as they are. Nothing in this guide changes them.

## Before you start

- You need the **Admin** role on `Felsburg-Holt-Ullevig/flm_walkshed_index`. Some items in §4 need an organization owner.
- To get to repository settings: open the repository on GitHub and click **Settings** (the gear tab at the right of the tab row). If you do not see **Settings**, your role on the repository is not Admin.
- Personal settings (§3) are under your profile picture (top right) → **Settings**.

## 1. Recommended now

### 1.1 Block secrets from being pushed

**What it does.** GitHub scans every push for things that look like passwords, API keys and tokens. With *push protection* on, a push containing one is stopped before it reaches GitHub, and the person pushing is told why. The repository is public, so a leaked key is visible to anyone at once, and deleting it later does not remove it from history. This is free for public repositories.

**Where.** Repository **Settings** → **Advanced Security** (on some accounts called **Code security** or **Code security and analysis**).

**What to choose.**

1. Find **Secret Protection** (or **Secret scanning**) and click **Enable**.
2. Under it, find **Push protection** and click **Enable**.

**How to check it worked.** The page shows both as enabled. Alerts, if any, appear under the repository's **Security** tab → **Secret scanning**.

### 1.2 Keep dependency alerts on

**What it does.** GitHub keeps a list of the outside software packages the project uses (the *dependency graph*) and warns you when one has a known security problem. A later CI check that reviews licences of new packages also depends on the dependency graph.

**Where.** Repository **Settings** → **Advanced Security**.

**What to choose.** Make sure **Dependency graph** and **Dependabot alerts** are both enabled. Dependabot version updates are already configured in the repository and need no change.

### 1.3 Limit what automated workflows can do

**What it does.** The project's automated checks (GitHub Actions) receive a temporary key each time they run. These options limit that key so a faulty or tampered workflow cannot change code or approve its own pull requests. The project's workflow already asks for read-only access; this makes read-only the default for any future workflow too.

**Where.** Repository **Settings** → **Actions** → **General** → scroll to **Workflow permissions**.

**What to choose.**

1. Select **Read repository contents and packages permissions**.
2. Leave **Allow GitHub Actions to create and approve pull requests** unticked.
3. Click **Save**.

**What it will not break.** The deployment to GitHub Pages asks for its own permissions inside the workflow file, so it keeps working.

### 1.4 Hide your email address on commits

**What it does.** Every commit records an email address, and in a public repository anyone can read it. GitHub can replace your real address with a private one ending in `users.noreply.github.com`, and can refuse a push that would expose your real address. Project rules already require the noreply address; this makes GitHub enforce it for your own pushes.

**Where.** Your profile picture → **Settings** → **Emails**.

**What to choose.**

1. Tick **Keep my email addresses private**.
2. Tick **Block command line pushes that expose my email**.

**Limit.** This protects only your account's pushes. It does not check other contributors' commits.

## 2. After the documentation-check work merges

The agent brief adds a check called **Check documentation conventions**. It runs as a step inside the existing **Verify foundation** check, which your ruleset already requires.

**What you need to do.** Nothing in GitHub settings. Because the new step is inside a check that is already required, a pull request that breaks the documentation conventions cannot merge.

**What you do need to do in the pull requests.**

- Phase 2 of the brief changes the reading instructions in `AGENTS.md`. Approve it only if you agree with the reading routes. The brief asks the agent to wait for your written approval in the pull request.
- Several pull requests will list documents under "Needs a decision", where the agent could not tell whether a document is current or replaced. Answer those in the pull request.

**How to check it worked.** On the next pull request, open the **Checks** tab, click **Verify foundation**, and look for a step named **Check documentation conventions** with a green tick.

## 3. Optional

### 3.1 Delete merged branches automatically

**What it does.** After you merge a pull request, GitHub deletes its branch for you. Project rules forbid agents from deleting branches, so without this, old branches build up. This deletes only branches whose pull request has been merged, and a deleted branch can be restored from the pull request page.

**Where.** Repository **Settings** → **General** → scroll to **Pull Requests**.

**What to choose.** Tick **Automatically delete head branches**.

### 3.2 Restrict file types and sizes at push time

**What it does.** A *push ruleset* refuses pushes that add certain files, such as raw GIS data, zip archives or files above a size limit. Project rules already say raw statewide data and generated archives stay out of the repository; this would make GitHub enforce it.

**Where.** Repository **Settings** → **Rules** → **Rulesets** → **New ruleset** → **New push ruleset**. If **New push ruleset** is not offered, the organization's plan does not include it for this repository. Skip this item; a CI check can do the same job later (listed in the agent brief, §10).

**What to choose if offered.**

1. Name: `Block raw data and large files`.
2. Enforcement status: **Active**.
3. Tick **Restrict file paths** and add `docs/planning/**`, `data/raw/**`, `data/staging/**`, `data/generated/**`.
4. Tick **Restrict file extensions** and add `.gdb`, `.zip`, `.7z`, `.gpkg`. Do not add `.pbf`: the map fonts under `public/fonts/` use it. Before you save, ask an agent to confirm that no tracked file uses the extensions you list.
5. Tick **Restrict file size** and set 10 MB.
6. Leave the bypass list empty.

### 3.3 Require commit email addresses to match a pattern

**What it does.** Refuses commits whose author email is not a GitHub noreply address, for every contributor.

**Where.** In the **main – safety and CI** ruleset (**Settings** → **Rules** → **Rulesets**), look for **Restrict commit metadata**. This option exists only on some GitHub plans. If it is not there, skip it; a CI check can do the same (agent brief, §10).

**What to choose if offered.** Commit author email, **Must match a given regex pattern**, pattern `@users\.noreply\.github\.com$`.

## 4. A decision for you: a separate account for agents

This is not a setting to change now. It is the one change that makes several existing rules enforceable, so it is listed here for you to decide on.

**The issue in plain terms.** Agents open pull requests under your GitHub account. To GitHub, an agent's action looks exactly like your own. Your review ruleset lets you, as an admin, merge without a second approval, so GitHub would also let an agent acting as you merge. "Agents never merge" and "baseline changes need the lead's approval" are therefore followed because the instructions say so, not because GitHub prevents anything else.

**The option.** Create a separate GitHub account (a *machine account*) or GitHub App for agents. Give it the **Write** role, not Admin. Its pull requests would then need your approval like any other contributor's, and it could not bypass the review ruleset.

**What it would involve.**

- Creating the account and adding it to the organization, which needs an organization owner.
- Connecting the agent tools to that account instead of yours. How depends on each tool.
- Deciding whose noreply address its commits use, and updating "Commit identity" in `DEVELOPER.md` and decision 0008.

This does not change the agent push and pull request rules in `AGENTS.md`. It changes which account agents act as. If you go ahead, record it as a new decision record superseding the relevant part of decision 0008.

## 5. Settings already in place

These are described in `DEVELOPER.md` and need no change:

- **main – safety and CI** ruleset: changes reach `main` only through a pull request; **Verify foundation** must pass; conversations must be resolved; force pushes and branch deletion are blocked.
- **main – review** ruleset: one approval and code-owner review required; admins may bypass on pull requests only.
- `.github/CODEOWNERS`: requests your review on every change.
- **Settings** → **Pages** → source set to **GitHub Actions**.
