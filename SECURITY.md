# Security Policy

Q-metiooma Browser is published by Ryvont. We take security reports seriously and thank everyone who reports a problem responsibly.

## Supported Versions

| Version | Supported |
| --- | --- |
| Latest release | Yes |
| Older releases | No, please update first |

Fixes go into the next release. Every release is built by GitHub Actions from the source in this repository.

## Reporting A Vulnerability

Please report it privately. Do not open a public issue.

1. Open the **Security** tab of this repository.
2. Choose **Report a vulnerability**.
3. Say what is affected, how to reproduce it, and what an attacker could gain.

If you cannot use GitHub, email [info@ryvont.com](mailto:info@ryvont.com) with the subject "Security: Q-metiooma Browser".

We reply within seven days, keep you updated while we work on a fix, and credit you in the release notes unless you ask us not to.

## What Counts

- A web page escaping the sandbox or reaching Node.js or the file system.
- Traffic from a Tor window leaving outside Tor, or anything that links a Tor window to a normal one.
- A way to bypass the permission prompts, the download checks or the site isolation.
- A problem in an installer, the auto-updater or a release package.
