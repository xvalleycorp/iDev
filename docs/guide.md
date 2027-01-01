# iDev user guide

Everything you need to install iDev, run AI agents on your machines, and decide what goes into your code. Buttons and menus are written **like this**, exactly as they appear in VS Code when iDev is in English. To change the language of iDev, open **iDev Settings** and choose a **Display Language**.

## How iDev works

iDev has three parts:

| Part | Where it runs | What it does |
|---|---|---|
| VS Code extension | The computer you sit at | Shows projects, chats, plans, costs and hosts, and asks you for decisions |
| `idev-hub` | Every host | Keeps chat sessions alive and starts the agents. It listens on a private socket, never on the network |
| `idev` | Every computer | The command line: finds a project's host, runs commands and tasks there |

Four words come up everywhere:

- **Host**: a computer that holds projects. It can be the laptop in front of you, a Linux server, a Mac, or WSL2 on Windows.
- **Project**: one Git repository. It lives on exactly one host.
- **Session**: a chat with an agent. It works directly in the project folder.
- **Task**: work an agent does in the background, on its own Git branch, until you merge it.

The extension reaches other hosts over your own SSH connections. There is no iDev server in between and no iDev account.

Worried about what agents cost? Go straight to [Token optimisation](#token-optimisation).

## Before you start

On the computer you sit at:

- VS Code 1.100 or newer, on macOS, Linux, or Windows with WSL2.
- `git`, `python3` 3.9 or newer, `rsync` and an SSH client.

On every host:

- `git`, `python3` 3.9 or newer, and Node.js with `npm`.
- `tmux`, for terminals that survive a lost connection.
- At least one agent: Claude Code (`claude`), Antigravity (`agy`) or Codex (`codex`).
- On Linux and WSL2: `bubblewrap`, or checks run without a sandbox.

What each agent can do in iDev today:

| | Chat | Background tasks, reviews, plans | Quota shown |
|---|---|---|---|
| Claude Code | Yes | Yes | Yes |
| Antigravity | Yes | Yes | Yes |
| Codex | Yes, with `codex-acp` | Not yet | Yes |

macOS is where iDev is used every day. Linux and WSL2 support is new and has been tested little. Please [report what does not work](https://github.com/xvalleycorp/idev/issues).

## Install

On Windows, do steps 1 to 4 inside WSL2 and step 5 in Windows.

### 1. Get iDev

```sh
git clone https://github.com/xvalleycorp/idev.git ~/idev
cd ~/idev
```

### 2. List your computers

```sh
cp hosts.conf.example hosts.conf
```

Open `hosts.conf` and write one line for each computer. The first line is the default host for new projects.

```text
# name          address          user    projects-folder       host-key-alias
build-server    192.0.2.10       dev     /home/dev/projects    192.0.2.10
laptop          local            me      /Users/me/projects    My-Laptop
```

- Only one computer? Then one line is enough: the one with `local`.
- List the computer you sit at, too. Its address is the word `local`, and the last column is its own name: `scutil --get LocalHostName` on macOS, `hostname -s` on Linux and WSL2.
- The address of a remote host can be an IP address or a name. With [Tailscale](https://tailscale.com) it works from anywhere.

### 3. Connect the hosts

```sh
bin/idev setup
ssh-copy-id -i ~/.ssh/id_ed25519.pub build-server
```

`setup` writes `~/.ssh/idev.conf` and includes it from `~/.ssh/config`, after a backup. Run `ssh-copy-id` once for each remote host. No key yet? Make one with `ssh-keygen -t ed25519`. With only the `local` line you can skip this step.

### 4. Install on every host

```sh
bin/idev deploy
bin/idev doctor
```

`deploy` puts iDev into `~/.idev` on each host, adds the `idev` command and installs the Claude adapter. It also adds a short marked block to `~/.claude/CLAUDE.md` and `~/.gemini/GEMINI.md`, so agents know how to use `idev`. The rest of those files is left alone.

`doctor` lists what is missing on each host. Fix that and run it again.

### 5. Install the extension

```sh
code --install-extension SteveVU.idev
```

Or search for **iDev** in the Extensions view. On Windows the extension finds `idev` in your default WSL2 distribution; for another one, set `idev.wslDistro`. To edit remote files as if they were local, also install Microsoft's **Remote - SSH**.

## Your first ten minutes

1. Click the **iDev** icon in the Activity Bar. **Hosts** should show every computer with a green mark.
2. Under a host in **Hosts**, click the name of an agent (Claude Code, Antigravity or Codex) to sign in. The provider's page opens in your browser, even when the agent is on another machine.
3. In **Projects**, press **+** in the header to add a project: create one, clone from Git, attach a folder that is already on a host, or copy a folder from this computer.
4. Press **+** next to the project (or `Ctrl+Alt+N`) and ask the agent something.
5. Close the tab. Open the session again from the tree: the conversation is still there, and on another host the agent kept working.
6. Click the dashboard icon to open **iDev Overview**, where everything that waits for you is in one list.

![iDev Overview: decisions, quotas and hosts](images/shot-overview.webp)

## The sidebar

### Projects

From top to bottom, what needs you most comes first:

- **Needs You**: permission requests, questions from agents, and finished work to judge.
- **Favorites**: sessions you marked with the star.
- **Each host**, with your groups and projects. Under a project you find **Plan**, **Sessions**, **Tasks** and **Localhost** (web servers running there). Empty rows are hidden.
- **Others**: Git repositories on that host which are not in iDev yet. Right-click and choose **Add to iDev**.

Useful to know:

- **Search** with `Ctrl+Alt+F`. Accents do not matter, and several words narrow the result: `shop claude` finds Claude sessions in the project `shop`. **Show These … in the Tree** filters the tree, `Esc` brings everything back.
- **Color**: right-click a project, group, session or task. Search finds colors too.
- **Groups**: right-click a host and choose **New Group**, then drag projects into it.
- **Take Out of iDev** keeps the files. **Remove Project** moves the folder to that host's Trash after you confirm.

### Files

The files of the project you clicked last, on whichever host it is, with Git marks. Click the compare icon next to a file to see what changed since the last commit. Files update while an agent edits.

In an ordinary window, files of another host open read-only. To edit, debug and use the terminal there, open a window on that host: **Open All Projects in One Window**, or `Ctrl+Alt+P` to switch this window to another project.

### Hosts

Quotas of your AI plans, then memory, swap, CPU, GPU, disk and accounts of each host. See [Look after your hosts](#look-after-your-hosts).

## Chat with agents

Every session is a tab. Open as many as you like; they run side by side. A session lives on the project's host: closing the tab, quitting VS Code or losing the network does not stop work on another machine.

![A session with Claude Code and the context panel](images/shot-chat.webp)

### Write and send

| To do this | Do that |
|---|---|
| Mention a file | Type `@` |
| Use a command of the agent | Type `/` |
| Add a picture | Paste it |
| Start a new line | `Shift+Enter` |
| Stop the agent | `Esc` or **Stop** |
| Take the suggested next message | `Tab` or `→` in an empty box. You can edit it before you send |
| Change model or effort | The pickers below the message box |

**While the agent works**, new messages wait in a queue. Edit, delete or send one right away with the buttons on its row; `↑` in an empty box edits the last one. **Send Now** differs by agent: Claude Code reads the message at its next step, Antigravity stops the current step first.

### Decide how much it may do

The shield button, or `Shift+Tab`, sets the permission mode. The names come from the agent itself: Claude Code has Manual, Accept edits, Plan, Auto and Bypass permissions. Bypass has to be chosen from the list and confirmed, and is never carried over to a new session.

Two sessions in one project change the same files. For work that should stay apart, use a task.

### Switch agents

- Pick another agent at the top of the session, even in the middle of a turn. The conversation stays, and the new agent gets a summary: recent messages, files touched and your current request. It is a summary, not a perfect copy, so repeat anything that must not be missed.
- Start a message with `/claude`, `/agy` or `/codex` to send just that one to another agent.
- With **Hybrid: ON**, iDev moves to another installed agent when the current one reaches its limit or is signed out.

### Watch the context

The ring shows how full the context is. Click it to see what takes the space: system, memory files, messages, tools. There you can compact now, with a note on what to keep, choose when AutoCompact starts, for the host or for this session only, or go on with **Continue in New Session**. Smaller sessions cost less: see [Keep sessions small](#keep-sessions-small).

### After a restart or a lost connection

Tabs reconnect by themselves, or press **Reconnect**. A message you wrote while offline is sent once the connection is back, and only once. If a turn was cut off, press **Resume** to let the agent carry on.

A session you do not use closes after 30 minutes to free memory, sooner when memory is short. Your next message opens it again with its history. Sessions started outside iDev are under **Earlier Sessions**.

## Background tasks

A task gives an agent its own copy of the code on the branch `idev/<id>`. Your working copy is not touched until you merge.

1. Right-click a project and choose **New Task**. Say what you want and when it is done. The agent sees only this text, not your chats.
2. Add a **check command**, such as `npm test`. It runs when the agent is finished. If it fails, the agent gets the error and tries again, at most twice.
3. Look at **Show Diff**, and choose **Review with Other Agent** for a second opinion.
4. **Reply** to ask for changes, or **Merge Branch**. **Clean Up Task** removes what is left.

iDev starts a task with a check on a cheaper model and moves up only when the check fails: see [Which model does the work](#which-model-does-the-work).

The same on the command line:

```sh
id=$(idev task my-app claude --check "npm test" \
     --must "a refund never exceeds what was paid" \
     "Add partial refunds. Done when split orders can be refunded per item.")
idev show my-app $id
idev review my-app agy $id
idev merge my-app $id && idev drop my-app $id
```

### What stops a merge

- The check failed, never ran, or ran on older code. **Check Again on Newest Code** brings in the project's newest commits first.
- The agent changed or deleted an existing test or build file. You see which one and decide.
- The task touches a path you marked as high risk, and the other agent has not passed exactly this version.

**Merge Anyway** is possible; the reason stays on record.

### Checks that prove nothing

After a check passes, iDev removes the change and runs the check again. If it still passes, it says nothing about the change, and iDev tells you so. To test your whole safety net, `idev drill` plants a small flaw in a scratch copy and shows whether the check or the review notices.

Tasks start from the last commit. Commit first if the task needs your latest changes.

## Token optimisation

An agent reads its whole session again at every step. What a piece of work costs therefore depends less on your question than on three things: which model does it, how long the session has grown, and what every session loads before you type a word. iDev works on all three, and shows you the result in the unit you pay in.

| Where tokens go | What iDev does | What you can do |
|---|---|---|
| A large model does simple work | Starts each job on a model that suits it, and moves up only when a check fails | Give tasks a [check](#background-tasks) that means something |
| Long sessions, read again at every step | Has Claude Code sum a session up before 200k tokens, and offers a new session when that is cheaper | Start a new session for the next piece of work |
| Skills, plugins and MCP servers nobody uses | Lists them for each project, with their size and last use | Turn them off for that project with one click |
| You cannot see where it goes | Shows use for each project, model and session, and where it brought nothing | Look at **Where to use less** in [Cost](#costs-and-quotas) once a week |

The model choice, the session size in tokens and the list of skills and plugins are for Claude Code. Antigravity and Codex have AutoCompact and Continue in New Session.

### Which model does the work

iDev picks the model and effort when it hands work to Claude Code:

| Work | Starts with |
|---|---|
| Questions, specs from code, drafts, sweeps, reports | Sonnet, medium |
| A task with a check | Sonnet, medium |
| A task without a check | Opus, medium |
| Reviews and challenges | Opus, high |
| Second opinions on a sweep or a spec, loopholes in conditions, how much the tests try | Opus, medium |

When a check fails, the task goes on with more effort in the same session. If it fails again, Opus takes over in a new session and gets the job, the change so far and the error. A check that means something is what makes the cheaper start safe.

`idev models my-app` shows these choices and what jobs have cost in that project. To change one: `idev models my-app use review opus medium`. `auto` goes back, `off` leaves the default model of your account, and `--all` applies to every project on that host. `--model` or `--effort` on a single command always wins. Antigravity keeps the model set in `agy`.

In a chat, iDev may suggest a model before your first message. It does not suggest one later, because another model has to read the whole conversation again.

### Keep sessions small

- **Claude Code** reads the whole session again at every step, so a long session makes each step cost more. iDev sets a size, 200k tokens at first, and Claude Code sums the session up shortly before it, even in the middle of a turn. Smaller costs less, larger keeps more detail. The ring counts against this size. A size you choose for the host also goes into Claude Code's own settings there, so sessions in a terminal follow it. Until you choose one, iDev uses its size in its own sessions only.
- **Antigravity and Codex** start at a percentage of the model's context. Click the ring to change it.
- **Continue in New Session** opens a session with the same agent, model and mode. A short summary goes along with your first message: how the old session began, its last exchanges and the files it changed. iDev takes it from the history and asks no AI. The old session stays as it is.
- When you come back to a Claude Code session of 100k tokens or more after over an hour, iDev suggests a new one, because Claude has to load everything again. Turn it off with `idev.suggestModel`.

To change it on all your hosts, set `idev.compactSize` in Settings; for one host or one session, click the ring. On a host the last choice counts, and a session with a size of its own keeps it. A host that is off gets the new size when it is back.

| Size | Suits |
|---|---|
| 100k to 150k | Short, separate jobs. Too small costs more again, because summing up costs too |
| 200k | Most work. In a simulation on 485 of our sessions the cheapest, or close to it |
| 300k to 400k | Long work where details must not get lost |
| up to 1M | One job that needs very many files at once. Each step costs more |

### What sessions open with

Claude Code loads the names and descriptions of every skill, plugin and MCP server into each session, and reads them again at every step. Open **Cost** and pick a project: **What sessions open with** lists how much each one takes and when it was last used here.

![What sessions open with: skills, plugins and MCP servers, their size and last use](images/shot-tokens.webp)

**Turn Off What Is Not Used** switches off what nobody used in this project for 30 days, or untick single ones. It is written to `.claude/settings.local.json` in the project, which stays out of Git: other projects keep everything, and nothing is uninstalled. A skill that is off still starts when you type `/` and its name; a plugin or MCP server that is off is gone here until you tick it again. Claude Code calls a connector that is off this way "blocked by enterprise policy"; that is only this setting. What comes with Claude Code or belongs to the project is listed but never proposed. On the command line: `idev extras my-app`.

### What to expect

Small sessions and a light start save a few percent each, not half. These are figures from our own projects, yours will differ:

- **Skills and plugins:** in a trial with the settings of one project, a new session opened with 24.9k tokens instead of 32.9k, 24% less. Over everything a project uses, we estimate 2 to 4%.
- **Session size:** summing up before 200k tokens saves an estimated 1 to 5% of what a project uses.
- **Model:** we have no figure yet. A token costs half as much with Sonnet as with Opus, at the list prices of December 2026. Whether a job ends up cheaper depends on how often the first try passes. `idev models my-app` shows the price of each finished job, so you can see it for your own work.

The rest is in your hands: with a clear brief and a good check, more work is right the first time and not paid for twice.

## Plans with evidence

iDev reads the plans already in your repository: `docs/ROADMAP.md`, `docs/plans/`, `backlogs/` and similar Markdown files with `- [ ]` items or status tables. There is no separate database. Open **Plan** under a project.

![A plan where four items are ticked and one holds on today's code](images/shot-plan.webp)

### Write an item iDev can check

```md
- [ ] P8 Partial refunds for split orders
  - from: docs/specs/payments.md#3-1-refunds
  - needs: P4
  - trust: the provider reports the right amount
  - must: a refund never exceeds what was paid
    - check: `npm test -- refund-limit`
  - must: the customer gets one mail for each refund
    - check: `npm test -- refund-mail`
```

| Line | Meaning |
|---|---|
| `from:` | The part of the spec it comes from |
| `needs:` | Another item that has to hold first |
| `trust:` | Something you believe but do not check |
| `must:` | One thing that has to be true. Give each its own `check:`, indented below it |

### What the states mean

| State | Meaning |
|---|---|
| **Holds** | Everything that must be true has evidence on today's code |
| **Open goals** | The check passes, but something that must be true has no evidence |
| **Out of date** | It held once, and the code has changed since |
| **No evidence** | There is only a tick |

**Check Again** runs the checks again. **Taken on trust** lists what your results lean on without any check.

Evidence belongs to the words it was given for. If you reword a condition, its evidence is out of date even though the code is the same, and iDev shows what it was checked as. An item also lists what the items below it take on trust, and you are told when an agent changed a condition, a check or a tick in the plan by itself.

### Where you are

Every tab of the Plan page starts with the same strip. It shows five steps, and marks the ones that wait for you and the ones an AI is working on. Click a step to go there.

| Step | Who | What happens |
|---|---|---|
| 1. Describe | AI | Writes down what the app does today. Optional, for projects that have code but no documents |
| 2. Decide | You | Say whether what looked odd is intended or a mistake, and answer questions |
| 3. Plan | You | Items that say what should be true. Mistakes from step 2 are added here |
| 4. Agents work | AI | Each item you give away is done on its own branch and checked |
| 5. Judge | You | Accept the result or send it back |

**You** says what to do now. **Waiting for** says what is running, about how long it still takes and what comes after. You do not have to wait for a long run: each finished area brings its questions at once.

### For You

The first tab shows only what needs you: finished work to judge, questions to answer, and items two AIs think are over. **Read the Next 5 Plans** has one AI compare open items with today's code while the other tries to refute it. Items both agree on can be closed together; the rest is yours to decide. iDev edits the plan file and never commits it. Each round uses your AI plan, and iDev tells you how many rounds before it starts.

### Find loopholes before work starts

An agent is judged by the conditions of its item and nothing else, and an empty function already meets “the total of all balances stays the same”. **Find Loopholes** asks an AI for wrong results that your words or your check would still pass. Each one names what would be built and what someone would see.

- **Use These Words** rewrites the condition in the plan file. The box holds a proposal; change it first if you like.
- **Add Condition** adds one that was missing. **Leave As It Is** keeps yours, and that loophole is not reported again.
- What you have not decided yet is passed on to the agent that gets the item, so it can avoid it and add a test.

It uses one turn of your AI plan, blocks nothing, and never changes the plan by itself. Finding none does not mean there is none.

### Check the check

A check that passes may still miss a mistake. When you press **Check Again** on one item and it passes, iDev plants up to 10 small flaws in a scratch copy of the code, one at a time, and runs the check on each: a limit moved by one, `and` turned into `or`, a step left out. **Planted flaws** in the item shows how many the check noticed, and each one it missed with file and line.

- **Have an Agent Add Tests** hands the missed ones to an agent.
- **It Does No Harm** takes one out of the count, and iDev does not plant it again. Some flaws change nothing anyone would see.

It uses no AI and stops after about 5 minutes. The item keeps its state: this is a finding, not a gate. Flaws only go into lines that the item's merged tasks wrote, so an item without such a task gets none. **Check Again** for all items at once does not plant flaws. The flaws are simple ones: a check that notices them all can still miss a wrong idea.

### See how strong the evidence is

Two checks can both pass while one tried three examples and the other tried every case. **Weigh the Evidence** has an AI that did not write the work read the tests behind each passing check, and say how far they reach:

| Level | What it means |
|---|---|
| The code leaves no room for a wrong result | It would not build, or the data has no way to hold it |
| Every case tried, inside a stated limit | For example every cart of 0 to 3 items. Beyond the limit nothing is promised |
| Many cases tried, not all | Generated at random or from a large table |
| A few examples tried | Picked by hand. This is what most tests are |
| The check passes without trying this | It only builds, or looks at something else |

A level counts only when the AI names a file and line that exist. It may also name a case that nothing tries, and propose a test that goes through every case inside a small limit, with the test tools your project already has.

- **Have an Agent Add Tests** hands the proposal to an agent. **Not Worth It** drops it, and it is not proposed again.
- **How strong is the evidence** on the Plan tab counts all conditions of finished work, including those with no check. Click a line to see the items.

It uses one turn of your AI plan for up to about 20 conditions, and only when you ask. No state changes. A level ends when the words, the check or the code behind it change. It is one AI's reading, not a proof: where planted flaws got past a check that is said to try every case, **Worth a look** says so.

### Challenge finished work

**Challenge Now** asks an AI that did not write the code to refute what is ticked. Refuted items come first, each with file and line, and with **Untick in Plan** or **Add to Plan**.

![A challenge: two items refuted, one unproven, four hold](images/shot-challenge.webp)

## Specs, delivery and reports

**Spec** answers two questions:

- *What does the app do today?* **Write Specs from Code…** has one AI describe the app area by area in `docs/specs/built/`, while another tries to refute it. Where the behavior looks like a mistake, you say **Intended** or **It Is a Mistake**. With **Keep up with the code by itself**, changed areas are read again after new commits.
- *Is everything in the spec planned?* See which parts of `docs/specs/` have no plan item. Let an AI propose the missing ones, or mark a part with **Leave Out**.

**Delivery** shows progress over time and what is waiting for you. Reports for today, this week, a client or a handover open as an unsaved document that you can edit. iDev never sends them anywhere.

## Costs and quotas

Open **Cost** with the chart icon, or run `idev cost`. iDev counts in the unit you pay in:

| You pay with | You see |
|---|---|
| A Claude, Antigravity or Codex plan | The 5-hour and weekly limits, how much is used and when each resets, and the share of each project. The totals are measured by the provider; the share of each project is an estimate |
| An API key | US dollars at list prices |
| Your own models | Tokens |

Every provider is shown the same way, also under **AI Quotas** in Hosts and in iDev Overview. Antigravity has one limit for Gemini and one for Claude and GPT. Each plan has its own week, so iDev never adds their percentages up.

![Cost: the 5-hour and weekly limits of Claude Code, Antigravity and Codex, and what each has used](images/shot-cost.webp)

**Where to use less** points at use that brought nothing: sessions that grew too long, sessions picked up after the cache expired, heavy rule files. The amounts are upper estimates and overlap, so do not add them up.

To bring these numbers down, see [Token optimisation](#token-optimisation).

Every host reads its own history. Only numbers and session titles are used, and nothing leaves your machines.

## Security and operations check

Open it with the shield icon, or run `idev audit`. It reads all projects and hosts and changes nothing. Each host appears when it finishes; one with many projects can take a minute. The results are kept: opening the page again checks nothing, and iDev offers a new check when there are new commits, new projects, newer checks or a week has gone by.

- **Security**: secrets in code or history, permissions given to agents, packages without a fixed version, programs open to the network, firewall, disk encryption, SSH.
- **Operations**: repositories without a remote, unpushed or long uncommitted work, missing tests, backups, disk space, crashes.

A secret is reported by type and place; its value is never shown. Put a finding into the project's plan, or **Accept** it for 90 days with a reason. What is in a plan waits under **In your plans** until the problem is gone. **Check Dependencies** sends package names and versions to npm or PyPI to look for known holes; nothing else in this check goes online.

Finding nothing does not mean a project is safe. The page lists what it did not look at.

## Look after your hosts

- **Swap** that is full is not a problem by itself. Only `moving … MB/s` slows a computer down.
- **Free Up Memory** (rocket icon) lists what can be stopped safely, with idle sessions already ticked. System services and other apps are never on the list.
- **Free Up Disk** deletes only caches that tools download again. It does not use the Trash.
- **Accounts**: click an agent under a host to sign in or switch accounts, right-click to sign out.
- **Web servers** started by an agent or in an iDev terminal on another host appear at `http://localhost:PORT` on this computer. If the port is taken here, the tree says "not forwarded". Turn this off with `idev.forwardPorts`.

A Mac used as a host must have someone signed in; a locked screen is fine. It should not go to sleep.

### Work on another host for a while

Is a project's host overloaded, and another one idle? Right-click the project, choose **Work on Another Host for a While…** and pick one. The project still belongs to its own host and stays there in the list, marked **on m5 for now**. Agents, terminals, commands and ports run on the other host, and open sessions continue there.

**Bring Back** takes home the files, Git history, sessions, tasks and evidence, compares them by checksum, and only then deletes the copy on the other host.

- **What goes along**: everything in the folder, also files outside Git such as `.env`, except what can be installed or built again (`node_modules`, `.venv`, `.build` and the like). Install those again there. Claude Code sessions continue as they are; the other agents start with a summary.
- **While it is away**, the copy at home is locked for agents, and new work is only on the other host. **Only Save Files** brings files and Git history home in between.
- **Close editor windows on the project first.** iDev cannot stop an editor from saving into the copy that stays behind.
- **Changed in both places?** iDev names the files and moves nothing. If you choose the ones from the other host, those at home are set aside in `~/.idev/lent`.
- **The other host is gone?** Go on with the version at home, from when it was lent or last saved. iDev does not touch what is on the other host, and tells you where it is.
- **Not removed there**: caches of package managers, and programs you or an agent installed outside the project folder.

A running task or session has to finish or be stopped first. On the command line: `idev lend my-app m5` and `idev back my-app`.

### Move a project to another host for good

Right-click the project, choose **Move to Another Host…** and pick one. It then lives in that host's projects folder, with its files, Git history, sessions, tasks and evidence, also files outside Git such as `.env`. iDev compares everything by checksum before the project changes hosts, and only then puts the old folder and its sessions in the Trash of the old host. If something fails before that, everything stays where it was.

- **Close editor windows on the project first**, and let running tasks and sessions finish.
- **Still in use?** iDev names the programs that work in the folder, and the services that computer starts from it. Stop them first. **Move Anyway** (`--force`) does not stop them, but the folder they work in is gone.
- **Other Git worktrees** of the project have to go first: commit what is in them, then `git worktree remove`. Their branches go along. Worktrees of iDev tasks move by themselves.
- **Install packages again** on the new host (`node_modules`, `.venv`, `.build` and the like). Its group stays with the old host.
- **The old host could not be cleaned up?** The project has moved all the same. Click the warning in the sidebar, or run `idev back my-app`, to finish.

On the command line: `idev move my-app m5`, or `idev move my-app m5 /Users/me/code/my-app` for another folder. The folder that iDev itself runs from cannot be moved.

## Command line

`idev help` lists everything. Put `-H HOST` right after the command name to choose a host.

| Command | What it does |
|---|---|
| `idev ls` | Projects by host |
| `idev where my-app` | Host and folder of a project |
| `idev open my-app` | Open it in VS Code. Without a name: all projects of the default host |
| `idev run my-app -- make test` | Run a command on its host and see the output here |
| `idev sh my-app` | Terminal that survives a lost connection. Leave with `Ctrl+B`, then `D` |
| `idev port my-app 3000` | Forward a port to `localhost` |
| `idev app my-app build/App.app -- make app` | Build on a Mac host, run the app here (macOS) |
| `idev push -H build-server ~/code/my-app` | Copy a project to a host, compare checksums, keep the original |
| `idev lend my-app m5` | Let a project work on another host for a while. It still belongs to its own |
| `idev back my-app` | Bring it home and delete the copy there. `--keep` only saves files and Git history at home, `--force` lets the other host win where both changed, `--abandon` goes on without a lost host |
| `idev move my-app m5` | Move a project to another host for good. The old folder goes to the Trash there. A folder as third word puts it elsewhere, `--force` moves it while something still uses it |
| `idev project new my-app` | Also `clone`, `attach`, `detach`, `rename`, `info`, `remove`, `group` |
| `idev ask my-app agy "…"` | Ask an agent. It can only read |
| `idev task`, `show`, `diff`, `review`, `reply`, `check`, `merge`, `drop` | Background tasks |
| `idev models my-app` | Which model starts each kind of work, and what jobs have cost |
| `idev plan my-app` | State of every plan item. `prove` runs the checks, and with an item also tries them on broken code, `weigh` has an AI say how much they try, `challenge` has an AI refute them |
| `idev extras my-app` | Skills, plugins and MCP servers its Claude Code sessions load, and which are not used. `off unused`, `off NAME`, `on NAME` change it for this project |
| `idev usage`, `cost`, `audit` | Resources, costs, security |
| `idev setup`, `deploy`, `doctor` | Install, update, find problems |

## Settings and files

### VS Code settings

| Setting | Default | Meaning |
|---|---|---|
| `idev.path` | empty | Where the `idev` command is. Empty finds it by itself |
| `idev.wslDistro` | empty | Windows: the WSL2 distribution with `idev` |
| `idev.displayLanguage` | `auto` | Language of iDev itself: panels, pages and messages. `auto` follows VS Code; or choose `en`, `vi`, `zh-cn`, `zh-tw`, `ja`, `ko`, `th`, `id`, `es`, `pt-br`, `fr`, `de`. Changes at once. Command names in menus and the Settings page follow the display language of VS Code |
| `idev.language` | `auto` | Language of what agents write for you: challenges, sweeps, reviews, reports, answers, cost and security analyses. `auto` follows each project's documents; or choose one of the languages above. Applies to new runs. Plans, specs, code and chats keep their own language. On the command line: `IDEV_LANGUAGE=vi idev …` |
| `idev.suggestModel` | `true` | Suggest a model before the first message of a Claude Code session, and a new session when you come back to a long one after more than an hour |
| `idev.compactSize` | `200000` | Size in tokens at which Claude Code sums a session up, 100000 to 1000000, for all your hosts. See [Keep sessions small](#keep-sessions-small) |
| `idev.refreshSeconds` | `30` | Seconds between updates |
| `idev.forwardPorts` | `true` | Bring web servers of other hosts to `localhost` |

### Files next to `idev`

These are yours and stay out of Git. Run `idev deploy` after you change one.

- `hosts.conf`: your computers.
- `projects.conf`: names, hosts and folders of your projects. iDev writes it and keeps it the same on all hosts.
- `checks.conf`: exceptions for the sandbox, and high-risk paths. Start from `checks.conf.example`.
- `local/AGENTS.md` and `local/pointer.md`: your own instructions for agents, used instead of the ones that come with iDev.

```text
# checks.conf
my-app    network  port:5432  risk:src/auth  "risk:*/migrations"
```

| Word | Allows or marks |
|---|---|
| `network` | Internet access, for example for `npm ci` |
| `port:5432` | A service already running on this port |
| `read:~/X`, `write:~/X` | Reading or writing one folder |
| `off` | No sandbox. The check then has all of your rights |
| `risk:src/auth` | High risk: needs a passed review by the other agent before merging |

## Security and privacy

- **Agents act as you.** They can edit files and run commands with your rights on that host, within the permission mode you chose.
- **Checks run in a sandbox, and it depends on the system.** On macOS a check cannot read your keys, `.env` files or the rest of your home folder, write outside its worktree, or use the network. On Linux and WSL2 writes and the network are blocked, but **reading is not**, keys included. Without `bubblewrap` there is no sandbox at all.
- **Your data stays with you.** Sessions, costs and audits stay on your machines. iDev has no server and no telemetry. The agents send what they need to their own providers.
- **Sign-in belongs to the agent.** iDev starts the sign-in of Claude Code or Antigravity and never reads or stores tokens. The provider's terms apply to you, including which kind of sign-in you may use with other interfaces: [Claude Code](https://code.claude.com/docs/en/legal-and-compliance), [Antigravity](https://antigravity.google/terms).
- **Nothing irreversible without you.** iDev does not merge, push, delete work or send reports on its own.

To report a hole, use **Report a vulnerability** on the [Security tab](https://github.com/xvalleycorp/idev/security) on GitHub, not a public issue.

## Keyboard shortcuts

On a Mac, `Alt` is the `Option` key.

| Action | Keys |
|---|---|
| New session | `Ctrl+Alt+N` |
| Go to a session | `Ctrl+Alt+O` |
| Switch project in this window | `Ctrl+Alt+P` |
| Search projects, sessions and tasks | `Ctrl+Alt+F`, or `Cmd+F` / `Ctrl+F` in the tree |
| Show everything again | `Esc` in the tree |
| Rename | `F2` in the tree |
| Change permission mode | `Shift+Tab` in the message box |
| Edit the last queued message | `↑` in an empty message box |
| Stop the agent, close a panel | `Esc` in the session |

## Troubleshooting

| You see | What to do |
|---|---|
| A host is unreachable | Check that it is awake and on the network, then run `idev doctor` |
| `no list of computers yet` | Copy `hosts.conf.example` to `hosts.conf` and fill it in |
| `not installed on this host` | Run `idev deploy` |
| `project not found` or `exists on several hosts` | Run `idev ls`, then name the host with `-H HOST` |
| `could not reach this host's desktop session` | Someone has to sign in once on that Mac after a restart |
| The agent says it is not signed in | **Hosts** → click the agent under that host |
| Claude sessions do not start | Node.js and `npm` must be on that host. Then run `idev deploy` again |
| An agent or tool is not found on Linux | It must be in the PATH of a login shell, for example set in `~/.profile` |
| A port is "not forwarded" | Another program uses it on this computer |
| A check fails only in iDev | Look at **Show Result**: on macOS it lists what the sandbox blocked. Allow it in `checks.conf` if the check really needs it |
| A new version, but the old interface | Click **Reload for iDev** in the status bar. Sessions on the hosts keep running |
| A task is `lost` | The host restarted. The work so far is still in the task's worktree |

## Update and uninstall

### Update

```sh
cd ~/idev && git pull && bin/idev deploy
```

VS Code updates the extension by itself.

### Uninstall

1. Merge or drop open tasks: `~/.idev/work` holds their worktrees.
2. Uninstall **iDev** in the Extensions view.
3. On every host, stop the hub. macOS: `launchctl bootout gui/$(id -u)/vn.idev.hub`. Linux and WSL2: `pkill -f 'idev-hub serve'`.
4. Delete the part between `idev:begin` and `idev:end` in `~/.claude/CLAUDE.md` and `~/.gemini/GEMINI.md`.
5. Delete `~/.idev`, the `idev` link (`/opt/homebrew/bin/idev` or `~/.local/bin/idev`), and `~/.ssh/idev.conf` with its `Include` line in `~/.ssh/config`.

Your projects are not touched.

## Get help and take part

- Questions and bugs: [GitHub Issues](https://github.com/xvalleycorp/idev/issues), in English or Vietnamese.
- Source code, under the MIT license: [github.com/xvalleycorp/idev](https://github.com/xvalleycorp/idev).
- Before you send a change: [CONTRIBUTING.md](https://github.com/xvalleycorp/idev/blob/main/CONTRIBUTING.md).

iDev is an independent project, not affiliated with or endorsed by Anthropic, Google, OpenAI or Microsoft.
