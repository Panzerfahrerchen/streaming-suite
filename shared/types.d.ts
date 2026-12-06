// The contract between the server (server/) and the browser (src/): what travels as JSON over
// HTTP and SSE, and what lives in state.json and config/scenes.json. Types only, no runtime code.
//
// These describe what the code does today. Where the data is looser than it should be (sparse
// stored values, legacy shapes, values that can be a string or a number) the type is loose too and
// says so with a `loose:` comment. Tightening any of those is a behavior change and not part of
// adding the types.

// ---------------------------------------------------------------------------------------------
// state.json  (GET /api/state returns the whole tree)
// ---------------------------------------------------------------------------------------------

// loose: the panel always writes all three, but readers fall back per field, so an older or
// hand-edited state.json may lack some.
export interface Resolution {
  label: string; // '720p' | '1080p' | '1440p' from the panel; loose: any string is stored as is
  width: number;
  height: number;
}

export type GroundKey = 'dark' | 'light';

// Scene background (one setting for every opaque scene). `file` is a name inside public/brand/background/
// (image: png/jpg/webp, video: webm); `veil` is 0..80 (percent of the ground colour laid over it).
export type BackgroundKind = 'color' | 'diagonal' | 'grid' | 'image' | 'video';
export interface BackgroundSetting {
  kind: BackgroundKind | string; // loose: an unknown kind shows the plain colour
  file?: string;
  veil?: number;
}

// The optional logo: a file name inside public/brand/logo/ (png/jpg/webp).
export interface LogoSetting { file: string }

export interface ChatSettings {
  channel: string;
  maxMessages: number; // the client clamps 1..30
  lifetimeSeconds: number; // 0 = keep
  maxLength: number; // the client enforces >= 20, the server does not
  hideCommands: boolean;
  hiddenUsers: string | string[]; // loose: the panel writes a comma string, older state may hold an array
}

export interface InfoCard {
  command: string;
  title: string; // a card with an empty title is skipped
  sub: string;
  note: string;
}

export interface InfoCardConfig {
  cards: InfoCard[]; // loose: readers tolerate partial cards (a missing title just skips the card)
  showSeconds: number; // loose: numeric strings are accepted by the deck scheduler
  gapSeconds: number;
}

export type AlertKind = 'follow' | 'sub' | 'resub' | 'giftbomb' | 'gift' | 'cheer' | 'raid';

export interface AlertConfig {
  enabled: boolean;
  label: string; // German copy with {n} {tier} {recipient} {message} placeholders
  extra: string;
  note: string;
  sound: string; // file name in public/brand/sounds, '' = none
  volume: number; // 0..1
}

// Third-party alerts (Streamlabs / StreamElements alert box embedded in the alert scene).
export type AlertSource = 'native' | 'thirdparty';
export type AlertPlacement = 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-center' | 'bottom-right';
export type EmbedSize = 100 | 75 | 50;
// 'donation': a donation-only widget URL, used next to the native alerts. 'full': the full alert box, used in
// third-party mode. Only one of them is rendered at a time, so donations never show twice.
export type EmbedSlot = 'donation' | 'full';
// Which URLs are stored (the URLs themselves are secrets and never part of the state). `rev` bumps on every
// change so an open scene reloads its iframe.
export interface AlertEmbedFlags {
  donation: boolean;
  full: boolean;
  rev: number;
}

export interface CommandConfig {
  trigger: string;
  reply: string;
  cooldownSeconds: number;
  enabled: boolean;
}

export interface SetupRecord {
  started?: boolean;
  completed?: boolean;
  lastVersion?: string;
}

// Every key is optional: a fresh state.json only seeds `resolution`, and every reader merges its
// defaults at read time.
export interface Global {
  resolution?: Resolution;
  mainColor?: string; // loose: '#RRGGBB', anything else shows the default (Messing)
  accentColor?: string; // loose: '#RRGGBB', anything else shows the default (Eis)
  ground?: GroundKey | string; // loose: anything but 'light' is dark
  background?: Partial<BackgroundSetting>;
  logo?: Partial<LogoSetting> | null;
  snippetCopied?: string; // what the third-party alert CSS was last copied from (colours, ground, fonts); a different value means the pasted CSS is out of date
  chat?: Partial<ChatSettings>;
  infocard?: Partial<InfoCardConfig>;
  twitchAlerts?: Partial<Record<AlertKind, Partial<AlertConfig>>>;
  twitchCommands?: Partial<CommandConfig>[]; // a stored array replaces the defaults entirely
  setup?: SetupRecord;
  alertSource?: AlertSource | string; // loose: absent or unknown = 'native'
  alertPlacement?: AlertPlacement | string; // loose: absent or unknown = 'top-left'
  alertEmbedSize?: EmbedSize | number; // loose: absent or any other value = 100
  alertEmbed?: Partial<AlertEmbedFlags>;
}

