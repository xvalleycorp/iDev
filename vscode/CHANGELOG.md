# Changelog

All notable changes to the **iDev** VS Code extension are documented in this file.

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
