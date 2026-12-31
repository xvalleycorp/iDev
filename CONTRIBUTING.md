# Contributing

Thanks for helping. Issues and pull requests in English or Vietnamese are fine.

## Layout

| Path | What |
|---|---|
| `bin/idev` | The command, in Bash. Has to run on the Bash 3.2 of macOS |
| `bin/idev-*`, `bin/idev_*.py` | What runs on hosts. Python standard library only, has to parse on Python 3.9 |
| `acp/` | The pinned Claude adapter, installed on hosts by `idev deploy` |
| `vscode/` | The extension: plain JavaScript, no build step |
| `vscode/test/` | Tests |

Comments in the code are mostly Vietnamese; text that users see is English. New comments may be in either.

## Conventions

- Small changes, one purpose each. Say why in the commit message.
- No new dependencies without talking about it first.
- Text from agents or hosts goes into webviews through `textContent`, or `markdown-it` with `html: false`.
- Nothing merges, pushes, deletes or sends without the user asking for it.
- `hosts.conf`, `projects.conf`, `checks.conf` and `local/` are yours and stay out of Git.

## Tests

They use scratch folders and fake agents, and cost no tokens. They were written on macOS, and `fence.py` tests the macOS sandbox only.

```sh
for t in merge plan review loop sweep built deliver; do python3 vscode/test/$t.py bin/idev-agent; done
python3 vscode/test/fence.py bin/idev-agent
python3 vscode/test/waiting.py bin/idev-hub
python3 vscode/test/cost.py bin/idev-cost
python3 vscode/test/audit.py bin/idev-audit
python3 vscode/test/usage.py bin/idev-usage
node vscode/test/link.js
```

The interface runs in a separate VS Code with made-up projects (macOS, VS Code in `/Applications`). Pictures end up in the output folder:

```sh
bash vscode/test/look.sh plan /tmp/idev-look      # or now, built, cost, waiting, audit, shots
```

## Try your change

`bin/idev deploy` installs your working copy on your hosts. For the extension: `cd vscode && npx @vscode/vsce package --no-dependencies -o idev.vsix`, then `code --install-extension idev.vsix`.

By contributing you agree that your work is released under the [MIT License](LICENSE).
