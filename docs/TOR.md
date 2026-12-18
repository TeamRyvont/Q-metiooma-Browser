# Tor mode in Q-metiooma Browser

Tor windows send every page through the Tor network, using a real `tor` process that
ships with the browser. This document covers how it works, how to build and configure it,
how it was tested, and what it does **not** protect against.

> **Not Tor Browser.** Tor mode hides your IP address from websites and keeps your DNS
> lookups inside Tor, but Q-metiooma is a Chromium browser. Websites can fingerprint it and
> tell it apart from Tor Browser. If your safety depends on staying anonymous, use
> [Tor Browser](https://www.torproject.org/download/).

## Using it

- **Open a Tor window:** app menu → *New Tor window*, or `Alt+Shift+N`, or *Open link in Tor
  window* on any link. Tor starts on demand; the window shows progress while it connects.
- **.onion sites** open only in Tor windows. Typing one in a normal window offers to open
  it in a Tor window instead; the normal window never looks the name up.
- **Tor Control Center** (`qou://tor`, or click the *Tor* badge in the toolbar) shows:
  - the connection state, bootstrap progress and tor's own error messages;
  - Connect / Disconnect / Restart and **New identity**;
  - the kill-switch state and the SOCKS listener;
  - live circuits (guard → middle → exit, with country and the sites using each circuit);
  - bridges, automatic reconnect, and the tor log.
- **Check my connection** asks `check.torproject.org` through the Tor window's network
  and shows whether it sees Tor, plus the exit address sites see.
- **New identity** sends `SIGNAL NEWNYM` to tor (new circuits for new connections), wipes
  all Tor cookies, cache, storage and open connections, and closes the Tor tabs. Tor allows
  this once every 10 seconds; if tor refuses, the browser says so and changes nothing else.

## How it works

| Piece | Where |
|---|---|
| tor process manager, ControlPort client, kill switch, New identity, circuits | `src/main/tor.ts` |
| .onion v3 validation (with a built-in SHA3-256, since Electron has none) | `src/main/onion.ts` |
| Tor windows, partitions, webview locking, IPC | `src/main/index.ts` |
| Self-test against the live network | `src/main/torSelftest.ts` |
| Control Center, connection overlay, badge | `src/renderer/src/pages/TorPage.tsx`, `components/Tor.tsx` |
| Download and verification of the Tor bundle | `scripts/fetch-tor.mjs` |

### The tor process

- The browser runs the bundled `tor` from the Tor Expert Bundle (`resources/tor/<platform>-<arch>`
  in development, `resources/tor` inside an installed app). It starts it with:
  - `SocksPort 127.0.0.1:auto` and `ControlPort 127.0.0.1:auto` (random free ports, loopback only);
  - `CookieAuthentication 1`, with the cookie in the profile folder (`<userData>/tor`);
  - `__OwningControllerProcess <browser pid>`, then `TAKEOWNERSHIP` once connected, so tor
    exits if the browser crashes or quits;
  - `ClientOnly 1`, `AvoidDiskWrites 1`, `SafeLogging 1`, `Log notice stdout`.
- Settings go on the command line. The only `torrc` contents are bridge lines when bridges
  are on.
- Bootstrap progress comes from `STATUS_CLIENT` events on the control port. Before
  that, it comes from `status/bootstrap-phase`.
- If tor exits unexpectedly while a Tor window is open, the kill switch engages at once.
  The browser then restarts tor after 2, 5, 10, 20 and 30 seconds, and gives up after 5
  tries. *Reconnect automatically* in the Control Center turns this off.
- When the last Tor window closes, the browser erases the Tor partition and stops tor.

### Isolation

- **Tor tabs** use their own in-memory partition (`qou-tor`). It never touches disk and
  shares nothing with normal or Incognito windows.
- **The UI of a Tor window** (tab strip, address bar, Control Center) runs in a second
  in-memory partition (`qou-tor-ui`). That partition can load only the app's own files, so
  the UI can never fetch something from the web outside Tor, such as a page's favicon.
- **Pages are pinned to their window's partition.** A Tor window's pages always get the Tor
  partition, whatever the UI asks for.
- **Popups open as Tor tabs.** Tor windows never open extra native popup windows.
- **Search** in Tor windows uses DuckDuckGo, and search suggestions are off, so typed text
  never goes to a search engine outside Tor.
- **Ad blocking is off in Tor windows.** Tor Browser doesn't use it either, because it makes
  a browser stand out.

### No leaks, no fallback (the kill switch)

1. The Tor partition's proxy is `socks5://127.0.0.1:<tor's port>`, with no `DIRECT`
   fallback. `<-loopback>` removes Chromium's implicit localhost bypass, so even
   `127.0.0.1` goes to tor, which refuses it.
2. Whenever tor is not fully bootstrapped (before start, while connecting, after a crash,
   after Disconnect), the proxy points at `127.0.0.1:9`, where nothing listens. On top of
   that, a request filter cancels every http/https/ws/wss request. Either layer alone
   would fail closed.
3. Chromium's `socks5://` sends host names to the proxy, so tor resolves them; the operating
   system's DNS is never asked.
4. `.onion` addresses are checked (v3 format, checksum and version) before tor sees them.
   Malformed ones are blocked. In normal windows, `.onion` requests are cancelled before
   the network stack starts, so the name never reaches DNS (RFC 7686).
5. WebRTC in Tor tabs uses the `disable_non_proxied_udp` policy. Tor carries no UDP, so
   WebRTC gathers no candidate that could reveal your address.
6. Tor windows deny camera, microphone, location, notifications and other device access
   without prompting, and turn off spellcheck and its dictionary downloads.

### Security of the control port

- The control port binds to `127.0.0.1` only, on a random port, and requires the 32-byte
  cookie. Unauthenticated commands get `514 Authentication required`; the self-test
  checks this.
- The cookie and port never leave the main process. Web pages have no access to the
  browser's IPC: `<webview>`s have no preload and no Node. The renderer only gets status,
  circuits and logs through fixed IPC channels.
- Control commands are built from fixed strings. Relay fingerprints and circuit ids from
  tor are pattern-checked before use, and newlines are refused.
- Custom bridge lines must be printable ASCII, one per line, and look like
  `[transport] address:port …`. Each becomes a single `Bridge` line in the torrc.
- No Tor credentials are hard-coded anywhere.

### Bridges

The Control Center offers four bridge options:
- **obfs4, Snowflake or meek**, using the built-in bridges in the bundle's
  `pt_config.json`. They are read at runtime, not copied into this code.
- **Your own bridge lines.**

Each option runs the bundled `lyrebird` and `conjure-client` pluggable transports.
Changing the bridge setting restarts tor.

## Building and installing

The Tor binaries are not stored in git. `scripts/fetch-tor.mjs`:
1. downloads the Tor Expert Bundle for each target from `dist.torproject.org`;
2. checks it against a **pinned SHA-256**;
3. only then unpacks it into `resources/tor/<platform>-<arch>`.

```bash
npm run tor:fetch                         # bundles for this OS's targets
node scripts/fetch-tor.mjs darwin-arm64   # a specific one
```

The `dist:*` scripts and the GitHub Actions workflow run it automatically, and
electron-builder copies the bundle into the app's `resources/tor`.

- **Windows:** x64. Windows on ARM runs it under emulation.
- **macOS:** Intel and Apple Silicon.
- **Linux:** x64.

**Where the pinned hashes come from (Tor 16.0.4):**
1. Download `sha256sums-signed-build.txt` and its `.asc`.
2. Verify the signature with `gpgv` against the Tor Browser Developers signing key,
   `EF6E 286D DA85 EA2A 4BA7 DE68 4E2C 6E87 9329 8290`.
3. Copy the hashes into the script.

Do the same when updating `TOR_VERSION`.

**Licenses:**
- Tor is under the 3-clause BSD license. This build reports that it includes GPL-licensed
  components.
- The license texts ship in `resources/tor/docs`.
- Source code: <https://gitlab.torproject.org/tpo/core/tor>.

## Testing

Run the self-test against the real Tor network:

```bash
npm run build
QOU_TOR_SELFTEST=tor-results.json npx electron . --user-data-dir=/tmp/qm-tor-test
```

It uses a throwaway profile. The only onion service it contacts is the Tor Project's own
(`2gzyxa5i…wid.onion`). It writes a JSON report and exits non-zero if anything fails. It
also runs on a packaged build:
`QOU_TOR_SELFTEST=… "Q-metiooma Browser.exe" --user-data-dir=…`.

| Test | What must happen |
|---|---|
| Onion v3 validation | Correct for valid, checksum-broken, wrong-length, v2, bad-label and non-onion names |
| Kill switch before start | A Tor-partition page load is blocked; the proxy is the dead port, never DIRECT |
| Startup and bootstrap | tor reaches 100%; every progress step is recorded |
| SOCKS5 | Listener on 127.0.0.1; the Tor partition resolves to exactly that proxy |
| ControlPort | Unauthenticated `GETINFO` is refused with 514 |
| Tor exit | check.torproject.org reports `IsTor: true`; the exit differs from the direct address |
| Onion connectivity | The torproject.org onion loads in the Tor partition |
| Malformed onion | Blocked before reaching tor |
| Onion in a normal window | Does not load (cancelled before DNS) |
| DNS leaks | Chromium's own net-log: no Tor name ever gets a network DNS job, all go to SOCKS; a control name opened normally does (proves the method sees real lookups) |
| WebRTC | No UDP / IP-revealing ICE candidates |
| Isolation | A Tor cookie is invisible to normal and Incognito; the Tor partition is in memory |
| Circuits | Real circuits with 40-hex relay fingerprints from tor |
| New identity | NEWNYM accepted, Tor cookies gone, repeat within 10 s refused |
| Crash recovery | Killing tor engages the kill switch immediately (requests blocked); tor restarts and is confirmed as Tor again |
| Shutdown | tor exits; Tor tabs stay blocked; no fallback proxy |

**Results:**
- On Windows 11 x64 with Tor 0.4.9.18, all 17 tests passed, both in development and on
  the packaged `win-unpacked` build.
- obfs4 bridges were also checked by hand: tor connected through lyrebird, every circuit
  started at a bridge, and check.torproject.org confirmed Tor.

**Why the DNS test uses the net-log:** Chromium has its own DNS client, so checking the
Windows DNS cache proves nothing. In the net-log, Chromium's network-quality estimator does
show local-only lookups of Tor host names: in-memory cache and hosts file, with no network
query. The test reports them separately and fails only on jobs that could query the network.

**Not yet tested:** macOS and Linux. The bundles are fetched and verified the same way, but
tor's startup there has only been exercised in code, not on real machines.

## What Tor mode does not do

- **It doesn't give you Tor Browser's anti-fingerprinting.** Screen size, fonts, canvas,
  WebGL, the Chromium user agent and more can identify this browser.
- **It doesn't isolate first-party sites on separate circuits.** Chromium's proxy setting
  can't pass per-site SOCKS credentials. Use New identity between unrelated activities.
- **It doesn't protect against what you reveal yourself:** signing in, typing personal
  details, or opening downloaded files outside the browser.
- **It doesn't make other windows anonymous.** Normal and Incognito windows connect
  directly, as before.
