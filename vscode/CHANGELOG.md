# Changelog

All notable changes to the **iDev** VS Code extension are documented in this file.

## [0.15.0] - 2027-01-01

### Added
- **Move a project to another host for good.** Right-click it and choose **Move to Another Host…**. Files, Git history, sessions, tasks and evidence go along, also files outside Git such as `.env`. Once everything is compared by checksum, the old folder goes to the Trash of the old host. iDev refuses while something still works in the folder, and names it. Also `idev move PROJECT HOST`. Hosts need `idev deploy` once.

## [0.14.1] - 2027-01-01

### Fixed
- **Open Project no longer insists on Microsoft's Remote - SSH extension.** Any extension that opens SSH hosts will do, such as the one Antigravity IDE brings along. Antigravity IDE 2.9.0 itself can only open folders on Linux hosts: Google offers no server for macOS.

## [0.14.0] - 2027-01-01

### Added
- **Work on another host for a while.** When a project's host is overloaded and another one is idle, right-click the project and choose **Work on Another Host for a While…**. It still belongs to its own host and stays there in the list, but agents, terminals and commands run on the other one, and open sessions continue there. **Bring Back** takes everything home, compares checksums and then deletes the copy on the other host. Also `idev lend PROJECT HOST` and `idev back PROJECT`. Hosts need `idev deploy` once.
- **The same numbers for every AI provider.** Cost, AI Quotas and Overview now show the 5-hour and weekly limits of Claude Code, Antigravity (Gemini, and Claude and GPT) and Codex in one way: how much is used, when it resets, where it ends at this pace, and the share of each project, model and session. Cost used to show them for Claude only. Each plan has its own week, and their percentages are never added up. `idev cost` prints the same. Codex sessions are counted too. Hosts need `idev deploy` once; until then the limits and shares of Antigravity and Codex on them may be missing.
- **The size of Claude Code sessions is now in Settings:** `idev.compactSize`, 200,000 tokens by default, from 100,000 to 1,000,000, for all your hosts at once. The description says which size suits which work. The context ring still changes one host or one session. Hosts need `idev deploy` once.
- **Sign in to Codex from iDev.** Codex is now listed under each host that has the `codex` command. Click it to sign in with ChatGPT or switch accounts, right-click to sign out. The page opens in your browser here, even when Codex is on another host. Hosts need `idev deploy` once.

### Fixed
- The reset time of Antigravity limits is shown again, and Codex chat is only offered on hosts that have `codex-acp`. The `codex` command alone cannot chat with iDev.
- **Packages missing on a host no longer look like broken code.** A check that stops because Maven, Gradle, Cargo, npm or Go cannot download what it needs now says “could not tell” and why. Until now the plan item was shown as broken. The agent is no longer asked to fix it either.
- `idev plan PROJECT loopholes`, `weigh` and `challenge` take the agent before or after the plan item. An agent named after the item used to be ignored without a word, and another one did the work. A word iDev does not know is now an error.
- With limits from every provider, the cards in iDev Overview fill two even rows, and the heading of Cost no longer parts a provider from its percentage.
- When an agent has no quota left, iDev shows the command that gives the same work to the other one. It does not do so where that one would review its own work.

## [0.13.0] - 2027-01-01

### Added
- **What sessions open with**, on the Cost page of a project: the skills, plugins and MCP servers Claude Code loads into every session there, how much each takes and when it was last used. Turn off what is not used, for that project only. Nothing is uninstalled, and a skill that is off still starts when you type its name. In projects with many plugins and skills this saves a few percent. Also `idev extras PROJECT`. Hosts need `idev deploy` once.

## [0.12.0] - 2027-01-01

### Added
- **Long Claude Code sessions are kept small.** Claude reads the whole session again at every step, so iDev now has it summed up shortly before 200k tokens, even in the middle of a turn. Until now Claude Code waited for about 400k with its 1M models. Click the context ring to choose another size, from 150k to 1M, for the host or for one session. The ring counts against that size. Hosts need `idev deploy` once.
- **Continue in New Session**, in the same place: a new session with the same agent and choices, and a short summary of the old one along with your first message. No AI is asked, and the old session stays.
- When you come back to a session of 100k tokens or more after over an hour, iDev says what it takes to go on, and offers a new session. Turn it off with `idev.suggestModel`.
- **Check the check.** When **Check Again** on one plan item passes, iDev plants small flaws in a scratch copy of the code its tasks wrote, one at a time, and shows which ones the check did not notice. Hand them to an agent with **Have an Agent Add Tests**, or mark one with **It Does No Harm**. No AI is used, it stops after about 5 minutes, and the state of the item does not change. Also `idev plan PROJECT prove REF`. Hosts need `idev deploy` once.
- **Weigh the Evidence**, for finished plan items: an AI reads the tests behind each passing check and says whether they try every case, many, or a few examples, with file and line. It can propose a test that goes through every case inside a small limit, for an agent to write. The Plan tab counts what all finished conditions rest on. It uses one turn of your AI plan, only when you ask, and changes no state. Also `idev plan PROJECT weigh`. Hosts need `idev deploy` once.

