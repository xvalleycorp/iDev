<p align="center">
  <img src="https://idev.dxa.io.vn/assets/icon.png" width="96" alt="iDev Logo" />
</p>

<h1 align="center">iDev: Your AI Agents, on Every Machine, in One Place</h1>

<p align="center">
  <strong>Run Claude Code, Antigravity (Gemini) and Codex on macOS, Linux and Windows (WSL2). Decide in VS Code.</strong>
</p>

---

![iDev in VS Code, with sample projects](https://idev.dxa.io.vn/assets/shot-overview.jpg)

Your agents work on a laptop, a Linux server, a Mac or a Windows PC with WSL2. **iDev** keeps them running there and brings you only what needs your decision: an approval, a question, a change to merge, a finished item that turned out not to be finished. The evidence is next to it, and so are your AI quotas, the state of each host and what each project costs.

> **Note:** This extension is the VS Code side of the `idev` command and its `idev-hub` service. Install `idev` on your computer (inside WSL2 on Windows) and send it to your other hosts with `idev deploy`.

---

## Highlights

### 1. Multi-Agent Chat with Hybrid Auto-Failover
- Run persistent sessions for **Claude Code**, **Antigravity (Gemini)**, and **Codex** directly inside VS Code tabs — backed by `idev-hub` over ACP (Agent Client Protocol).
- **Survives disconnects & reloads:** Sessions live on their host. Closing VS Code, switching networks, or sleeping your laptop does not interrupt a turn running on another host.
- **Switch Agent Mid-Session:** Switch between Claude Code, Antigravity, and Codex at any time (even mid-turn) while preserving conversation history and automatically handing off a structured context summary.
- **Per-Turn Routing:** Prefix any message with `/claude`, `/agy`, or `/codex` to route a single turn.
- **Hybrid Mode (`Hybrid: ON`):** Automatically fails over to another installed agent if the active agent hits a 5-hour/weekly quota limit or auth error.
- **Native Controls:** Permission mode selector (`Shift+Tab`), model & effort pickers, queued message editing (`↑` arrow to edit last queued item), `@file` mentions, `/` slash commands, and image paste.

### 2. Token Optimisation
An agent reads its whole session again at every step, so most tokens go to what it carries along. iDev cuts that down:
- **The right model for each job:** Reading, summing up and tasks with a check start with Sonnet, reviews and harder work with Opus. Only a failed check moves a task up.
- **Small sessions:** Claude Code sessions are summed up before 200k tokens, at a size you choose (150k to 1M). **Continue in New Session** takes a short summary along, and iDev suggests it when going on with an old session would cost more.
- **A light start:** See which skills, plugins and MCP servers every session loads and when each was last used. Turn off the unused ones for that project only; nothing is uninstalled.
- **Numbers you can check:** What each project, model and session used, **Where to use less**, and the price of each finished job.

Small sessions and a light start save a few percent each, not half. What the model choice saves depends on your work. [How it works and what to expect](https://idev.dxa.io.vn/guide#token-optimisation)

### 3. Visual Context Usage & AutoCompact
- Click the **context ring (`%`)** in any chat input bar to open a Claude-style **Context Usage** popover:
  - **50-cell visual grid (25×2)** showing exact proportions of **System & tools**, **Memory & rules** (`CLAUDE.md`, `AGENTS.md`, `.claude/rules/*.md`), **Messages**, **Tool calls & outputs**, **Thinking**, **Autocompact buffer**, and **Free space**.
  - Expandable list of loaded Memory/Rules files with per-file token estimates.
  - **AutoCompact** right inside the popover: on or off, a size in tokens for Claude Code or a percentage for Antigravity and Codex, for the host or for this session.
  - **Compact Now** button with an optional focus instruction (`/compact <focus>`).

### 4. iDev Overview Dashboard & AI Quotas
- **AI Quotas in Hosts & Overview:** Monitor **Claude Code** (5-hour, weekly, model-specific pools + pace) and **Antigravity** (Gemini / Claude / GPT model pools) directly in VS Code without switching to external web pages.
- **One-Click Account Switching:** Sign in, sign out, or switch Claude, Antigravity and Codex accounts on local and remote hosts with automatic OAuth localhost callback forwarding.
- **Command Center Dashboard (`iDev: Open Overview`):** Aggregates Host Health (Memory, Swap, CPU, GPU, Disk), AI Quotas, **Needs Your Decision** alerts, **AI Usage This Week** (7-day bar chart + top projects), Project Plan completion, and recent Tasks/Challenges.

### 5. Evidence-Based Plans, Specs & Built Specs
- Reads existing Markdown plans in your repos (`docs/ROADMAP.md`, `docs/plans/`, `backlogs/`) — no separate database.
- **4 dedicated views per project:**
  - **For You:** Only items requiring human judgment (AI-swept closures, open questions, behavior confirmations, finished work).
  - **All Items:** Full status breakdown (`Needs you`, `Working`, `Holds`, `Out of date`, `Open goals`, `No evidence`, `To do`) with 4-gate verification indicators (Check, Review, Challenge, Owner).
  - **Spec:** Tracks spec-to-plan coverage with visual KPIs & progress bars, proposes missing plan items with exact spec quotes, and generates **Built Specs** (`docs/specs/built/`) from code using dual-AI cross-verification (one AI writes, the other tries to refute).
  - **Delivery:** Delivery health KPIs, interactive step-line progress chart over time, waiting-on-you blockers, and customizable Today / Weekly / Client / Handover reports.
- **A strip on every tab** shows where you are in five steps (Describe, Decide, Plan, Agents work, Judge), what to do now and what is still running.
- **Is the evidence any good?** A check that passes can still miss a mistake, so iDev asks three more questions:
  - **Find Loopholes**, before work starts: an AI looks for wrong results that your condition or check would let through, and proposes better words.
  - **Check Again** on one item: plants up to 10 small flaws in a scratch copy of the code and lists those the check missed, with file and line. No AI is used.
  - **Weigh the Evidence**: an AI reads the tests and tells every case from many, and many from a few examples. Where the evidence is thin, it can propose a better test.
  - These are findings, not gates, and not a mathematical proof. [How it works](https://idev.dxa.io.vn/guide#check-the-check)

### 6. Visual Task, Challenge & Report Decision Views
- **Isolated Background Tasks:** Agents work in dedicated Git worktrees (`idev/<id>`) with sandboxed `--check` verification and cross-agent review.
- **Decision-First UI:** Challenge, Plan Sweep, Review, Second Opinion, and Ask results open in structured visual views with KPI cards, severity-sorted claim cards (`Refuted → Unproven → Holds`), clickable `file:line` links, and one-click actions (**Untick in Plan**, **Add to Plan**, **Open in Plan**, **View Diff**, **Review**, **Merge**).
- **Visual Report Viewer:** Long AI reports (Security/Ops reviews, Cost analyses, Dependency checks) render with a summary KPI bar, collapsible section cards, quick-jump TOC chips, and clickable code links.

### 7. Cost Analytics, Security/Ops Audit & Host Resource Control
- **Cost Report (`iDev: Cost`):** Measures real spend by billing unit (% of weekly plan, API USD, tokens) with daily charts, context-load vs cache-reread vs answer breakdown, and concrete waste-reduction findings.
- **Security & Operations Audit (`iDev: Security and Operations`):** Read-only scan across all hosts and projects for exposed secrets, git hygiene, firewall/FileVault/SSH posture, dependency vulnerabilities, and missing backups — with one-click **Add to Plan** or **Accept for 90 Days**.
- **Hosts Panel:** Real-time Memory, Swap (`moving` vs `not moving`), CPU, GPU, Disk, external volumes, **Free Up Memory** (safely stops idle agents/caches without touching system services), **Free Up Disk**, and automatic **Localhost Port Forwarding**.

---

## Requirements

- **VS Code** `1.100.0` or newer on **macOS**, **Windows (with WSL2)**, or **Linux**.
- **`idev` CLI & `idev-hub`** installed and deployed on your control machine (inside WSL2 on Windows) and any remote macOS/Linux hosts (`idev setup && idev deploy`).
- **Remote - SSH** (`ms-vscode-remote.remote-ssh`) recommended for editing files directly on remote hosts (and **WSL** extension on Windows for local WSL2 projects).
- At least one supported AI CLI agent installed on your host(s):
  - **Claude Code** (`claude`)
  - **Antigravity** (`agy`)
  - **Codex** (`codex` / `codex-acp`)

---

## Quick Start

1. **Install the `idev` CLI & deploy to hosts:**
   ```sh
   git clone https://github.com/xvalleycorp/idev.git ~/idev && cd ~/idev
   cp hosts.conf.example hosts.conf   # then put your computers in it
   bin/idev setup
   bin/idev deploy
   bin/idev doctor
   ```
   On Windows, do this inside WSL2. `idev deploy` also adds a short marked block to `~/.claude/CLAUDE.md` and `~/.gemini/GEMINI.md` on each host, so agents know how to use `idev`.
2. **Install the iDev extension** from the Marketplace (or via `code --install-extension idev.vsix`).
3. Click the **iDev** icon in the VS Code Activity Bar to open **Projects**, **Files**, and **Hosts**.
4. **Add a project:** Click the **Add Project (`+`)** button in the Projects header (create new, clone from Git, attach an existing folder on any host, or copy a folder to a remote host).
5. **Start working:**
   - Click **`+`** next to a project (or press `Ctrl+Option+N`) to start a chat session.
   - Click **Plan** under a project to inspect specs, delivery, and AI-swept tasks.
   - Click the **Overview** icon in the Projects/Hosts header to open the unified command center.

---

## Keyboard Shortcuts

| Action | macOS | Windows / Linux |
|---|---|---|
| New AI Session | `Ctrl+Option+N` | `Ctrl+Alt+N` |
| Go to Session | `Ctrl+Option+O` | `Ctrl+Alt+O` |
| Switch Project in Window | `Ctrl+Option+P` | `Ctrl+Alt+P` |
| Find Projects / Sessions / Tasks | `Cmd+F` (in tree) or `Ctrl+Option+F` | `Ctrl+F` (in tree) or `Ctrl+Alt+F` |
| Clear Tree Filter | `Escape` (in tree) | `Escape` (in tree) |
| Rename Project / Group / Session | `F2` (in tree) | `F2` (in tree) |
| Switch Agent Permission Mode | `Shift+Tab` (in chat input) | `Shift+Tab` (in chat input) |
| Edit Last Queued Message | `↑` (when chat input is empty) | `↑` (when chat input is empty) |
| Stop Running Turn / Close Popover | `Escape` (in chat) | `Escape` (in chat) |

---

## Extension Settings

| Setting | Default | Description |
|---|---|---|
| `idev.path` | *(auto-detect)* | Path to `idev`. Leave empty to auto-detect on macOS, Linux, or Windows (via `wsl.exe`). |
| `idev.wslDistro` | `""` | Windows only: WSL2 distribution name where `idev` is installed (e.g. `Ubuntu`). Leave empty for the default distro. |
| `idev.displayLanguage` | `auto` | Language of iDev itself: panels, pages and messages. `auto` follows VS Code; or choose `en`, `vi`, `zh-cn`, `zh-tw`, `ja`, `ko`, `th`, `id`, `es`, `pt-br`, `fr`, `de`. Changes at once. Command names in menus and the Settings page follow the display language of VS Code |
| `idev.language` | `auto` | Language of what agents write for you (challenges, sweeps, reviews, reports, answers, cost and security analyses): `auto` follows each project's documents; or choose one of the languages above. Applies to new runs. Plans, specs, code and chats keep their own language. |
| `idev.suggestModel` | `true` | Suggest a model before the first message of a Claude Code session, and a new session when you come back to a long one after more than an hour |
| `idev.compactSize` | `200000` | Size in tokens at which Claude Code sums a session up, 100000 to 1000000, for all your hosts. See [Keep sessions small](https://idev.dxa.io.vn/guide#keep-sessions-small) |
| `idev.refreshSeconds` | `30` | Polling interval in seconds while the iDev sidebar is visible or a task is running (minimum `10`). |
| `idev.forwardPorts` | `true` | Automatically forward web servers started on remote hosts to the same `localhost` port on your machine. |

---

## Privacy & Security

- **Local-first:** All session histories, cost calculations, security audits, and host metrics stay on your own machines. Nothing is uploaded to any third-party iDev server.
- **Read-only Audits:** Secret scans report only file paths and secret types — secret values are never printed or transmitted.
- **Safe Webviews:** All agent output and remote data are rendered with strict Content Security Policy (`default-src 'none'`), `markdown-it` with `html: false`, and DOM `textContent`.
- **Sandboxed Checks:** On macOS a check cannot read your keys, `.env` files or home folder, write outside its worktree, or use the network. On Linux and WSL2, `bubblewrap` blocks outside writes and the network but not reading; without `bubblewrap` there is no sandbox.
- **Your Accounts:** Sign-in runs in each agent's own CLI. iDev never reads or stores the tokens. The terms of each provider apply to you.
- **Owner-in-the-loop:** iDev never merges branches, pushes to Git, deletes uncommitted work, or sends reports externally without explicit user action.

---

## Troubleshooting

- **Host shows `unreachable`:** Check SSH/Tailscale connectivity and run **iDev: Check Hosts (`idev doctor`)** from the Command Palette.
- **Extension updated but old UI still appears:** Click **`Reload for iDev x.y.z`** in the status bar (or run `Developer: Reload Window`). Running sessions on hosts stay alive during reload.
- **AI Quotas empty or stale:** Click the **Refresh** button on the **AI Quotas** node in the **Hosts** view, or verify you are signed in to Claude Code / Antigravity on at least one online host.
- **Localhost port shows `not forwarded`:** Another process on your computer is already using that port. Stop the local process or disable auto-forwarding via `idev.forwardPorts`.

---

## Links & Documentation

- Website & Interactive Preview: [https://idev.dxa.io.vn](https://idev.dxa.io.vn)
- User guide: [English](https://idev.dxa.io.vn/guide), [Tiếng Việt](https://idev.dxa.io.vn/vi/guide)
- Source code and issues: [github.com/xvalleycorp/idev](https://github.com/xvalleycorp/idev)
- Publisher: [DXA (https://dxa.io.vn)](https://dxa.io.vn)
- License: MIT
- License: MIT. Bundled libraries: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

iDev is an independent project, not affiliated with or endorsed by Anthropic, Google, OpenAI or Microsoft.
