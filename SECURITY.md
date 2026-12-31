# Security

## Reporting a vulnerability

Please do not open a public issue. Use **Report a vulnerability** on the Security tab of this repository; only the maintainers see it. Tell us the version (`iDev` in the VS Code extensions list), the operating system of both machines, and the steps.

This is a small project, so fixes are best effort and go into the newest version only.

## What counts

- Something an agent, a repository or a web page can do through iDev without the permission the owner gave: escaping the check sandbox on macOS, running commands on the computer you sit at, reading another project, merging past a failed check.
- Code running in a webview, or a secret shown or sent anywhere.
- Another user of the same machine reaching the hub's socket or the files in `~/.idev`.

## Known limits

- An agent acts with your user's rights, within the permission mode you picked. Whoever can sign in over SSH as you can do the same.
- On Linux and WSL2 the check sandbox does not stop reads of the home folder, and there is none without `bubblewrap`.
- `checks.conf` can switch parts of the sandbox off. That is the owner's decision.
- `sandbox-exec` is not a virtual machine, and Apple has deprecated it.