### Changed
- `idev drill` no longer plants its flaw inside a comment or a text, and can also leave out a step.

### Fixed
- **AutoCompact made Claude Code sessions more expensive.** Changing its percentage wrote a value into Claude Code's settings that made the 1M models wait until the session was almost 1M tokens long. iDev no longer writes it, and removes its own the next time you change AutoCompact on that host. You can also delete `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` under `env` in `~/.claude/settings.json`.
- Turning AutoCompact off for one Claude Code session now reaches Claude Code.
- The Plan page no longer offers Codex for a challenge, loopholes or a report summary. It could not do them.

## [0.11.0] - 2027-01-01

### Added
- **iDev picks the model for work it hands to Claude Code.** Reading and summing up starts with Sonnet, so does a task with a check. Tasks without a check, reviews and challenges start with Opus. When a check fails, the task goes on with more effort in the same session, then with Opus in a new one. `--model` or `--effort` on a command always wins, and `idev models PROJECT` shows and changes the choices, per project or with `--all` for a host. Until now these jobs used the default model of the account. Hosts need `idev deploy` once.
- **What each job cost** is on its page, and `idev models PROJECT` compares the choices: how many jobs finished, how many passed the check at the first try, and the price per finished job.
- **A model suggestion before the first message** of a Claude Code session, when a few words of it clearly point to small or to hard work. One click takes it, for that session only. iDev asks no AI for this. Turn it off with `idev.suggestModel`.
- **The message box suggests your next message.** When Claude Code finishes a turn or asks you something, its guess at your answer shows in the empty box. `Tab` or `→` takes it, you can edit it, and nothing is sent until you press Enter. It replaces the reminder about switching agents. To turn it off, set `"promptSuggestionEnabled": false` in Claude Code's `settings.json` on that host. Hosts need `idev deploy` once.
- **iDev in your language** (`idev.displayLanguage`): English, Tiếng Việt, 简体中文, 繁體中文, 日本語, 한국어, ไทย, Bahasa Indonesia, Español, Português (Brasil), Français and Deutsch. Auto follows VS Code. A change counts at once, open pages included. Command names in menus and the Settings page always follow the display language of VS Code, and messages of the `idev` command stay English.
- **Language of analyses** (`idev.language`) offers the same languages. Hosts need `idev deploy` once.
- **The Plan page shows where you are.** Every tab starts with the five steps from code to finished work (Describe, Decide, Plan, Agents work, Judge), which of them wait for you and which an AI is working on. Below it: what to do now, what is running, about how long it still takes, and what happens after it.
- **Find Loopholes**, before work starts: an AI names wrong results that a condition or a check would still pass, and proposes better words. You take them, change them or leave them, one by one. What is still open is passed on to the agent that gets the item. Also `idev plan PROJECT loopholes`. Hosts need `idev deploy` once.
- After specs are written from the code, the page says what comes next, and **Plan Tests** turns an area into a plan item for tests that protect it.

### Fixed
- A project without a plan hid the questions about its specs, and said "no plan yet" while an AI was reading the code. Both now show as they come in.
- **A reworded condition no longer keeps its old evidence.** An item said “Holds” after what must hold had been changed, because only the code was watched. It is now out of date and shows the words it was checked with. Checking everything again leaves such items out, so new words are not approved by a check written for the old ones. Evidence recorded before this version does not know its words and stays as it was until the next check.
- An item shows what the items it rests on take on trust, at any depth.
- You are told when an agent changed a condition, a check or a tick in the plan by itself. Hosts need `idev deploy` once.

### Changed
- **Security and Operations** shows your hosts, their projects and what will be checked as soon as it opens, instead of an empty page. Each host is checked on its own, with a running clock, and its results appear when it finishes.
- Its results are kept on this computer. Opening the page shows them and checks nothing. It offers a new check only when there is a reason, and says which: new commits, a new project, newer checks in iDev, or a week gone by. One click then checks just the projects that changed.
- Accepting or reopening a finding no longer starts a check.
- **Add to Plan** moves the finding to **In your plans**, with a button that opens the item. It leaves when the problem is gone, and comes back to the list if you remove the item, or tick it while the problem is still there. Hosts need `idev deploy` once.

## [0.10.8] - 2026-12-31

### Added
- **Language of analyses** (`idev.language`): Auto follows each project's documents as before; Tiếng Việt or English makes agents write challenges, sweeps, reviews, reports, answers and cost or security analyses in that language. Plans, specs and code keep their own. Hosts need `idev deploy` once.
- **iDev Settings** in the menu of Projects and Hosts.

## [0.10.7] - 2026-12-31

### Changed
- The README, the interface and the messages of `idev` no longer assume that every machine is a Mac.
- The README shows iDev running in VS Code, with sample projects.
- `idev deploy` writes a neutral guide for agents. Your own words go in `local/AGENTS.md` and `local/pointer.md`.
- The source code is on GitHub, and the website has a full user guide in English and Vietnamese.
- The notices of all bundled libraries are included.