export type CamPosition =
  | 'fullscreen'
  | 'top-left' | 'top-right'
  | 'middle-left' | 'middle-right'
  | 'bottom-left' | 'bottom-right';

export interface TextSlice {
  headline?: string;
  subtext?: string; // read by the legacy scene render only
  kicker?: string;
  note?: string;
  visible?: boolean; // legacy scene render only
  footerLeft?: string; // Starting / Ending footer, left; undefined = twitch.tv/<channel>
  footerRight?: string; // Starting / Ending footer, right; undefined = !discord · !socials
  slot?: string; // Intermission text under the headline; undefined = !discord
}

// One countdown run. The server writes it when a countdown is started, with an absolute end time in its
// own clock, so every view (scene, panel, a reloaded browser source) derives the same remaining time.
export interface TimerRun {
  endsAt: number; // epoch ms, server clock
  seconds: number; // the duration of this run
}

export interface TimerConfig {
  mode?: 'countdown' | 'countup'; // stored but ignored: the timer is always a countdown
  seconds?: number; // loose: a form can store a string or NaN
  note?: string;
  doneText?: string;
  doneNote?: string;
}

export interface CamUpdate {
  position?: CamPosition | string; // loose: unknown positions fall back to bottom-left on the server
  shape?: string; // legacy scene render only
  obsScene?: string; // OBS scene to move the camera in; defaults to the scene's name
}

// The slice the server writes for each Twitch alert (and again with visible:false when it ends).
// The example state and a manual panel test carry fewer fields, hence the optional ones.
export interface AlertUpdate {
  visible?: boolean;
  headline?: string; // the viewer's name
  subtext?: string; // the alert label
  extra?: string;
  note?: string;
  sound?: string;
  volume?: number;
  ttlMs?: number;
  id?: number | string; // server: counter that restarts at 0; panel test: 'manual-<ms>'
  at?: number; // epoch ms
}

// Slices as the server stores them: the keyPath 'cam.update' is split on dots, so the file holds
// { cam: { update: {...} } }. config/state.example.json seeds the flat form ('cam.update': {...}),
// which the client also reads but the OBS code does not.
export interface SceneSlices {
  text?: TextSlice;
  // `run` is the countdown (none until the first start); `reset` is a leftover of the old one-shot
  // timer.reset command that older state.json files may hold. Nothing reads it any more.
  timer?: { config?: TimerConfig; run?: TimerRun; reset?: unknown };
  // POST /api/broadcast persists every command as `<scene>.<event path>`, so infocard.show also ends
  // up in state.json. Nothing reads it back.
  infocard?: { show?: { index: number } };
  cam?: { update?: CamUpdate };
  alert?: { update?: AlertUpdate };
  'timer.config'?: TimerConfig;
  'cam.update'?: CamUpdate;
  'alert.update'?: AlertUpdate;
}

// '__global__' is Global, every other key is a scene id holding SceneSlices. Readers narrow by key.
export interface StateTree {
  __global__?: Global;
  [sceneId: string]: SceneSlices | Global | undefined;
}

// ---------------------------------------------------------------------------------------------
// config/scenes.json  (GET /api/scenes)
// ---------------------------------------------------------------------------------------------

export type LayoutName = 'starting' | 'intermission' | 'ending' | 'talk' | 'game' | 'alert' | 'chat';
export type UsableName = 'text' | 'timer' | 'cam' | 'alert';

// Per-instance config is every key except `usable` and `optional`; it wins over the stored slice.
export interface UsableEntry {
  usable: UsableName;
  optional?: boolean; // hidden unless its merged slice has a non-empty value
  [instanceKey: string]: unknown;
}

export interface SceneEntry {
  name: string;
  group?: string; // 'tools' for the alert scene
  layout?: LayoutName | string; // loose: an unknown layout falls back to a centred stack
  url: string;
  theme?: { bg?: string; fg?: string };
  usables: (UsableName | UsableEntry)[]; // a bare string is accepted
}

export type ScenesConfig = Record<string, SceneEntry>;

