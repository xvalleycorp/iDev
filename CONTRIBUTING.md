# Contributing

Thanks for helping. Issues and pull requests in English or Vietnamese are fine.

## Layout

| Path | What |
|---|---|
| `bin/idev` | The command, in Bash. Has to run on the Bash 3.2 of macOS |
| `bin/idev-*`, `bin/idev_*.py` | What runs on hosts. Python standard library only, has to run on Python 3.9, so start each file with `from __future__ import annotations` |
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

## Text and languages

Write the English sentence where it is used: `tr('Open {0}', name)`, or `trn(n, '{0} item|{0} items')` when it depends on a number. Whole sentences only, never glued from words, because other languages order them differently. The English sentence is the key in `vscode/l10n/<language>.json`; without a translation, English is shown.

- `node vscode/test/l10n.js` fails when a sentence is missing in any language. `node vscode/test/l10n.js missing ja` lists what to add.
- Sentences sent by hosts (findings, states) are listed in `vscode/l10n/hosts.json` and shown through `heard()`.
- Command names and settings are in `vscode/package.nls*.json`. VS Code translates those by its own display language.
- A new language: add its code to `CODES` in `vscode/words.js`, to both settings in `vscode/package.json`, to `LANGS` in `bin/idev-agent` and to `agent()` in `bin/idev`, then add `l10n/<code>.json` and `package.nls.<code>.json`. `lang.py` and `l10n.js` tell what is missing.

Corrections by native speakers are very welcome.

## Tests

They use scratch folders and fake agents, and cost no tokens. They were written on macOS, and `fence.py` tests the macOS sandbox only.

```sh
for t in merge plan review loop models sweep built deliver lang; do python3 vscode/test/$t.py bin/idev-agent; done
python3 vscode/test/fence.py bin/idev-agent
python3 vscode/test/waiting.py bin/idev-hub
python3 vscode/test/compact.py bin/idev-hub
python3 vscode/test/cost.py bin/idev-cost
python3 vscode/test/extras.py bin/idev-agent
python3 vscode/test/audit.py bin/idev-audit
python3 vscode/test/usage.py bin/idev-usage
python3 vscode/test/lend.py bin/idev
node vscode/test/lent.js
node vscode/test/link.js
node vscode/test/suggest.js
node vscode/test/audit-keep.js
node vscode/test/l10n.js
```

The interface runs in a separate VS Code with made-up projects (macOS, VS Code in `/Applications`). Pictures end up in the output folder:

```sh
bash vscode/test/look.sh plan /tmp/idev-look      # or now, built, cost, waiting, audit, shots, lang
LOOK_LANG=vi bash vscode/test/look.sh plan /tmp/idev-look    # the same page in another language: for the pictures, checks on English text fail
```

## Try your change

`bin/idev deploy` installs your working copy on your hosts. For the extension: `cd vscode && npx @vscode/vsce package --no-dependencies -o idev.vsix`, then `code --install-extension idev.vsix`.

By contributing you agree that your work is released under the [MIT License](LICENSE).