### Fixed
- Overview: the "Healthy" label of a host was unreadable, meters had no visible track, and the sixth number wrapped to a second row.
- `idev` commands no longer need `zsh` and `caffeinate` on a Linux host.

## [0.10.6] - 2026-12-31

### Added
- **Windows (WSL2) & Linux Support:**
  - Auto-detection of `idev` across macOS, Linux (`~/.idev/bin/idev`), and Windows (automatically invoked through `wsl.exe` with new `idev.wslDistro` setting, or custom Windows executable via `idev.path`).
  - Cross-platform process management (`taskkill` on Windows, POSIX process groups on macOS/Linux), OpenSSH port forwarding (`ssh` in PATH on Windows), and PowerShell/WSL2/Bash terminal support.
  - Full Linux & WSL2 host support in `bin/idev`, `bin/idev-hub`, `bin/idev-agent` (`bubblewrap` sandbox, `/proc` host status, `ss` port discovery, non-launchd daemon), `bin/idev-usage` (`/proc/meminfo`, `/proc/vmstat`, `nvidia-smi`), and `bin/idev-audit` (`ufw`, Python socket SSH check).

## [0.10.5] - 2026-12-31

### Added
- **Claude-style Context Usage Popover & AutoCompact Config:** Clicking the context ring (`%`) in any chat bar opens a detailed breakdown with a 50-cell (25×2) visual token grid, category table (System & tools, Memory & rules with file list, Messages, Tool calls & outputs, Thinking, Autocompact buffer, Free space), optional focus input for `/compact`, and live **AutoCompact** controls (ON/OFF, 50–95% threshold slider & quick presets, Host default synced with `~/.claude/settings.json` or per-session override).
- **Overview Dashboard Visualizations:** Added **Needs Your Decision** action card and **AI Usage This Week** (interactive 7-day bar chart + top projects share bars).
- **Spec & Delivery Visual KPIs:** Added spec-to-plan coverage KPI cards + stacked bar, Built Specs progress bar, and Delivery health KPI strip in the Plan panel.
- **Visual Report Viewer Cards:** Added summary KPI strip (verdict, reading time, section count, code links, severity mentions) and collapsible H2 section cards with Collapse/Expand All.
- **Sweep View & Direct Challenge Actions:** Added dedicated visual cards for `sweep` tasks, worst-first sorting (`Refuted → Unproven → Holds`) and one-click **Untick in Plan** in Challenge view, Markdown rendering with clickable file links in Task/Review/Second Opinion answers, and prominent `VERDICT` pills.

### Fixed
- Opening a task or challenge from inside **Plan** (`Work` / `What It Was Given and Said`) now opens the structured `TaskView` instead of raw Markdown text.
- Fixed `Raw Markdown` button in `TaskView` to open true raw Markdown instead of reopening `ReportView`.
- Fixed `sweep` tasks previously rendering `"1. undefined"` under Acceptance criteria.

## [0.10.4] - 2026-12-31

### Changed
- Grouped **AI Quotas** hierarchically by provider (**Claude Code** and **Antigravity**) and then by model pool in both the **Hosts** tree and **iDev Overview** dashboard.

## [0.10.3] - 2026-12-31

### Fixed
- Prevented chat header overflow on narrow editor panes and unified Codex/quota labels and placeholders.

## [0.10.2] - 2026-12-31

### Fixed
- Updated the agent switcher dropdown label to display the currently active agent clearly.

## [0.10.1] - 2026-12-31

### Added
- Multi-agent switcher menu (**Claude Code / Antigravity / Codex**) usable even while a turn is running.

## [0.10.0] - 2026-12-31

### Added
- **Hybrid Mode:** Automatic failover between agents on quota/auth errors and per-turn `/claude`, `/agy`, `/codex` routing.
- **AI Quotas:** Live Claude Code and Antigravity quota meters in **Hosts** and **iDev Overview**.
- **iDev Overview Dashboard:** Unified command center view for hosts, quotas, plans, and tasks.
- **Visual Task & Report Views:** Structured webview panels for Challenge/Task results and AI reports.
- **Account Switching:** Switch Account and Sign Out actions for remote and local hosts with OAuth forwarding.
- **Built Specs:** Dual-AI code-to-spec generation and drift tracking in `docs/specs/built/`.
- **Color Labels & Tree Search:** 7 Finder-style color tags and accent-insensitive search (`Cmd+F` / `Ctrl+Option+F`) in the Projects tree.

## [0.8.0] - 2026-12-31

### Added
- **For You** tab in Plan (`idev plan sweep`): dual-AI plan cleanup with owner approval gates and automatic invalidation when evidence files change.

## [0.7.0] - 2026-12-30

### Added
- **Cost Analytics** (`idev cost`), **Security & Operations Audit** (`idev audit`), **Spec & Delivery** tabs in Plan, and compact single-row chat toolbar.