// ---------------------------------------------------------------------------------------------
// Server-Sent Events  (/events). Every message is `data: <json>`, none has a named event type.
// ---------------------------------------------------------------------------------------------

// From PATCH/POST /api/state, setup and Twitch alerts. Persisted. `event` equals `keyPath`.
export interface StateMessage {
  scene: string | number; // loose: the request only checks that it is not undefined
  event: string;
  keyPath: string;
  value: unknown;
  merge: boolean; // only the browser store honours it; the server always replaces the leaf
}

// No keyPath. From emitEvent (chat, twitch, obs: SSE only, not persisted) and from POST /api/broadcast
// (timer.reset, infocard.show: sent over SSE and ALSO persisted into state.json, see SceneSlices).
export interface CommandMessage {
  scene: string; // loose: the server only checks that it is truthy
  event: string;
  value?: unknown;
}

export type SseMessage = StateMessage | CommandMessage;

export interface ChatPartText { type: 'text'; text: string }
export interface ChatPartEmote { type: 'emote'; id: string; alt: string }
export type ChatPart = ChatPartText | ChatPartEmote;

export type ChatRole = 'broadcaster' | 'moderator' | 'vip' | 'subscriber';

export interface ChatMessage {
  id: string; // '' when Twitch sent no id tag
  user: string; // lowercase login
  displayName: string;
  color: string; // '' if none; not rendered
  roles: ChatRole[];
  subMonths: number; // 0 = not a subscriber, else 1, 3, 6 or 12
  parts: ChatPart[];
  text: string;
  action: boolean; // /me
  leaving?: boolean; // browser only: set while a line fades out
}

export interface ChatStatus {
  state: 'offline' | 'reconnecting' | 'connected';
  mode: 'anonymous' | 'token';
  channel: string; // absent from the chat.status SSE payload; the browser merges it into the last status
}

export interface TwitchStatus {
  state: 'keystore' | 'setup' | 'disconnected' | 'expired' | 'connected';
  login: string | null;
  scopes: string[];
  network: 'ok' | 'failing';
  networkFailingSince: number | null;
}

export interface EventSubStatus {
  state: 'off' | 'connecting' | 'reconnecting' | 'connected'; // 'connecting' on the first start, 'reconnecting' after
  since: number;
  lastEventAt: number | null;
}

// Events on scene '__global__' (emitted by the server, no keyPath).
export type GlobalEvent =
  | { event: 'chat.message'; value: ChatMessage }
  | { event: 'chat.delete'; value: { id: string } }
  | { event: 'chat.clearUser'; value: { user: string } }
  | { event: 'chat.clearAll'; value: Record<string, never> }
  | { event: 'chat.status'; value: Pick<ChatStatus, 'state' | 'mode'> }
  | { event: 'twitch.status'; value: { status: TwitchStatus; eventsub: EventSubStatus } }
  | { event: 'twitch.title'; value: { title: string } }
  | { event: 'obs.status'; value: { state: ObsState; error: string | null } }; // nothing in the browser listens

// Commands the panel sends to a scene through POST /api/broadcast.
export type SceneCommand =
  | { event: 'infocard.show'; value: { index: number } };

// ---------------------------------------------------------------------------------------------
// REST bodies
// ---------------------------------------------------------------------------------------------

export interface ApiError { error: string } // 400 / 403 / 415 / 500 / 503. Static 404 and 416 are plain text.
export interface ApiOk { ok: true }

// PATCH or POST /api/state
export interface StatePatchRequest {
  scene: string | number;
  keyPath: string;
  value: unknown;
  merge?: boolean;
}

// POST /api/broadcast (keyPath is accepted and ignored)
export interface BroadcastRequest {
  scene: string; // loose: any truthy value is accepted and echoed
  event: string;
  payload?: unknown;
}

// POST /api/timer/start: (re)starts a scene's countdown with this duration. Response: { ok: true, run }.
export interface TimerStartRequest {
  scene: string;
  seconds: number; // finite, greater than 0, at most 86400
}

// GET /api/time: the server's clock, so a client can correct for a different clock when it counts down.
export interface ServerTime {
  now: number; // epoch ms
}

// GET /api/brand
export interface BrandInfo {
  stingerPath: string; // absolute path on the server's disk
  stingerExists: boolean;
  transitionPointMs: number; // 380
  durationMs: number; // 650
}

// GET /api/chat
export interface ChatSnapshot {
  status: ChatStatus;
  messages: ChatMessage[]; // history, at most 50
}

