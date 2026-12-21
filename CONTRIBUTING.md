# Contributing to Q-metiooma Browser

Thanks for your interest in Q-metiooma Browser. Bug reports, ideas, docs fixes and code are all welcome.

## Where to start

- Issues labelled [`good first issue`](https://github.com/TeamRyvont/Q-metiooma-Browser/labels/good%20first%20issue)
  are small and self-contained. [`help wanted`](https://github.com/TeamRyvont/Q-metiooma-Browser/labels/help%20wanted)
  issues are larger pieces we would like help with.
- Comment on an issue before you start, so two people don't do the same work.
- For a bigger change, open an issue first and describe the plan.
- Privacy and security weaknesses should not be posted in a public issue.

## Build and run

Requires Node.js 22+ and Git.

```sh
git clone https://github.com/TeamRyvont/Q-metiooma-Browser.git
cd Q-metiooma-Browser
npm install
npm run tor:fetch    # download and verify the bundled Tor (needed for Tor windows)
npm run dev          # launch with hot reload
```

## Before you open a pull request

```sh
npm run typecheck
```

- Try your change in the running app (`npm run dev`); add screenshots for UI changes.
- Keep each pull request to one change, with a title that says what changed in plain English.
- Don't add secrets, personal data, tracking or new network calls without explaining them in the PR.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
