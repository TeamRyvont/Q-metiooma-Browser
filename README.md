<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&height=180&color=0:000000,55:101013,100:b6e61a&text=Q-metiooma%20Browser&fontColor=ffffff&fontSize=52&fontAlignY=36&desc=Private%20%C2%B7%20Fast%20%C2%B7%20Honest&descAlignY=58&descSize=18&animation=fadeIn" width="100%" alt="Q-metiooma Browser">

<img src="build/icon.png" width="104" alt="Q-metiooma Browser Logo">

<a href="https://github.com/TeamRyvont/Q-metiooma-Browser">
  <img src="https://readme-typing-svg.demolab.com?font=Inter&weight=600&size=22&duration=2600&pause=900&color=B6E61A&center=true&vCenter=true&width=640&lines=A+Private+Desktop+Browser+Built+On+Chromium;Real+Tor+Windows+With+A+Kill+Switch;Ad+And+Tracker+Blocking+In+The+Network+Layer;Ghost+Tabs%2C+Panic+Mode+And+Q-Guard;Windows+%C2%B7+macOS+%C2%B7+Linux" alt="Animated Feature List">
</a>

[![Build](https://github.com/TeamRyvont/Q-metiooma-Browser/actions/workflows/build.yml/badge.svg)](https://github.com/TeamRyvont/Q-metiooma-Browser/actions/workflows/build.yml)
[![Release](https://img.shields.io/github/v/release/TeamRyvont/Q-metiooma-Browser?color=b6e61a&label=Release)](https://github.com/TeamRyvont/Q-metiooma-Browser/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-b6e61a.svg)](LICENSE)
![Platforms](https://img.shields.io/badge/Platforms-Windows%20%7C%20macOS%20%7C%20Linux-informational)
![Electron](https://img.shields.io/badge/Electron-45.7-47848F?logo=electron&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?logo=typescript&logoColor=white)
![Tor](https://img.shields.io/badge/Tor-Bundled-7D4698?logo=torproject&logoColor=white)

<img src="docs/demo.gif" width="820" alt="Q-metiooma Browser In Use: New Tab, Address Bar, Shields And Q-Network, Ghost Tab, Dark Theme And Q-Guard">

*Recorded From The Running Application, Driven Through The Chrome DevTools Protocol. Nothing Is Mocked.*
<br>[▶ Watch The Full-Resolution Video (MP4)](docs/demo.mp4)

<br>

<sub>Owned And Published By</sub><br>
<img src="docs/ryvont.png" width="56" alt="Ryvont"><br>
<b>Ryvont</b>

</div>

---

## Contents

[Download](#download) · [Screenshots](#screenshots) · [Features](#features) · [Tor Windows](#tor-windows) ·
[Core Technology](#core-technology) · [The Mathematics Inside](#the-mathematics-inside) ·
[Security Model](#security-model) · [What Was Tested](#what-was-tested) · [The Numbers](#the-numbers) ·
[Shortcuts](#keyboard-shortcuts) · [Build From Source](#build-from-source) · [Architecture](#architecture) ·
[Honest Limitations](#honest-limitations) · [Contributors](#contributors) · [License](#license)

---

## Download

**[→ Download The Latest Release](https://github.com/TeamRyvont/Q-metiooma-Browser/releases/latest)**

Every Installer Is Built By GitHub Actions From The Source In This Repository, On Each Platform's
Own Runner. Nothing Is Built On A Private Machine. Each Release Also Carries `SHA256SUMS.txt`.

| Platform | File |
|---|---|
| **Windows** 10/11 (Intel/AMD) | `Q-metiooma-Browser-Setup-<version>-x64.exe` |
| **Windows** 10/11 (ARM) | `Q-metiooma-Browser-Setup-<version>-arm64.exe` |
| **Windows** Portable (No Install) | `Q-metiooma-Browser-Portable-<version>-x64.exe` |
| **macOS** (Apple Silicon) | `Q-metiooma-Browser-<version>-mac-arm64.dmg` |
| **macOS** (Intel) | `Q-metiooma-Browser-<version>-mac-x64.dmg` |
| **Linux** (Any Distro) | `Q-metiooma-Browser-<version>-linux-x86_64.AppImage` |
| **Linux** (Debian/Ubuntu) | `Q-metiooma-Browser-<version>-linux-amd64.deb` |

Every Push To `main` Also Builds All Three Platforms; Those Builds Are Attached To The
[Actions Run](https://github.com/TeamRyvont/Q-metiooma-Browser/actions) As Downloadable Artifacts.

> [!NOTE]
> **The Builds Are Not Code-Signed.** Windows SmartScreen Shows *"Unknown Publisher"*: Choose
> **More Info → Run Anyway**. On macOS, **Right-Click The App → Open** The First Time (Or Run
> `xattr -cr "/Applications/Q-metiooma Browser.app"`). Signing Needs Paid Certificates From Microsoft
> And Apple; The Workflow Already Reads Them From Repository Secrets If You Add Them.

> [!IMPORTANT]
> **There Is No iPhone Or iPad Version.** "macOS" Above Means The Mac Desktop. Apple Only Allows
> Browsers On iOS That Use Its Own WebKit Engine, So A Chromium-Based Desktop App Like This One
> Cannot Run There.

---

## Screenshots

All Screenshots Below Were Taken From The Real App, Version 1.0.0, On Windows 11.

<table>
<tr>
<td width="50%"><img src="docs/newtab-light.png" alt="New Tab, Light Theme"></td>
<td width="50%"><img src="docs/newtab-dark.png" alt="New Tab, AMOLED Dark Theme"></td>
</tr>
<tr>
<td><sub><b>New Tab, Light</b> — White Gradient, A Live Analog Clock And HD Vector App Icons</sub></td>
<td><sub><b>New Tab, AMOLED Dark</b> — True Black (#000) Fading To #101013</sub></td>
</tr>
<tr>
<td><img src="docs/shields-network.png" alt="Shields And Q-Network Panel"></td>
<td><img src="docs/guard-dark.png" alt="Q-Guard Dashboard"></td>
</tr>
<tr>
<td><sub><b>Shields + Q-Network</b> — 14 Trackers Blocked; Every Domain The Page Contacted, Third Parties Marked</sub></td>
<td><sub><b>Q-Guard</b> (<code>qou://guard</code>) — Permissions, Activity, Network Totals, Memory Per Tab</sub></td>
</tr>
<tr>
<td><img src="docs/split-dark.png" alt="Split View"></td>
<td><img src="docs/vertical-tabs-dark.png" alt="Vertical Tabs"></td>
</tr>
<tr>
<td><sub><b>Split View</b> (<code>Ctrl+\</code>) — Two Live Pages Side By Side</sub></td>
<td><sub><b>Vertical Tabs</b> — One Setting Away</sub></td>
</tr>
<tr>
<td><img src="docs/tor-check.png" alt="Tor Window Passing check.torproject.org"></td>
<td><img src="docs/tor-center.png" alt="Q-TOR Control Center"></td>
</tr>
<tr>
<td><sub><b>Tor Window</b> — <code>check.torproject.org</code> Confirms Traffic Leaves Through Tor (And Honestly Says It Is Not Tor Browser)</sub></td>
<td><sub><b>Q-TOR Control Center</b> (<code>qou://tor</code>) — Live Circuits From Tor's ControlPort</sub></td>
</tr>
<tr>
<td><img src="docs/reader.png" alt="Reader Mode"></td>
<td><img src="docs/palette.png" alt="Command Palette"></td>
</tr>
<tr>
<td><sub><b>Reader Mode</b> (<code>F9</code>) — Serif Or Sans, Adjustable Size</sub></td>
<td><sub><b>Command Palette</b> (<code>Ctrl+K</code>) — Every Command And Open Tab</sub></td>
</tr>
<tr>
<td><img src="docs/settings-panic.png" alt="Ghost Tabs And Panic Mode Settings"></td>
<td><img src="docs/settings-privacy.png" alt="Privacy Settings"></td>
</tr>
<tr>
<td><sub><b>Ghost Tabs And Panic Mode</b> — Choose Exactly What One Press Does</sub></td>
<td><sub><b>Privacy And Security</b> — HTTPS-Only, Secure DNS, Q-Guard</sub></td>
</tr>
<tr>
<td><img src="docs/ghost-tab.png" alt="A Ghost Tab"></td>
<td><img src="docs/tor-newtab.png" alt="Tor Window New Tab"></td>
</tr>
<tr>
<td><sub><b>Ghost Tab</b> — The Striped Tab Has Its Own Cookies And Storage, Erased On Close</sub></td>
<td><sub><b>Tor Window</b> — States Plainly What It Protects And What It Does Not</sub></td>
</tr>
</table>

<div align="center">
<img src="docs/clock.gif" width="160" alt="The Live Analog Clock On The New Tab Page"><br>
<sub>The New Tab Clock Is Live: Its Hands Are Moved Every Animation Frame From The Formulas Below.</sub>
</div>

---

## Features

### Browsing

- **Tabs And Windows.** Drag To Reorder, Drag Out To A New Window, Pin, Mute, Duplicate, Colour Groups,
  Hover Previews. `Ctrl+Shift+T` Reopens What You Closed; The Window Comes Back On Next Launch.
- **Split View And Vertical Tabs**, Each One Keystroke Or Setting Away.
- **Omnibox.** Search Suggestions Mixed With History And Bookmarks, Inline Completion, *Switch To Tab*.
- **Command Palette** (`Ctrl+K`): 40 Commands Plus Every Open Tab.
- **Workspaces.** Named Sets Of Tabs You Can Switch Between.
- **Reader Mode** (`F9`): Strips A Page Down To Its Article.
- **Memory Saver.** Background Tabs Sleep After 30 Minutes (Adjustable) And Reload When You Return.
- **Import From Chrome, Edge, Brave, Vivaldi, Opera And Firefox** (Bookmarks And History).
- **Full-Page Screenshots, Save As PDF, Find In Page, Force Dark Mode On Sites.**

### Privacy And Security

- **Ad And Tracker Blocking** In The Network Layer: A Blocked Request Is Never Sent.
- **Shields Per Site**: Blocking, Pop-Ups, Camera/Microphone, Location, Notifications.
- **Q-Guard** (`qou://guard`): Permission Prompts Offer *Allow For 1 Hour*, *Allow Until I Quit*,
  *Always Allow* Or *Block*. Timed Grants End By Themselves. One Page Lists And Revokes Everything.
- **Q-Network**: Every Domain A Page Contacted, With Third Parties, Trackers, Plain-HTTP Requests,
  Local-Network Requests And Raw IP Addresses Flagged.
- **Ghost Tabs** (`Alt+Shift+G`): A Tab With Its Own Throwaway Cookies, Storage And Cache.
- **Panic Mode** (`Ctrl+Alt+Shift+P`): Closes Private Windows And Ghost Tabs, Ends Temporary
  Permissions, Disconnects Tor And Mutes Every Tab In One Press.
- **HTTPS-Only Mode**: Plain-HTTP Page Loads Are Stopped *Before Anything Is Sent* And Retried Over HTTPS.
- **Secure DNS** (DNS-Over-HTTPS): Cloudflare, Google, Quad9 Or Your Own Server; *Secure Only* Never
  Falls Back To Your Network's DNS.
- **Incognito Windows** And **Tor Windows** Keep Everything In Memory.

### Everyday

- **Custom Search Engines With Keywords**: Add An Engine With Keyword `w`, Type `w volcano`.
- **Duplicate-Tab Detection**: *"This Page Is Already Open In Another Tab — Switch To It"*.
- **Export Your Data**: Everything As One JSON File, Bookmarks As Standard HTML.
- **Portable Mode**: The Portable `.exe` Keeps All Data In A `Q-metiooma Data` Folder Beside It.
- **Themes**: Light (White Gradient), AMOLED Dark, Or Follow The System; 8 Accent Colours;
  iOS-Style Spring Animations And Switches; The Inter Variable Font Bundled Offline.

---

## Tor Windows

A Tor Window (`Alt+Shift+N`) Sends Every Page Through The Tor Network Using A Real `tor` Process
Shipped With The Browser (The Official **Tor Expert Bundle**, Downloaded At Build Time And Checked
Against A Pinned SHA-256 Before It Is Used).

- **Sites See A Tor Exit Address**, Not Yours. Host Names Are Resolved Inside Tor, So Your DNS Never Sees Them.
- **`.onion` Sites Open**, And Their Addresses Are Validated Mathematically Before Use (See Below).
- **Kill Switch**: Until Tor Is Connected, The Window's Proxy Points At A Dead Port, So A Request
  Fails Instead Of Leaking Out Directly.
- **New Identity** Asks Tor For Fresh Circuits Over The ControlPort And Only Reports Success When Tor Says `250 OK`.
- **Bridges**: obfs4, Snowflake, meek, Or Your Own Lines.
- **The ControlPort Is Protected** By A Random Cookie, Bound To `127.0.0.1`, And Never Exposed To Pages.

**This Is Not Tor Browser.** Tor Windows Hide Your IP Address And DNS, But Sites Can Still
Fingerprint A Chromium Browser (Screen Size, Fonts, GPU, Timing). For Strong Anonymity, Use
[Tor Browser](https://www.torproject.org/download/). The Full Design, Tests And Limits Are In
[docs/TOR.md](docs/TOR.md).

---

## Core Technology

| Layer | Technology | What It Does Here |
|---|---|---|
| Engine | **Chromium** (Via Electron 45.7) | Renders Every Web Page; Each Tab Runs In Its Own Sandboxed Process |
| Shell | **Electron** Main Process (Node.js) | Windows, Sessions, Permissions, Downloads, Tor, Storage |
| Interface | **React 19** + TypeScript (Strict) | Tab Strip, Omnibox, Panels And Every Internal Page |
| State | `useSyncExternalStore` | One Tiny External Store, No Redux |
| Build | **electron-vite** (Vite) + **electron-builder** | Bundling And Installers For All Three Platforms |
| Ad Blocking | **Ghostery Adblocker** Engine | Filters Requests Against EasyList And EasyPrivacy-Style Lists |
| Tor | **Tor Expert Bundle** | Real `tor` Daemon, SOCKS5 Proxy, ControlPort |
| Font | **Inter** Variable | Bundled, So No Font Request Ever Leaves The Machine |
| Icons | **simple-icons** (CC0) + Hand-Drawn Paths | Compiled Into The App At Build Time |

**Sessions Are The Privacy Boundary.** Chromium Keeps Cookies, Storage And Cache Per *Partition*.
Normal Tabs Use `persist:qou` (On Disk); Incognito Uses `qou-incognito`, Tor Uses `qou-tor`, And Every
Ghost Tab Gets Its Own Random `qou-ghost-<id>` Partition — All Three Kinds Live Only In Memory.

---

## The Mathematics Inside

Everything In This Section Is Taken Directly From The Source Code.

### 1. Onion Address Validation — SHA3-256 / Keccak

A Version-3 `.onion` Address Is Not Random Text. It Encodes A 35-Byte Value In Base32:

```
address  = base32( PUBKEY[32 bytes] ‖ CHECKSUM[2 bytes] ‖ VERSION[1 byte] ) + ".onion"
CHECKSUM = SHA3-256( ".onion checksum" ‖ PUBKEY ‖ 0x03 )[0..1]
VERSION  = 0x03
```

35 Bytes = 280 Bits, And Base32 Carries 5 Bits Per Character, So **280 ÷ 5 = 56 Characters** Exactly.
Electron's Crypto Library (BoringSSL) Has No SHA-3, So [`src/main/onion.ts`](src/main/onion.ts)
Implements **Keccak-f[1600]** Itself: A 5 × 5 Grid Of 64-Bit Lanes (1600 Bits), 24 Rounds Of The
θ, ρ, π, χ And ι Steps, A Rate Of 1088 Bits (136 Bytes) For SHA3-256, And The `0x06 … 0x80` Padding.
A Mistyped Address Passes Only If The 2-Byte Checksum *And* The Version Byte Both Happen To Match:
A Chance Of **1 In 2²⁴ ≈ 1 In 16.7 Million**.

### 2. The Logo — A Logarithmic Spiral

The Icon Is Not Drawn; [`scripts/logo.mjs`](scripts/logo.mjs) Computes It. Each Of The 6 Blades Follows
A Logarithmic Spiral, Is Pointed At Both Ends And Bulges In The Middle:

```
r(φ) = R · e^(−B·φ)                     R = 0.435, B = 0.26, φ ∈ [0, Φ], Φ = 3.4 rad
w(φ) = Hmax · e^(−B·φ) · sin(π·φ / Φ)   Hmax = 0.092   (half-width of the blade)
point(φ, ±1) = centre + (r ± w) · (cos(θ₀ − φ), sin(θ₀ − φ)),   θ₀ = k · 60°, k = 0…5
```

The 1024 × 1024 PNG Is Rasterised With **Even–Odd Ray-Casting** (A Point Is Inside A Polygon If A Ray
From It Crosses The Edges An Odd Number Of Times) And **3 × 3 Supersampling** (9 Samples Per Pixel) For
Smooth Edges.

### 3. The Live Analog Clock

Every Animation Frame (~60 Times A Second), The Hands Are Rotated By:

```
s = seconds + milliseconds / 1000           second hand = 6° · s
m = minutes + s / 60                        minute hand = 6° · m
h = (hours mod 12) + m / 60                 hour hand   = 30° · h
```

Because Each Hand Includes The Fraction Of The Smaller Unit, They Sweep Smoothly Instead Of Jumping.
The 60 Tick Marks Sit At `i · 6°` And The 12 Numerals At `n · 30°` On A Circle Of Radius 31 (Of 100).

### 4. Tracker Blocking — Token Indexing

The Ghostery Engine Compiles Tens Of Thousands Of Filter Rules Into A **Reverse Index Keyed By Hashed
Tokens**. A Request URL Is Split Into Tokens, Each Token Is Hashed, And Only The Few Rules Filed Under
Those Hashes Are Tested. The Cost Per Request Depends On The URL's Length, Not On The Number Of Rules,
Which Is Why Blocking Adds No Visible Delay.

### 5. Third-Party Detection (Q-Network)

A Request Is **Third-Party** When Its Registrable Domain Differs From The Page's:

```
baseDomain(host) = last 2 labels, or last 3 when the TLD has 2 letters and the
                   second-level label is a known one (e.g. "co.uk", "com.au")
thirdParty(req)  = baseDomain(req.host) ≠ baseDomain(page.host)
```

Q-Network Then Counts Per Host: Requests, Blocked Requests, Bytes Received, And Flags.

### 6. Timed Permissions (Q-Guard)

```
expiresAt = now + 3 600 000 ms   (Allow for 1 hour)
expiresAt = now + 86 400 000 ms  (1 day)
valid     ⇔ now < expiresAt      (checked on every request, and swept every 60 s)
```

### 7. Tor Reliability Timings

- **Restart Back-Off**: If `tor` Crashes, The Wait Before Restarting Is `[2, 5, 10, 20, 30]` Seconds,
  Indexed By How Many Times In A Row It Has Crashed. It Never Hammers The Machine.
- **New Identity Cool-Down**: `wait = lastIdentity + 10 000 ms − now`. Tor Itself Rate-Limits `NEWNYM`,
  So The Browser Waits Rather Than Pretend A New Identity Happened.

### 8. HTTPS-Only Upgrade Rule

```
upgrade(url) ⇔ scheme = http  ∧  port ∈ {none, 80}  ∧  host contains "."
              ∧ host is not localhost / private network / .onion / a raw IP
              ∧ the user has not chosen "Continue to http" for that host
```

The Same Rule As Chrome's HTTPS-First. The Plain-HTTP Request Is Cancelled Before DNS Or Any Packet Is
Sent (Verified With Chromium's Net-Log), And If The HTTPS Version Redirects Back To HTTP, That Downgrade Is Caught Too.

### 9. Memory Saver

```
sleep(tab) ⇔ tab ≠ active ∧ tab not in split view ∧ not playing audio
           ∧ lastActive < now − tabSleepMinutes · 60 000 ms        (default 30 min)
```

### 10. Colour And Motion

- **Dark-Theme Accent** = `color-mix(accent 85%, white 15%)`, I.e. Each Channel `c′ = 0.85·c + 0.15·255`.
- **iOS Spring Easing** = `cubic-bezier(0.34, 1.56, 0.64, 1)`: The Second Control Point's `y = 1.56 > 1`
  Makes The Curve Overshoot Its Target Slightly And Settle Back — The "Bounce" Of Buttons And Switches.

### 11. Duplicate Tabs

Two Tabs Are The Same Page When Their **Normalised Keys** Match: The URL Without Its `#fragment`,
Without A Trailing `/`, And With `http:` Treated As `https:`.

### 12. Integrity Of The Bundled Tor

The Build Downloads The Tor Expert Bundle And Computes Its **SHA-256**. If It Does Not Equal The Hash
Pinned In [`scripts/fetch-tor.mjs`](scripts/fetch-tor.mjs), The Build Stops. A Tampered Download Can
Never End Up In An Installer.

---

## Security Model

- **Pages Never Get Node.js.** Web Content Runs In Sandboxed `<webview>` Processes With Context Isolation.
- **One Narrow Bridge.** The UI Talks To The Main Process Only Through `window.qou`, Which Accepts An
  Explicit Allow-List Of Channels.
- **Internal Pages Cannot Be Spoofed.** `qou://settings`, `qou://guard` And The Rest Are React Views
  Inside The Browser's Own UI, Not Web Pages A Site Could Imitate Or Navigate To.
- **No Telemetry.** The Browser Itself Sends No Usage Data Anywhere. The New Tab Page Makes Zero Network Requests.
- **No Hardcoded Secrets.** Tor's ControlPort Uses A Fresh Random Cookie Each Run.

---

## What Was Tested

These Were Verified On Windows 11 Against The Running App, Not Assumed:

| Area | How It Was Checked | Result |
|---|---|---|
| Tor Routing | `check.torproject.org` In A Tor Window | ✅ Reports Tor |
| Tor Kill Switch | Requests While Tor Disconnected | ✅ Fail, No Direct Connection |
| HTTPS-Only | `http://example.com` + Chromium Net-Log | ✅ Upgraded; 0 Plain-HTTP Requests Sent |
| HTTPS-Only Fallback | `neverssl.com` | ✅ Warning Page, Then Explicit Opt-In |
| Secure DNS | Net-Log `HOST_RESOLVER_DNS_TASK` With `secure: true`; Unreachable Server | ✅ Encrypted; Fails Closed |
| Ghost Tabs | Cookies/Storage Across Tabs And After Close | ✅ Isolated And Erased |
| Q-Guard Expiry | Seeded Expired And Live Grants | ✅ Expired Removed, Live Kept |
| Panic Mode | Private Window + Ghost Tabs + Grants | ✅ All Handled, Permanent Grants Kept |
| Portable Mode | Profile Location With `portable` Marker | ✅ Data Beside The App; `%APPDATA%` Untouched |
| Data Export | JSON Keys And HTML Escaping | ✅ Correct |

**Not Yet Tested By Hand:** Running The macOS And Linux Builds On Real Machines (They Are Built By CI),
Snowflake And meek Bridges, And Real Keyboard Shortcuts (Automation Cannot Send OS-Level Keys).

---

## The Numbers

| | |
|---|---:|
| Hand-Written TypeScript / TSX Lines | **9,219** |
| Source Files | **41** |
| Lines Of CSS | **1,977** |
| Commands In The Palette | **40** |
| Settings | **37** |
| Hand-Drawn Icons | **59** |
| Runtime Dependencies | **2** (Ghostery Adblocker, Inter Font) |
| Main-Process Bundle | **~108 kB** |
| Renderer Bundle | **~748 kB** |
| Licence | **MIT** |

**Memory** (Measured On The Original Qou Base Before The Q-metiooma Additions, Packaged Windows Build):
One New Tab ≈ 614 MB; Six Awake Tabs ≈ 1,548 MB; The Same Six With Five Asleep ≈ 775 MB. Your Machine Will
Differ, And Q-Guard Shows The Live Figure For Your Own Tabs.

---

## How Q-metiooma Browser Compares

Default, Out-Of-The-Box Behaviour. Extensions Can Close Many Of These Gaps In Other Browsers.

| | **Q-metiooma** | Chrome | Edge | Firefox | Brave | Tor Browser |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Ad + Tracker Blocking Built In | ✅ | ❌ | ◐ | ◐ | ✅ | ◐ |
| Tor Built In | ✅ | ❌ | ❌ | ❌ | ✅ | ✅ |
| Anti-Fingerprinting | ❌ | ❌ | ❌ | ◐ | ◐ | ✅ |
| Expiring Permissions | ✅ | ◐ | ◐ | ◐ | ✅ | ❌ |
| Panic Button | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Split View | ✅ | ❌ | ✅ | ❌ | ✅ | ❌ |
| Vertical Tabs | ✅ | ❌ | ✅ | ✅ | ✅ | ❌ |
| Extension Store | ❌ | ✅ | ✅ | ✅ | ✅ | ◐ |
| Sync / Mobile App | ❌ | ✅ | ✅ | ✅ | ✅ | ◐ |

✅ Built In · ◐ Partial Or Needs A Setting · ❌ Not Available

**Read The Bottom Rows As Seriously As The Top Ones.** If You Need Extensions, Sync Or A Phone App,
Another Browser Is The Better Tool.

---

## Keyboard Shortcuts

`Ctrl` On Windows And Linux, `⌘` On macOS.

| | | | |
|---|---|---|---|
| New Tab | `Ctrl+T` | Find In Page | `Ctrl+F` |
| Close Tab | `Ctrl+W` | Find Next / Previous | `Ctrl+G` / `Ctrl+Shift+G` |
| Reopen Closed Tab | `Ctrl+Shift+T` | Bookmark Page | `Ctrl+D` |
| New Window | `Ctrl+N` | Bookmarks Bar | `Ctrl+Shift+B` |
| New Incognito Window | `Ctrl+Shift+N` | Bookmark Manager | `Ctrl+Shift+O` |
| New Tor Window | `Alt+Shift+N` | Reader Mode | `F9` |
| Ghost Tab | `Alt+Shift+G` | **Panic Mode** | `Ctrl+Alt+Shift+P` |
| Next / Previous Tab | `Ctrl+Tab` / `Ctrl+Shift+Tab` | History | `Ctrl+H` (`⌘Y`) |
| Jump To Tab 1–8 | `Ctrl+1`…`8` | Downloads | `Ctrl+J` |
| Last Tab | `Ctrl+9` | Settings | `Ctrl+,` |
| Search Open Tabs | `Ctrl+Shift+A` | **Command Palette** | `Ctrl+K` |
| Focus Omnibox | `Ctrl+L` · `F6` · `Alt+D` | **Split View** | `Ctrl+\` |
| Reload | `Ctrl+R` · `F5` | Full-Page Screenshot | `Ctrl+Shift+S` |
| Hard Reload | `Ctrl+Shift+R` | Print | `Ctrl+P` |
| Back / Forward | `Alt+←` / `Alt+→` | Save Page | `Ctrl+S` |
| Zoom In / Out / Reset | `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | Developer Tools | `F12` |
| Full Screen | `F11` | Clear Browsing Data | `Ctrl+Shift+Delete` |

---

## Build From Source

Requires **Node.js 22+** And Git.

```bash
git clone https://github.com/TeamRyvont/Q-metiooma-Browser.git
cd Q-metiooma-Browser
npm install
npm run tor:fetch    # download + verify the bundled Tor (needed for Tor windows)
npm run dev          # launch with hot reload
```

Installers For Your Own Platform:

```bash
npm run dist:win     # NSIS .exe (x64 + arm64) and a portable .exe
npm run dist:mac     # .dmg for Intel and Apple Silicon
npm run dist:linux   # .AppImage and .deb
```

They Land In `release/<version>/`. A `.dmg` Needs macOS And A `.deb` Is Best Built On Linux, So
[The GitHub Workflow](.github/workflows/build.yml) Builds Each Platform On Its Own Runner. It Has The
Maximum Job Time GitHub Allows (6 Hours) And Retries Network Steps, So A Slow Mirror Does Not Fail The Build.
Pushing A Tag Like `v1.0.1` Publishes A Release With All Installers Attached.

```bash
npm run typecheck    # tsc --noEmit, strict
npm run logo         # regenerate the icon from the spiral formulas
npm run tiles        # rebuild the bundled New Tab icons
```

---

## Architecture

```
src/main/              Electron main process
  index.ts               windows, sessions, permissions, context menus, IPC, Panic Mode, export
  store.ts               debounced atomic JSON stores (settings, history, bookmarks, session)
  adblock.ts             Ghostery filter engine, wired into each session
  tor.ts                 bundled tor process, ControlPort client, Tor partition, kill switch
  onion.ts               .onion v3 validation with a from-scratch SHA3-256 (Keccak-f[1600])
  guard.ts               Q-Guard: expiring permission grants, permission log, revoke
  network.ts             Q-Network: per-tab hosts, third parties, flags, totals
  netprefs.ts            HTTPS-only, DNS-over-HTTPS, portable mode
  shields.ts             per-site shields and permissions
  importer.ts            import from Chrome, Edge, Brave, Vivaldi, Opera, Firefox
  downloads.ts           download lifecycle and progress
  shortcuts.ts           key input -> command name
src/preload/           contextBridge: the narrow, allow-listed window.qou API
src/renderer/          React 19 interface
  store.ts               tiny external store (useSyncExternalStore)
  reader.ts              reader mode article extraction
  components/            TabStrip, Toolbar, Omnibox, WebArea, Shields, Network, Clock, Reader, Workspaces
  pages/                 New Tab, Settings, Q-Guard, Tor Center, History, Bookmarks, Downloads
scripts/logo.mjs       the icon, computed from a logarithmic spiral
scripts/tiles.mjs      the New Tab icons, compiled in so the page needs no network
scripts/fetch-tor.mjs  downloads the Tor Expert Bundle and checks its pinned SHA-256
.github/workflows/     Windows, macOS and Linux builds; releases on version tags
```

---

## Honest Limitations

- **No Extension Support.** Chrome Extensions Do Not Load.
- **No Sync And No Mobile App.** Your Data Stays On The Machine That Created It. There Is No iOS Version.
- **Tor Windows Are Not Tor Browser.** They Hide Your IP Address And DNS, Not Your Fingerprint.
- **Start-Up Is Slower Than Chrome** (Several Seconds); Electron Is The Main Reason.
- **Chromium Comes From Electron,** Which Trails Chrome Stable By A Few Weeks, So Security Fixes Arrive
  With Electron Releases.
- **Builds Are Unsigned,** So Windows And macOS Warn On First Launch.
- **macOS And Linux Builds Are Produced By CI** But Have Not Yet Been Hand-Tested On Real Machines.
- **This Is Independent Software** Without A Support Contract Behind It.

---

## Contributors

Every Person Below Is A Real GitHub Account That Committed To This Repository. The Picture Is
Generated Live From GitHub, So It Grows By Itself As People Contribute — Nobody Is Added By Hand.

<a href="https://github.com/TeamRyvont/Q-metiooma-Browser/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=TeamRyvont/Q-metiooma-Browser&max=400&columns=20" alt="Contributors">
</a>

**Want To Be On It?** Fork The Repository, Make A Change, Run `npm run typecheck`, And Open A Pull Request.
Bug Reports And Ideas Are Welcome In [Issues](https://github.com/TeamRyvont/Q-metiooma-Browser/issues).

<a href="https://star-history.com/#TeamRyvont/Q-metiooma-Browser&Date">
  <img src="https://api.star-history.com/svg?repos=TeamRyvont/Q-metiooma-Browser&type=Date" width="600" alt="Star History">
</a>

---

## License

[MIT](LICENSE) © **Ryvont**. Q-metiooma Browser Is Based On Qou, Also By Ryvont. It Is Built On
[Electron](https://electronjs.org) And [Chromium](https://www.chromium.org), Uses The
[Ghostery Adblocker](https://github.com/ghostery/adblocker) Engine, The [Inter](https://rsms.me/inter/)
Font And [Simple Icons](https://simpleicons.org). Tor Windows Run The [Tor](https://www.torproject.org)
Expert Bundle, Whose License Texts Ship With It. Not Affiliated With Google, Mozilla, Apple, Microsoft,
The Tor Project Or Any Other Browser Vendor. Brand Icons On The New Tab Page Belong To Their Owners.

<div align="center">
<img src="https://capsule-render.vercel.app/api?type=waving&height=110&color=0:b6e61a,45:101013,100:000000&section=footer" width="100%" alt="">
</div>