// ---- Twitch ----

// A Twitch stream category as the picker lists it (GET /api/twitch/categories).
export interface TwitchCategory { id: string; name: string }

export interface TwitchInfo {
  status: TwitchStatus;
  eventsub: EventSubStatus;
  config: { clientId: string; redirectUri: string; scopes: string[] }; // clientId is '' until entered
  hasSecret: boolean;
  secrets: SecretsInfo;
  defaults: { alerts: Record<AlertKind, AlertConfig>; commands: CommandConfig[] };
}

export interface SecretsInfo {
  state: 'ready' | 'unavailable' | 'insecure'; // 'insecure' = plaintext dev key file (STREAM_TOOL_INSECURE_STORE=1)
  backend: string; // keychain | dpapi | insecure | fake | unavailable. The server's `reason` is never sent.
}

export interface TwitchSecretRequest { secret: string }
export interface TwitchClientIdRequest { clientId: string }
export interface TwitchTestAlertRequest { kind: AlertKind }
export type TwitchSounds = string[]; // GET /api/twitch/sounds, sorted file names

// ---- Third-party alert embed ----

export interface EmbedSlotInfo { set: boolean; host: string | null } // host: the URL's hostname, never the URL

// GET /api/alerts/embed
export interface AlertEmbedInfo {
  donation: EmbedSlotInfo;
  full: EmbedSlotInfo;
  secrets: SecretsInfo;
}

// POST /api/alerts/embed and POST /api/alerts/embed/remove. Response: ApiOk. The URL is write-only.
export interface AlertEmbedSaveRequest { slot: EmbedSlot; url: string }
export interface AlertEmbedRemoveRequest { slot: EmbedSlot }

// ---- OBS ----

export type ObsState = 'offline' | 'connecting' | 'connected' | 'error';

// loose: POST /api/obs always stores a number, but a hand-edited local/obs.json could hold a string.
// host is always 127.0.0.1 (OBS runs on the same computer); it is only reported, never accepted.
export interface ObsSettings {
  host: string;
  port: number;
  source: string;
}

// GET /api/obs. The SSE obs.status event and the panel's initial value carry only state and error,
// so the other three are optional for anything that merges the two.
export interface ObsStatus {
  state: ObsState;
  error: string | null; // free text: an OBS or WebSocket error, not a closed set
  config?: ObsSettings;
  hasPassword?: boolean; // the password itself is never sent
  secrets?: SecretsInfo;
}

// POST /api/obs. An empty or missing password keeps the stored one. Response: ApiOk.
export interface ObsSaveRequest {
  port: number | string; // loose: the server runs Number() on it
  source: string;
  password?: string;
}

// POST /api/obs/test. A completed test is a 200 with ok true or false; a bad body or a missing
// password is a 400 ApiError, an internal failure a 500.
export interface ObsTestRequest {
  port: number | string;
  source?: string | null;
  password?: string;
}
export interface ObsTestResponse {
  ok: boolean;
  cameraFound: boolean | null; // null when the test failed or no source was given
  error?: string;
}

// POST /api/obs/apply
export interface ObsApplyResponse {
  results: { scene: string; ok: boolean; skipped?: true; error?: string }[];
}

// ---- Setup and update check ----

// GET /api/setup, and the response of POST /api/setup
export interface SetupSnapshot {
  completed: boolean;
  started: boolean;
  lastVersion: string | null; // null until first set; `lastVersion !== version` triggers the update check
  version: string;
  configured: boolean;
}

export type SetupPostRequest = SetupRecord;

export type CheckStatus = 'ok' | 'problem' | 'neutral';

// GET /api/setup/check. Problems are reported inside a 200 body; only a failure of the check
// itself is a 500 ApiError.
export interface SetupCheckResult {
  twitch:
    | { status: 'ok'; code: 'login'; login: string | null }
    | { status: 'ok'; code: 'anonymous'; channel: string }
    | { status: 'problem'; code: 'none' | 'keystore' | 'expired' | 'network' | 'invalid' | 'timeout' };
  obs: {
    status: 'ok' | 'problem';
    host?: string; // absent when the check timed out or threw
    port?: number;
    error?: string; // loose: free text, or 'timeout' / 'OBS check failed'; may be missing on a problem
  };
  camera: {
    status: CheckStatus;
    code?: 'no-source' | 'not-found' | 'obs-unreachable';
    source?: string; // sometimes absent on 'obs-unreachable'
  };
}
