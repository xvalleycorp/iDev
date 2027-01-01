<img src="vscode/design/logo.svg" width="96" alt="iDev">

# iDev: your AI agents work on every machine, you decide in one place

[Tiếng Việt](README.vi.md) · [Website](https://idev.dxa.io.vn) · [User guide](docs/guide.md) · [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=SteveVU.idev) · [MIT License](LICENSE)

Claude Code, Antigravity (Gemini) and Codex run on your laptop, a Linux server, a Mac or a Windows PC with WSL2. iDev keeps them working there and brings what needs you into VS Code: approvals, questions, merges, and finished work that may not be finished. You see the projects of every machine, plans with their evidence, quotas, costs and the health of each host.

![iDev in VS Code, with sample projects](docs/images/shot-overview.webp)

iDev is three parts:

| Part | What it does |
|---|---|
| `idev` ([bin/idev](bin/idev)) | The command: finds the host of a project, runs commands there, installs iDev on hosts |
| `idev-hub` ([bin/idev-hub](bin/idev-hub)) | Runs on each host and keeps the chat sessions, over the Agent Client Protocol. It listens on a Unix socket only, never on the network |
| VS Code extension ([vscode/](vscode/)) | The interface. It talks to the hubs over your own SSH connections |

There is no iDev server and no telemetry. Agents talk to their own providers, with your accounts.

## What you can do

- **Chat with agents on any host.** Sessions live on the host, so closing the tab, quitting VS Code or losing the network does not stop a turn that runs on another machine.
- **Hand over work.** `idev task` gives an agent its own Git worktree and branch. A check command decides whether it passed, the other agent reviews, and you merge.
- **See whether plans still hold.** iDev reads the Markdown plans in your repository and runs their checks against today's code. A tick without evidence is shown as such.
- **Use fewer tokens.** iDev picks the model for each job, keeps sessions small and turns off what sessions load for nothing. See [below](#token-optimisation).
- **Know what it costs.** Share of the plan, API dollars and tokens per project, and where to use less.
- **Look after hosts.** Memory, swap, CPU, GPU, disk, quotas, and a read-only audit of security and operations.

Everything step by step: [the user guide](docs/guide.md).

## Token optimisation

An agent reads its whole session again at every step, so most tokens go to what it carries along, not to your question. iDev cuts that down in three ways, and shows you the numbers:

| | |
|---|---|
| **The right model for each job** | Reading, summing up and tasks with a check start with Sonnet, reviews and harder work with Opus. Only a failed check moves a task up |
| **Small sessions** | Claude Code sessions are summed up before 200k tokens, at a size you can change. **Continue in New Session** takes a short summary along, without asking an AI |
| **A light start** | See which skills, plugins and MCP servers every session loads, and turn off the unused ones for that project. In a trial with the settings of one of our projects, sessions then opened with 24.9k tokens instead of 32.9k |
| **Numbers you can check** | `idev cost` shows where tokens went and where they brought nothing. `idev models` shows the price of each finished job |

Small sessions and a light start save a few percent each, not half. What the model choice saves depends on your work. [How it works and what to expect](docs/guide.md#token-optimisation).

![What sessions of a project open with, in iDev](docs/images/shot-tokens.webp)

The **Cost** page shows the 5-hour and weekly limits of Claude Code, Antigravity and Codex in the same way: how much is used, when it resets, and where it ends at this pace.

![Cost in iDev: the limits of every AI plan, and what each has used](docs/images/shot-cost.webp)

## Is the evidence any good?

A check that passes can still miss a mistake. iDev asks three more questions about the items in your plan:

| | |
|---|---|
| **Before work starts:** what wrong result would still pass? | **Find Loopholes** has an AI look for wrong results that your condition or check would let through, and propose better words. You take, change or leave each one |
| **After it passes:** would the check notice a mistake? | **Check Again** on one item plants up to 10 small flaws in a scratch copy of the code, one at a time, and lists those the check missed, with file and line. It uses no AI |
| **How much did it really try?** | **Weigh the Evidence** has an AI read the tests and tell every case from many, and many from a few examples. Where the evidence is thin, it can propose a test that goes through every case inside a small limit |

These are findings, not gates: they block nothing and change no item's state. The flaws are simple ones and the grades are one AI's reading, not a mathematical proof. Nothing extra to install. [How it works](docs/guide.md#check-the-check).

![A plan in iDev: where you are, what needs you, and how strong the evidence is](docs/images/shot-plan.webp)

## Platforms

| | Sit at it | Use it as a host |
|---|---|---|
| macOS | Yes | Yes. This is where iDev is used every day |
| Linux | Yes | New, tested little. Needs `python3`, `git`, `tmux`, `rsync`, Node.js, and `bubblewrap` for the sandbox |
| Windows | Through WSL2 | Through WSL2, same as Linux |

Reports from Linux and WSL2 are very welcome.

## Install

You need VS Code 1.100 or newer, `git`, `python3` (3.9 or newer), Node.js with `npm`, and at least one agent on each host: `claude`, `agy` or `codex`. On Windows, do all of this inside WSL2.

```sh
git clone https://github.com/xvalleycorp/idev.git ~/idev
cd ~/idev
cp hosts.conf.example hosts.conf      # then put your computers in it
bin/idev setup                        # writes ~/.ssh/idev.conf and includes it from ~/.ssh/config, with a backup
ssh-copy-id -i ~/.ssh/id_ed25519.pub HOST_NAME    # once for each remote host
bin/idev deploy
bin/idev doctor                       # says what is missing on each host
code --install-extension SteveVU.idev
```

**What `idev deploy` changes on each host:** it puts the scripts in `~/.idev`, links the command into your PATH, installs the Claude adapter with `npm ci --ignore-scripts`, and adds a short marked block to `~/.claude/CLAUDE.md` and `~/.gemini/GEMINI.md` that tells agents how to use `idev`. The rest of those two files is left alone. To use your own words instead, put them in `local/pointer.md` and `local/AGENTS.md`.

**To remove it:** delete the block between `idev:begin` and `idev:end` in those two files, stop the hub (macOS: `launchctl bootout gui/$(id -u)/vn.idev.hub`; elsewhere: end the `idev-hub serve` process), delete `~/.idev`, the `idev` link and `~/.ssh/idev.conf` with its `Include` line. `~/.idev/work` holds the worktrees of tasks: look there for unmerged work first.

## Everyday commands

```sh
idev ls                                   # projects by host
idev open my-app                          # VS Code here, code on its host
idev run my-app -- make test              # heavy work on the host
idev port my-app 3000                     # http://localhost:3000 here
idev sh my-app                            # terminal that survives a lost connection
idev move my-app m5                       # move it to another host for good, the old folder goes to the Trash
idev lend my-app m5                       # let it work on another host for a while; idev back my-app

idev ask my-app agy "Where is the port configured?"
id=$(idev task my-app claude --check "npm test" "Goal … Done when …")
idev show my-app $id
idev review my-app agy $id
idev merge my-app $id
```

`idev help` lists everything. [AGENTS.md](AGENTS.md) is the guide that agents get.

## Security: read this first

iDev starts coding agents that can edit files and run commands as your user, on machines you can reach over SSH.

- Each agent's own permission modes apply. **Bypass permissions** has to be picked and confirmed every time.
- Task checks run code an agent just wrote, so they run in a sandbox. **On macOS** (`sandbox-exec`) they cannot read your keys, `.env` files or the rest of your home folder, write outside the worktree, or use the network. **On Linux and WSL2 it is weaker**: `bubblewrap` stops writes outside the worktree and the network, but the check can still read your home folder, keys included. **Without `bubblewrap` there is no sandbox.** `idev doctor` tells you.
- iDev does not merge, push or send anything on its own.

Found a hole? See [SECURITY.md](SECURITY.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Issues in English or Vietnamese are both fine.

## Licence

[MIT](LICENSE), Copyright (c) 2026 Steve VU (DXA). Libraries inside the extension: [vscode/THIRD_PARTY_NOTICES.md](vscode/THIRD_PARTY_NOTICES.md).

`idev deploy` downloads the packages in [acp/package-lock.json](acp/package-lock.json) from npm. They are not part of this repository and keep their own licences; `@anthropic-ai/claude-agent-sdk` is under Anthropic's own terms, not an open-source licence.

iDev is an independent project, not affiliated with or endorsed by Anthropic, Google, OpenAI or Microsoft. Claude, Antigravity, Gemini, Codex and Visual Studio Code are trademarks of their owners. You need your own accounts, and their terms apply to you.
