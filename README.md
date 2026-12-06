<p align="center">
  <img src="docs/logo.svg" alt="" width="120">
</p>

<h1 align="center">Streaming Suite</h1>

<p align="center">
  Stream scenes for OBS Studio, edited live from one control panel.<br>
  Runs on your own computer. Nothing to install, nothing to build.
</p>

<p align="center">
  <a href="https://github.com/Panzerfahrerchen/streaming-suite/releases/latest"><img alt="Download" src="https://img.shields.io/badge/download-latest%20release-D3A54A?style=flat-square"></a>
  <img alt="Platforms" src="https://img.shields.io/badge/macOS%20%C2%B7%20Windows-17191D?style=flat-square">
  <img alt="OBS Studio" src="https://img.shields.io/badge/OBS%20Studio-28%2B-17191D?style=flat-square">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-17191D?style=flat-square"></a>
</p>

Streaming Suite hosts your stream scenes as web pages for OBS Browser Sources and gives you a
control panel in your browser. Change texts, the countdown, the camera position and alerts while
you are live. OBS updates immediately, no reload. Everything stays on your computer.

- **Seven scenes:** Starting, Intermission, Just Chatting, Game, Ending, plus transparent Alert and Chat overlays.
- **Your look:** two colours, a dark or light ground, an optional logo and a background (colour, pattern, image or WebM video).
- **Twitch (optional):** alerts, chat commands, a live chat overlay.
- **OBS camera:** pick a position in the panel, the camera source follows.
- **Stinger transition** for OBS, ready to use.

> The panel is in German. This README quotes the German screen names where you will meet them.
> Built and tested for **OBS Studio 28+** on the **same computer** as the panel.

## Quick start

1. Download the zip for your system from the [latest release](https://github.com/Panzerfahrerchen/streaming-suite/releases/latest): `darwin-arm64` (Apple silicon) or `win-x64` (Windows).
2. Unzip it and start it: `start.command` on macOS, `start.bat` on Windows.
   macOS blocks it the first time: System Settings, Privacy & Security, **Open Anyway**.
3. Open <http://localhost:4000/control/>. A setup wizard walks you through Twitch, OBS and your look.

Nothing else to install, Node.js is bundled.

## Add the scenes to OBS

Add one **Browser Source** per scene, size **1920 x 1080**. **Copy URL** on a scene card in the panel gives you the link.

| Scene | URL | Background |
|---|---|---|
| Starting, Intermission, Just Chatting, Ending | `http://localhost:4000/scenes/<name>/` with `starting`, `intermission`, `just-chatting`, `ending` | opaque |
| Game, Alert, Chat overlay | `http://localhost:4000/scenes/<name>/` with `game`, `alert`, `chat` | transparent |

**Tick two boxes on every scene except Alert and Chat overlay:** *Shutdown source when not visible* and
*Refresh browser when scene becomes active*. OBS only allows about six open connections, with more the fonts
fail to load. On Alert and Chat overlay leave both unticked, they must keep running.

**Camera.** Add your webcam as a normal OBS source *below* the browser source, turn on *Tools, WebSocket Server
Settings* (with a password), and enter port, password and camera name in the panel under *Einrichtung*.

**Stinger.** *Einrichtung › Stinger-Übergang* shows the file path. In OBS add a *Stinger* transition, paste the path
and set the transition point to **380 ms**.

## Make it yours

*Einrichtung › Ausgabe & Look* sets everything in one place, with a live preview:

- **Hauptfarbe** and **Akzentfarbe**: four presets each, or any colour. Text on a colour is set light or dark for you.
- **Grund:** Dunkel or Hell. The panel follows it.
- **Logo** (optional): PNG, JPG or WebP. Without one, Starting and Ending show the rings only.
- **Hintergrund** for all opaque scenes: colour, a pattern, your own image or a WebM video, with a veil for readability.

Every scene text is editable on its scene page.

## Twitch (optional)

Without a login you can still show chat (type your channel under *Kanal*), you only miss alerts and commands.

1. On [dev.twitch.tv/console](https://dev.twitch.tv/console) register an app: OAuth redirect URL
   `http://localhost:4000/auth/twitch/callback`, client type **Confidential**, then **New Secret**.
2. In the panel (*Einrichtung › Verbindungen*, or the wizard) paste Client ID and Secret, then **Bei Twitch verbinden**.

You get alerts for follows, subs, resubs, gift subs, bits and raids (wording editable, with test buttons) and the
commands `!discord`, `!socials` and `!lurk`. The channel in the scene texts and the chat overlay is the one you log in with.

## Alerts from Streamlabs or StreamElements

On the **Alert-Overlay** scene page, card **Alert-Quelle**, choose **Eigene Alerts** (the built-in ones, optionally
plus a donations-only widget) or **Drittanbieter** (the provider's alert box shows everything). Paste the widget URL
there. It is stored encrypted and never shown again.

The card **Theme für deinen Alert-Anbieter** gives you CSS in your colours and fonts. Paste it into the alert box's
custom CSS once per alert type. If you change colours later, the card tells you to copy it again.
Streamlabs is supported, StreamElements is untested.

## Your data and updates

Your settings live next to the app and are never part of a download:

| Path | Holds |
|---|---|
| `local/` | Settings (`state.json`), encrypted Twitch secrets and OBS settings |
| `public/brand/` | Your own logo, background and alert sounds (`sounds/`: mp3, wav, ogg, m4a) |
| `config/scenes.json` | The scene list, if you edited it |

To update, unzip the new version and copy these from the old folder. The first start runs a quick check of Twitch,
OBS and the camera and offers a fix for anything broken. Secrets are encrypted (AES-256-GCM), the key sits in the macOS
Keychain or a Windows DPAPI file. Streaming Suite only answers on the computer it runs on.

## Troubleshooting

| If | Then |
|---|---|
| macOS refuses to open `start.command` | Privacy & Security, **Open Anyway**. Or in Terminal: `xattr -dr com.apple.quarantine <unzipped folder>`. |
| Twitch login is refused | The redirect URL must be exactly `http://localhost:4000/auth/twitch/callback`, keep port 4000. |
| A scene has wrong fonts or stays black | Tick the two boxes above on every scene except Alert and Chat overlay. |
| The camera does not move | OBS WebSocket on with a password; port, password and camera name must match the panel. The wizard's *Verbindung testen* shows which one fails. |
| Chat commands stay silent | The panel's chat settings must read **your own** channel (log in with Twitch). |
| Panel will not open on a tablet or another PC | It only works on the computer it runs on, run OBS there too. |
| Another port | Start with `PORT=5000`. Twitch login needs 4000. |

## Development

Node 22.18 or newer; CI and the bundled releases use Node 26.

```bash
npm install
npm run dev          # Vite with hot reload, http://localhost:5173/control/
npm test             # unit tests
npm run typecheck
npm run build && npm start
```

Project layout, data files, the theme, releases and the OBS camera placement are in [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). Your own logo, background and sounds in `public/brand/` stay on your computer. The fonts (Unbounded,
Caveat Brush, Instrument Sans) are SIL OFL 1.1, texts in `public/fonts/`. Downloads bundle Node.js (MIT).
