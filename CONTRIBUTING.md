# Contributing

Everything for working on the tool. The user guide is the [README](README.md).

Stack: a React single-page app (Vite) plus a small Node server (ES modules, no runtime
dependencies) for state, live updates, Twitch chat and Twitch connect.

## Setup

```bash
npm install
npm run dev          # Vite dev server with hot reload, http://localhost:5173/control/
npm test             # unit tests (Vitest)
npm run build        # build src/ -> dist/client/ and server/ -> dist/server/
npm start            # run the compiled server (dist/server/) on port 4000, serving dist/client/
npm run typecheck    # strict TypeScript check (app, server, scripts and the Vite config); CI runs it
npm run smoke        # assemble a release folder, boot it and probe it (needs a build)
```

- `./start.command` (macOS) and `start.bat` (Windows) install, build and serve. Add `--dev`
  (or `DEV=true`) for the dev server. They are for working from source; downloads use the
  launchers in `release/`.
- The dev server runs the API in-process, so there is one process and no rebuild. Restart it
  after changing `server/`. `npm start`, `npm run shots`, `npm run render:stinger` and the sandbox
  run the compiled `dist/server/`, so run `npm run build` again after editing `server/`.
- Needs a Node with a global `WebSocket` (22.4 or newer). The helper scripts in `scripts/` are TypeScript and
  run as `node scripts/<name>.ts` (Node's built-in type stripping), which needs Node 22.18 or newer. CI and the bundled releases use Node 26.
- `STREAM_TOOL_ROOT` points the server at another data directory (handy for throwaway tests).
  `STREAM_TOOL_NO_CHAT=1` stops the chat reader and the Twitch startup check from connecting.

## Workflow

- Work on a branch and merge through a **pull request**; `main` rejects direct pushes (only
  admins can bypass). Pull requests can be opened by collaborators only; issues are open to everyone.
- Branch names look like `type/short-description` (`feat/stinger-preview`, `fix/chat-reconnect`),
  lowercase, with a type from the list below plus `hotfix` or `release`.
- Commit messages and the PR title follow [Conventional Commits](https://www.conventionalcommits.org/):
  `type(scope)!: description`, with type one of `feat`, `fix`, `docs`, `style`, `refactor`, `perf`,
  `test`, `build`, `ci`, `chore`, `revert`. Pull requests are squash-merged and the PR title becomes
  the commit, so the **Conventions** check validates the branch, title and every commit.
- Every pull request closes an issue: open one first, then put `Closes #<number>` in the PR description.
  The **Linked issue** check fails otherwise (Dependabot is exempt).
- Report security problems privately, see [SECURITY.md](SECURITY.md).
- Push with an explicit target (`git push origin my-branch`). Do not set a branch's upstream
  to `origin/main`: a plain `git push` would then push to `main`.
- Delete the branch after the merge (GitHub removes the remote one for you).
- Add or update tests with the change. The suite includes a colour-contrast check and an
  accessibility check for the panel, so style changes can fail them on purpose.
- Releases are cut from `main` (see [Releasing](#releasing)).
- The code is MIT-licensed. By contributing you agree your change is released under it. The
  files in `public/brand/` are the user's own (logo, background, sounds); they are git-ignored and never ship.

## Types

Everything is strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `erasableSyntaxOnly`); there is no
JavaScript left to check. `npm run typecheck` runs `tsc` for the app, the scripts and the Vite config
(`tsconfig.json`, no emit), for the server (`tsconfig.server.json`) and for new tests (`tsconfig.test.json`); CI fails the pull request on any error.

- **The contract** between server and browser lives in `shared/types.d.ts`: state.json, `config/scenes.json`, the
  HTTP bodies and the SSE messages. To change a payload, change its type there first; both sides import it, so
  `tsc` shows every reader and writer that needs to follow. Where stored data is looser than it should be
  the type is loose too and says so in a `loose:` comment, so adding a type never changes behaviour.
- **Casts** (`as`) and `unknown` narrowing carry a one-line reason, and `any` is not used.
- **Tests:** new test files are type-checked (`tsconfig.test.json`, part of `npm run typecheck`), so type your
  fixtures. The test files that existed before are listed in that file's `exclude` and stay untyped (they use
  partial fixtures and untyped DOM scaffolding); when you touch one and type it, delete its line there. Never
  add a file to that list.
- **Scripts** (`scripts/*.ts`) and `vite.config.ts` are `.ts` too; the scripts import with `.ts` extensions and
  avoid syntax that needs a compiler (enums, namespaces), which `erasableSyntaxOnly` enforces.

## How it fits together

```
server/                      the Node backend (ES modules, tests sit next to the code); built to dist/server/, which is what runs and what releases ship
  index.ts                   serves dist/client/ (SPA fallback) and delegates /api + /events
  api.ts                     state API + SSE + /api/brand + /api/chat, used by index.ts and the Vite dev server
  vitePlugin.ts              runs api.ts inside the Vite dev server
  staticFile.ts              static file serving with MIME types and byte ranges (video needs them)
  guard.ts                   host/origin guards for the local-only routes
  twitch/                    Twitch connect: token manager, EventSub client, alerts, commands, store
  obs/                       OBS WebSocket (v5) client; moves the cam source to the scene's cam frame
  secrets/                   encrypted secret store (AES-256-GCM), OS key store backends, one-time migration, redaction
  alerts/                    embed.ts: third-party alert box URLs (secrets), host check, the /api/alerts/embed/<slot>/frame redirect
  chat/                      Twitch chat reader: IRC parsing, filters, reconnecting client
  setup/                     setup wizard state and the update-check probes
config/                      scenes.json (the scene list), state.example.json (seed for the local, gitignored local/state.json),
                             twitch.json (committed Twitch config: redirect URL, scopes; no Client ID, no secrets)
vite.config.ts               Vite + React, single entry, dev API plugin, Vitest config
start.command  start.bat     launchers for working from source
release/                     launchers that ship inside the release zips

public/                      fonts/ (Unbounded, Caveat Brush, Instrument Sans + OFL texts), stinger/ (the neutral double sweep), brand/ (the user's own logo, background and sounds; never built into dist/)
scripts/                     TypeScript run with `node scripts/<name>.ts`: render-stinger, shots, narrow-check, serve (headless Chrome helpers), package-release, next-version
docs/superpowers/            specs, plans and the design reference

src/
  main.tsx  App.tsx          entry + route switch (/control/, /control/scenes/<id>/, /control/alerts/, /control/commands/, /control/setup/, /scenes/<id>/, /render/stinger/)
  router/                    tiny history-based router
  state/                     store.ts (client state), useLive.ts (SSE), commandBus.ts
  usables/                   text, timer, alert, cam + registry.ts; infocard/ (the global info cards)
  scenes/                    Scene.tsx (slots -> layout) and layouts/ (one per scene)
  theme/                     tokens + type (theme.css, fonts.css), colour rules (colors.ts), the user's look (look.ts), rings, marker-note motion
  control/                   the control panel: shell/ (top bar, sidebar), screens/ (one per screen), ui/ (primitives + panel.css)
  chat/                      chat feed: reducer, hooks, the message list
  stinger/                   stinger page (/render/stinger/) and its timeline
  shared/                    small helpers
```

### Scenes, layouts and usables

A scene in `config/scenes.json` names a **layout**. The layout places the scene's **usables** (text,
timer, cam, alert) into named slots. Each layout carries its own German default copy, and
anything saved from the panel wins over it. Scenes without a `layout` get a plain centred
rendering of their usables.

| Scene | Layout | What it shows |
|---|---|---|
| `starting` | `starting` | Kicker, headline, countdown chip, marker notes, rings with the logo ring or disc |
| `intermission` | `intermission` | Main-colour ground, kicker, note on a tape strip |
| `just-chatting` | `talk` | Camera frame, name plate, live Twitch chat |
| `game` | `game` | Game tag, positionable camera frame with name plate (transparent) |
| `ending` | `ending` | Thank-you headline, marker note |
| `alert` | `alert` | Alert banner (transparent) |
| `chat` | `chat` | The live chat on its own, in a night box (transparent) |

`config/scenes.json` entries carry `name`, `url`, `layout`, `usables` and an optional
`group: "tools"` for standalone scenes (the alert); the panel's sidebar lists every scene.

### The look

- **Marker notes** write on, stay a long while, fade and write on again. Notes on one screen
  are staggered, and the arrow next to the starting countdown moves with its note.
- **Camera:** the cam usable only draws a transparent bordered frame; the camera is a native OBS
  source behind the browser source (the talk scene's night ground has a hole for it). There is no
  `getUserMedia`: OBS's browser source can't use it. `obs/` moves the OBS source to the frame instead
  (see "OBS camera placement").
- **Look:** `__global__` holds `mainColor`, `accentColor` (hex), `ground` (`dark` / `light`), `background` and `logo`. `src/theme/colors.ts` derives everything else (ink on a colour, colour as text, rings) and `useThemeVars` writes it onto `:root`, so scenes, panel and wizard follow a change live. The colour rules and their readability test are in `colors.test.ts`.
- **Fonts** are self-hosted in `public/fonts` (Unbounded, Caveat Brush, Instrument Sans, all SIL OFL 1.1, licence
  texts included), so scenes render offline.
- **Logo and background** are the user's own: `POST /api/brand/upload?kind=logo|background-image|background-video&name=<file>`
  streams the body to `public/brand/{logo,background}/` (PNG/JPG/WebP, WebM for video, checked by name and by the first
  bytes, no SVG, local machine only) and answers `{file}`; the panel stores that name in state. `/brand/logo/*` and
  `/brand/background/*` are served live from the data root, never from `dist/`: `vite.config.ts` copies only `fonts` and
  `stinger` out of `public/`, and the release allowlist lists no brand file but `public/brand/sounds`.

### Data files

- **`config/scenes.json`** and **`local/state.json`** are **re-read on every request**, so hand edits take
  effect without a restart, and a panel save will not overwrite a key you edited on disk.
  Changes to `server/` need a restart.
- **`local/state.json`** holds the last-known state per scene plus a `__global__` block (resolution,
  camera, accent, info cards, chat, Twitch alert and command settings). It is local and
  gitignored. When it is missing the server creates it from `config/state.example.json`
  (`STREAM_TOOL_STATE_EXAMPLE` overrides the path).
- **`local/secrets.json`** (gitignored) holds all secrets, encrypted with AES-256-GCM: Twitch
  client secret and tokens, OBS password, Streamlabs/StreamElements tokens. **`local/twitch.json`**
  (Client ID, login, scopes) and **`local/obs.json`** (port, source) hold only non-secret
  settings. No secret is written to `state.json`, `scenes.json`, logs, the panel or any event.

### Live update flow

1. A scene (or the panel) loads `/api/scenes` and `/api/state`, then opens a **Server-Sent
   Events** stream at `/events`. Browsers reconnect on their own.
2. The panel saves with `PATCH /api/state` (`{scene, keyPath, value, merge}`) or sends a command
   such as `infocard.show` with `POST /api/broadcast`. The countdown is not a command: `POST
   /api/timer/start` makes the server store an end time (`<scene>.timer.run`, in its own clock, see
   `GET /api/time`), and every view shows the time left against it, so a reloaded browser source or
   another panel tab agrees with the rest and nothing restarts unless someone starts it.
3. The server persists it to `state.json` and broadcasts it; open scenes update in place.

`GET /api/brand` reports where the bundled stinger lives (`{stingerPath, stingerExists,
transitionPointMs: 380, durationMs: 650}`) for the panel's Transition card.

## Third-party alerts

The alert source (`native` or `thirdparty`), the placement and the embed size are plain global state
(`alertSource`, `alertPlacement`, `alertEmbedSize`). The pasted Streamlabs or StreamElements URL is a
secret: `server/alerts/embed.ts` keeps it in the secret store (`alerts.donationUrl` for native mode,
`alerts.fullUrl` for third-party mode), accepts only `https` links on `streamlabs.com` and
`streamelements.com` (and subdomains), and exposes only booleans plus a `rev` counter in state.

The Alert-Overlay scene page (`/control/scenes/alert/`) has two cards, both fed by one `useAlertEmbed()` call in
`screens/scene/AlertSceneCard.tsx`: `screens/alerts/SourceCard.tsx` (source switch and the URL field of the current
mode only; the other slot's URL stays stored and its field shows again after a mode switch) and
`screens/alerts/PlacementCard.tsx` (the six spots and, with a URL for the current mode, the size). The placement can
also be changed on Live-Steuerung (`screens/live/AlertPositionCard.tsx`, in the top row). The cards share the labels in
`screens/alerts/placementLabels.ts`.

The Alert scene never gets the URL. Its iframe loads `/api/alerts/embed/<slot>/frame?rev=N`, a local
route (behind `originGuard`) that answers 302 to the stored URL with `Referrer-Policy: no-referrer` and
`Cache-Control: no-store`. That keeps the URL out of the browser's JSON, state, SSE and logs; it leaves
the secret store only toward the browser that renders it. `rev` changes whenever a URL changes, so an open
scene reloads the iframe. Keep it this way: never put the URL in a response body, a log line or state.

The iframe needs `referrerpolicy="no-referrer"` too. Without it Streamlabs answers a "Page not found" page.
In `thirdparty` mode the server-side alert queue emits nothing, so native alerts are off everywhere,
including the Just Chatting card. Only Streamlabs is tested; StreamElements is accepted but untested.

**Where the embedded alert sits.** The embed is not placed by moving the card but by the *shape of its frame*
(`embedBox` in `src/scenes/layouts/alertPlacement.ts`): each of the six spots has its own width (960, 1040 or 1120)
and height (540 or 600), the frame hugs the matching screen edge, and the size setting only makes the provider lay
out on a bigger frame that is drawn scaled down (so the aspect ratio stays). The Streamlabs CSS
(`screens/alerts/snippets.ts`) reads the frame's aspect ratio with six media queries (`EMBED_BANDS`, built from the
same frame constants) and anchors `#alert-text-wrap` 48 px from the matching corner or edge. A resized iframe
re-evaluates its media queries without a reload, so the spot can change live. No script runs in the provider's page
(an earlier `postMessage` variant did not take effect inside Streamlabs).

**Pasted snippets are frozen.** The CSS lives in the user's Streamlabs editor, not in this repo. Changing a frame
size or the band tolerance silently moves every alert of everyone who already pasted a snippet: treat those numbers
as a public contract, and change them only together with a note for users to paste the CSS again. The tests pin them.

**Streamlabs markup facts the CSS depends on** (taken from the editor's default Custom HTML/CSS): `#alert-box` is the
full-size container; `#alert-image-wrap` (hidden by the CSS) and `#alert-text-wrap` > `#alert-text` >
`#alert-message` / `#alert-user-message` hold the content. The editor wraps the letters of the message in boxes
(`display: inline-block`), which let a line break inside a word or number, so the CSS turns them into inline text.
The editor's Font Settings and some alert types (Bits, Raid) set fonts, colours and a centred text alignment, hence
the `!important` rules and the one alignment reset on `#alert-text`. Change them only with a render of the markup in a
browser (the tests assert the rules, not the look).

## Live chat

One read-only connection to Twitch chat (IRC over WebSocket) is fanned out over the same SSE
channel, so every open scene shows the same lines within about a second. It starts with the
server and reconnects on its own (1, 2, 4 ... up to 30 s, and when Twitch asks it to).

- Filters run on the server: hide `!commands` (default on), hide users (default `nightbot,
  streamelements, streamlabs, moobot, fossabot, sery_bot`), messages cut at 300 characters,
  max lines kept (20) and an optional lifetime.
- Moderation events (delete, timeout, ban) remove lines on screen. Chat lines are not saved;
  the server keeps the last 50 in memory so a reloaded source is not empty (`GET /api/chat`).
- Login is anonymous and read-only by default (a long-standing community convention, not in
  Twitch's official docs). To log in with a token, set `TWITCH_CHAT_TOKEN` (`chat:read`) **and**
  `TWITCH_CHAT_LOGIN` before starting the server. It is read only from the environment.
- Chat text is untrusted and only rendered as text; emote ids are checked before use in an
  image URL.

## Secrets and threat model

`secrets/` keeps all credentials in `local/secrets.json`, encrypted with AES-256-GCM. The master
key lives in the macOS login Keychain (service `stream-tool`) or, on Windows, in
`local/masterkey.dpapi` protected by DPAPI. With no key store the store is **unavailable**:
Twitch features stay off and the panel shows a message. For development only, on platforms
without a key store (not macOS or Windows), `STREAM_TOOL_INSECURE_STORE=1` keeps the master key
in plain text at `local/masterkey.insecure` (0600). `local/secrets.json` itself stays
AES-GCM encrypted, but anyone who can read `local/` can decrypt it, so the panel shows this
mode as insecure. Never use it for streaming. Old plaintext credentials are migrated once on startup.

**Threat model.** This protects against other OS users, copies of the disk or backups, and
leaks through the repo, a release zip (which never contains `local/`) or logs. It does **not**
protect against malware running as the same user, which can ask the key store for the key.
Credentials are revocable (new Twitch secret, new tokens). The OBS password only guards a
localhost connection. On macOS the master key is passed once as an argument to
`security add-generic-password` when it is first created, so it is briefly visible to other local
users via `ps` during that single call.

## Twitch connect

Server side, in `twitch/`:

| File | Job |
|---|---|
| `store.ts` | `local/twitch.json` (non-secret settings) plus secrets through the encrypted store; atomic writes |
| `tokens.ts` | Login, code exchange, silent refresh (one in flight), hourly validate, revoke |
| `eventsub.ts` | One EventSub WebSocket: subscribe, keepalive, reconnect, dedupe, revocation |
| `alertMap.ts` | EventSub event to an alert (a gift bomb becomes one alert) |
| `alerts.ts` | Alert queue and per-event settings; writes the `alert` scene slice |
| `commands.ts` | Chat commands: cooldowns, global rate cap, echo guard |
| `index.ts` | `createTwitch(...)`: routes, startup, status over SSE |

- **OAuth:** authorization-code flow with a confidential client, so refresh tokens do not
  expire. Each user registers their own Twitch app (client type Confidential) and enters its Client ID
  and Client Secret once in the setup card; there is no committed Client ID. The
  redirect URL to register is `http://localhost:4000/auth/twitch/callback`, so login
  only works against the production server on port 4000 (not under `npm run dev`). If `PORT`
  changes, register the new URL and update `redirectUri`.
- **Do not run the dev and production servers together:** both would connect, so every alert
  and command reply would happen twice.
- **Commands** are read from the chat reader, so they only run while the chat channel is the
  owner's. Replies post as the owner through the Send Chat Message API. The owner can trigger
  commands; loops are prevented by ignoring the owner's messages that equal a reply sent in the
  last minute, plus per-command cooldowns and a global cap of one reply per 2 s.
- **Route protections:** the server listens on the loopback interface only, so it is not
  reachable from other devices. As a second line, every `POST /api/twitch/*` needs
  `Content-Type: application/json` and, when an `Origin` is sent, the same origin. Saving the
  secret or Client ID, disconnecting and `/auth/twitch/*` also require `localhost` /
  `127.0.0.1` / `[::1]`, which stops DNS rebinding.
- **Alert sounds** are listed from `public/brand/sounds/` (`twitch/sounds.ts`) and served from
  that same folder at request time by the server (`server/index.ts`, compiled to `dist/server/`), so a new file needs no rebuild and works in a
  downloaded release. Only bare audio file names resolve; separators, dot segments and symlinks
  pointing elsewhere are refused. Vite serves the folder itself in dev.
- **Testing without a real event:** use the *Test* buttons in the panel's Alerts card.

## Stinger transition

`public/brand/stinger.webm` is 1920x1080, 60 fps, 1.4 s, VP9 with alpha, served at
`/brand/stinger.webm`. To regenerate it after a brand change:

```bash
npm run build                # the renderer uses the built app
npm run render:stinger       # overwrites public/brand/stinger.webm
npm run render:stinger -- --out some/other.webm   # or write elsewhere
```

It draws 84 frames of `/render/stinger/?t=<ms>` on a transparent page with headless Chrome
(`playwright-core`) and encodes them with `ffmpeg` (VP9, `yuva420p`). It needs `ffmpeg` on your
PATH and says so if it is missing; the committed file works without it. The tool targets OBS Studio only; Streamlabs Desktop has limited support.

Other scripts (run `npm run build` first): `npm run shots` renders every scene, panel screen, wizard step and the
update check against a throwaway server to `exports/shots/current/` (gitignored); `npm run shots:baseline` writes
`exports/shots/baseline/` and `npm run shots:diff` compares the two byte for byte. A refactor must not change a pixel.
`npm run narrow` visits every panel screen at 320, 480, 768 and 1024 px and fails when anything scrolls sideways or the
menu button is missing below 900 px (set `SANDBOX_PORT` when your own server is on 4000).

## Releasing

Releases are zips with a bundled Node, built by GitHub Actions
(`.github/workflows/release.yml`) for `darwin-arm64` and `win-x64`.

- **One click:** merge your PR, then GitHub > Actions > **Release** > *Run workflow* on `main`.
  Pick a **bump** (`patch`, `minor`, `major`, from the latest `vX.Y.Z` tag) or type an exact
  `version`. The workflow tests, builds, tags, packages and publishes. Bump `none` with no
  version only builds the zips as a downloadable artifact.
- **By hand:** `git tag v1.0.0 && git push origin v1.0.0` also triggers a release.
- **Locally:** `npm run build && node scripts/package-release.ts --version v1.0.0 [--targets
  darwin-arm64] [--no-runtime]`. Zips land in the gitignored `release-out/`.
- A zip is built from an **allowlist** in `scripts/package-release.ts`, so `state.json`,
  `local/`, `src/` and the rest can never ship. The bundled Node version is pinned there and
  verified against the SHA-256 list from nodejs.org.
- The version logic lives in `scripts/next-version.ts` and is unit-tested.

## OBS camera placement

`obs/client.ts` is a dependency-free obs-websocket v5 client (the global `WebSocket`, so Node 22+).
`obs/index.ts` stores port and the camera source name in `local/obs.json` (OBS is always `127.0.0.1`) and the password in the
encrypted store (never in `state.json` or SSE) and, on connect and whenever a scene's `cam.update` changes, sets the
source's transform in the OBS scene (`GetVideoSettings`, `GetSceneItemId`, `SetSceneItemTransform`).
`obs/frames.ts` holds the frame rectangles per layout; `server/obs/frames.test.ts` keeps it equal to
`gameCam.ts`. The OBS scene is the cam slice's `obsScene`, else the scene's `name` in `scenes.json`.
`POST /api/obs` has the same protections as the Twitch routes (JSON, same-origin, this computer only).
