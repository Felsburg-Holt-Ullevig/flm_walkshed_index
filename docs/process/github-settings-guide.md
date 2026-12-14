# GitHub settings for the project lead

Purpose: Settings the project lead changes by hand on GitHub, with where to find each and what it does.
Status: Current
Read when: Setting up or reviewing repository protections, or after the documentation-check work in [`documentation-organization-brief.md`](documentation-organization-brief.md) merges.

This guide is for a reader who is not a developer. Each item says what a setting does, where to find it and what to choose. GitHub renames menu items from time to time; if a name does not match, look for the closest match on the same page.

Agents may not change these settings. None of them changes the agents' Git and pull request rules in `AGENTS.md`.

## Before you start

- You need the **Admin** role on `Felsburg-Holt-Ullevig/flm_walkshed_index`. Some steps in §4 need an organization owner.
- Repository settings: open the repository on GitHub and click **Settings**, the gear tab at the right of the tab row. If there is no **Settings** tab, you are not an Admin.
- Personal settings (§1.4): your profile picture (top right) → **Settings**.

## 1. Recommended now

### 1.1 Block secrets from being pushed

**What it does.** GitHub scans each push for passwords, API keys and tokens. With *push protection* on, it refuses a push that contains one and tells the person why. The repository is public, so a leaked key is visible at once and stays in history after deletion. It is free for public repositories.

**Where.** Repository **Settings** → **Advanced Security** (on some accounts **Code security** or **Code security and analysis**).

**What to choose.**

1. Find **Secret Protection** (or **Secret scanning**) and click **Enable**.
2. Under it, find **Push protection** and click **Enable**.

**Check.** The page shows both enabled. Any alerts appear under the **Security** tab → **Secret scanning**.

### 1.2 Keep dependency alerts on

**What it does.** GitHub lists the outside packages the project uses (the *dependency graph*) and warns you when one has a known security problem. A planned CI check of new packages' licences also needs the dependency graph.

**Where.** Repository **Settings** → **Advanced Security**.

**What to choose.** Make sure **Dependency graph** and **Dependabot alerts** are both enabled. Dependabot version updates are already set up in the repository.

### 1.3 Limit what automated workflows can do

**What it does.** Each run of the automated checks (GitHub Actions) gets a temporary key. This setting makes that key read-only by default, so a faulty or tampered workflow cannot change code or approve its own pull request. The current workflow already asks for read-only access; this covers future workflows too.

**Where.** Repository **Settings** → **Actions** → **General** → **Workflow permissions** (near the bottom).

**What to choose.**

1. Select **Read repository contents and packages permissions**.
2. Leave **Allow GitHub Actions to create and approve pull requests** unticked.
3. Click **Save**.

**What it will not break.** The GitHub Pages deployment asks for its own permissions in the workflow file, so it keeps working.

### 1.4 Hide your email address on commits

**What it does.** Every commit records an email address, and anyone can read it in a public repository. GitHub can substitute a private address ending in `users.noreply.github.com` and refuse a push that would expose your real one. Project rules already require the noreply address; this makes GitHub enforce it for your pushes.

**Where.** Your profile picture → **Settings** → **Emails**.

**What to choose.**

1. Tick **Keep my email addresses private**.
2. Tick **Block command line pushes that expose my email**.

**Limit.** This covers only your own pushes, not other contributors'.

## 2. After the documentation-check work merges

**In GitHub settings:** nothing. The new step, **Check documentation conventions**, runs inside **Verify foundation**, which your ruleset already requires. A pull request that breaks the documentation conventions therefore cannot merge.

**In the pull request:** it changes the reading instructions in `AGENTS.md` ("Start here", step 2). Approve it only if you agree with the reading routes in `docs/README.md`.

**Check.** On the next pull request, open the **Checks** tab, click **Verify foundation**, and look for **Check documentation conventions** with a green tick.

## 3. Optional

### 3.1 Delete merged branches automatically

**What it does.** GitHub deletes a pull request's branch after you merge it. Agents may not delete branches, so without this, old branches pile up. Only merged branches are deleted, and you can restore one from its pull request page.

**Where.** Repository **Settings** → **General** → **Pull Requests**.

**What to choose.** Tick **Automatically delete head branches**.

### 3.2 Restrict file types and sizes at push time

**What it does.** A *push ruleset* refuses pushes that add certain files, such as raw GIS data, archives or large files. Project rules already keep these out; this makes GitHub enforce it.

**Where.** Repository **Settings** → **Rules** → **Rulesets** → **New ruleset** → **New push ruleset**. If **New push ruleset** is missing, the organization's plan does not include it. Skip this item; a CI check can do the same job later (agent brief, §10).

**What to choose if offered.**

1. Name: `Block raw data and large files`.
2. Enforcement status: **Active**.
3. Tick **Restrict file paths** and add `docs/planning/**`, `data/raw/**`, `data/staging/**`, `data/generated/**`.
4. Tick **Restrict file extensions** and add `.gdb`, `.zip`, `.7z`, `.gpkg`. Do not add `.pbf`: the map fonts in `public/fonts/` use it. Before saving, ask an agent to confirm that no tracked file uses the extensions you list.
5. Tick **Restrict file size** and set 10 MB.
6. Leave the bypass list empty.

### 3.3 Require noreply commit email addresses

**What it does.** Refuses commits from any contributor whose author email is not a GitHub noreply address.

**Where.** In the **main – safety and CI** ruleset (**Settings** → **Rules** → **Rulesets**), look for **Restrict commit metadata**. Only some GitHub plans have it. If it is missing, skip it; a CI check can do the same (agent brief, §10).

**What to choose if offered.** Commit author email, **Must match a given regex pattern**, pattern `@users\.noreply\.github\.com$`.

## 4. A decision for you: a separate account for agents

This is not a setting to change now. It is a decision that would let GitHub enforce several rules that today rely on instructions.

**The issue.** Agents open pull requests under your account, so GitHub cannot tell their actions from yours. As an admin you may merge without a second approval, so an agent acting as you could too. "Agents never merge" and "baseline changes need the lead's approval" hold because the instructions say so, not because GitHub prevents anything else.

**The option.** Create a separate GitHub account (a *machine account*) or GitHub App for agents, with the **Write** role, not Admin. Its pull requests would then need your approval, and it could not bypass the review ruleset.

**What it would involve.**

- Creating the account and adding it to the organization (an organization owner must do this).
- Connecting each agent tool to that account instead of yours.
- Choosing the noreply address its commits use, and updating "Commit identity" in `DEVELOPER.md` and decision 0008.

It would change which account agents act as, not the agent rules in `AGENTS.md`. If you go ahead, record it in a new decision record that supersedes the relevant part of decision 0008.

## 5. Settings already in place

The `main` rulesets, `CODEOWNERS` and the Pages source are described in "Roles and review" and "Automated checks and deployment" in [`DEVELOPER.md`](../../DEVELOPER.md). They need no change.
