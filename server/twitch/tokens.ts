import crypto from 'crypto';
import type { TwitchStatus } from '../../shared/types.js';
import { errorMessage } from '../errors.js';
import { redact } from '../secrets/redact.js';
import type { FetchFn, HttpInit, HttpResponse } from '../http.js';
import type { Store, StoredTwitch } from './store.js';

// Twitch's OAuth answers, as far as this code reads them. Nothing is trusted: every field is optional.
interface TokenResponse { access_token?: string; refresh_token?: string; scope?: string[] }
interface ValidateResponse { user_id?: string; login?: string; scopes?: string[] }

export type CallbackResult = { ok: true } | { ok: false; reason: 'state' | 'denied' | 'exchange' };

export interface TokenManagerOptions {
  store: Store;
  fetch?: FetchFn;
  now?: () => number;
  onStatus?: (status: TwitchStatus) => void;
  log?: (message: string) => void;
}

const ID = 'https://id.twitch.tv/oauth2';
const STATE_TTL = 10 * 60 * 1000;
const VALIDATE_EVERY = 60 * 60 * 1000;

class TokenManager {
  // assigned by the Object.assign in the constructor
  store!: Store;
  _fetch!: FetchFn;
  now!: () => number;
  onStatus!: (status: TwitchStatus) => void;
  log!: (message: string) => void;
  states: Map<string, number>;
  expired: boolean;
  failingSince: number | null;
  inflight: Promise<boolean> | null;
  timer: ReturnType<typeof setInterval> | null;
  gen: number;

  constructor({ store, fetch = globalThis.fetch, now = Date.now, onStatus = () => {}, log = console.log }: TokenManagerOptions) {
    Object.assign(this, { store, _fetch: fetch, now, onStatus, log });
    this.states = new Map();
    this.expired = false;
    this.failingSince = null;
    this.inflight = null;
    this.timer = null;
    // bumped by disconnect() and by a new login: an async refresh/validate/callback that
    // started under an older generation must not write its result (it would undo the change)
    this.gen = 0;
  }

  getStatus(): TwitchStatus {
    const s = this.store.load();
    const unavailable = this.store.secretsStatus().state === 'unavailable';
    const state = unavailable ? 'keystore'
      : (!this.store.getConfig().clientId || !s.clientSecret) ? 'setup' : !s.refreshToken ? 'disconnected' : this.expired ? 'expired' : 'connected';
    return {
      state, login: s.login || null, scopes: s.scopes || [],
      network: this.failingSince == null ? 'ok' : 'failing', networkFailingSince: this.failingSince,
    };
  }
  // error text from fetch/network can echo request bodies; never log it unredacted
  _safe(e: unknown): string {
    let s: StoredTwitch = {};
    try { s = this.store.load() || {}; } catch {}
    return redact(errorMessage(e) || 'error', [s.clientSecret, s.accessToken, s.refreshToken]);
  }
  _emit(): void { this.onStatus(this.getStatus()); }

  // all network goes through here: tracks reachability, never throws past callers that catch
  async _req(url: string, init?: HttpInit): Promise<HttpResponse> {
    try {
      const r = await this._fetch(url, init);
      if (this.failingSince != null) { this.failingSince = null; this._emit(); }
      return r;
    } catch (e) {
      if (this.failingSince == null) { this.failingSince = this.now(); this._emit(); }
      this.log(`[twitch] network error: ${this._safe(e)}`);
      throw e;
    }
  }
  _post(path: string, params: Record<string, string | undefined>): Promise<HttpResponse> {
    return this._req(`${ID}/${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params as Record<string, string>).toString(), // like before, an undefined value is sent as the text "undefined"
    });
  }

  setSecret(secret: string): void { this.store.save({ clientSecret: secret }); this._emit(); }
  setClientId(id: unknown): void { this.store.save({ clientId: String(id || '') }); this._emit(); }
  getUserId(): string | null { return this.store.load().userId || null; }
  getAccessToken(): string | null { return this.store.load().accessToken || null; }

  authorizeUrl(): { url: string; state: string } {
    const c = this.store.getConfig();
    const t = this.now();
    for (const [k, at] of this.states) if (t - at > STATE_TTL) this.states.delete(k);
    const state = crypto.randomBytes(16).toString('hex');
    this.states.set(state, t);
    const q = new URLSearchParams({
      response_type: 'code', client_id: c.clientId, redirect_uri: c.redirectUri, scope: c.scopes.join(' '), state,
    });
    return { url: `${ID}/authorize?${q}`, state };
  }

  async handleCallback({ code, state, error }: { code?: string | null; state?: string | null; error?: string | null } = {}): Promise<CallbackResult> {
    const at = state == null ? undefined : this.states.get(state); // the query values are null when absent
    if (state != null) this.states.delete(state);
    if (at == null || this.now() - at > STATE_TTL) return { ok: false, reason: 'state' };
    if (error) return { ok: false, reason: 'denied' };
    const gen = this.gen;
    const c = this.store.getConfig();
    try {
      const r = await this._post('token', {
        client_id: c.clientId, client_secret: this.store.load().clientSecret || '', code: code as string | undefined, // null is sent as the text "null", as before
        grant_type: 'authorization_code', redirect_uri: c.redirectUri,
      });
      if (!r.ok) { this.log(`[twitch] token exchange failed status=${r.status}`); return { ok: false, reason: 'exchange' }; }
      const j = (await r.json()) as TokenResponse; // Twitch's token response
      const v = await this._req(`${ID}/validate`, { headers: { Authorization: `OAuth ${j.access_token}` } });
      if (!v.ok) return { ok: false, reason: 'exchange' };
      const info = (await v.json()) as ValidateResponse; // Twitch's validate response
      if (gen !== this.gen) { this.log('[twitch] login dropped: disconnected meanwhile'); return { ok: false, reason: 'exchange' }; }
      this.gen += 1; // replaces the login: in-flight work for the old one is void
      this.expired = false;
      this.store.save({
        accessToken: j.access_token, refreshToken: j.refresh_token, userId: info.user_id,
        login: info.login, scopes: info.scopes || j.scope || [], obtainedAt: this.now(),
      });
      this.log(`[twitch] validated login=${info.login} at ${new Date(this.now()).toISOString()}`);
      this._emit();
      return { ok: true };
    } catch { return { ok: false, reason: 'exchange' }; }
  }

  refresh(): Promise<boolean> {
    if (!this.inflight) this.inflight = this._refresh().finally(() => { this.inflight = null; });
    return this.inflight;
  }
  async _refresh(): Promise<boolean> {
    const s = this.store.load();
    if (!s.refreshToken) return false;
    const gen = this.gen;
    try {
      const r = await this._post('token', {
        grant_type: 'refresh_token', refresh_token: s.refreshToken,
        client_id: this.store.getConfig().clientId, client_secret: s.clientSecret || '',
      });
      if (gen !== this.gen) return false;
      if (r.status === 400 || r.status === 401) {
        this.expired = true; this.log('[twitch] refresh rejected, reconnect needed'); this._emit(); return false;
      }
      if (!r.ok) { this.log(`[twitch] refresh failed status=${r.status}`); return false; }
      const j = (await r.json()) as TokenResponse; // Twitch's token response
      if (gen !== this.gen) return false;
      this.store.save({ accessToken: j.access_token, refreshToken: j.refresh_token || s.refreshToken, obtainedAt: this.now() });
      if (this.expired) { this.expired = false; this._emit(); }
      this.log(`[twitch] refreshed at ${new Date(this.now()).toISOString()}`);
      return true;
    } catch { return false; }
  }

  async validate(): Promise<boolean> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const tok = this.getAccessToken();
      if (!tok) return false;
      const gen = this.gen;
      let r: HttpResponse;
      try { r = await this._req(`${ID}/validate`, { headers: { Authorization: `OAuth ${tok}` } }); } catch (e) {
        this.log(`[twitch] validate failed: ${this._safe(e)}`);
        return false;
      }
      if (gen !== this.gen) return false;
      if (r.ok) {
        const j = (await r.json()) as ValidateResponse; // Twitch's validate response
        if (gen !== this.gen) return false;
        this.store.save({ userId: j.user_id, login: j.login, scopes: j.scopes || [] });
        this.log(`[twitch] validated login=${j.login} at ${new Date(this.now()).toISOString()}`);
        return true;
      }
      this.log(`[twitch] validate failed status=${r.status}`);
      if (r.status !== 401 || attempt || !(await this.refresh())) return false;
    }
    return false;
  }
  startValidationTimer(): void {
    this.stop();
    this.timer = setInterval(() => { this.validate().catch(() => {}); }, VALIDATE_EVERY);
    if (this.timer.unref) this.timer.unref();
  }
  stop(): void { if (this.timer) clearInterval(this.timer); this.timer = null; }

  // e.g. EventSub revocation: the stored tokens no longer work, the user must reconnect
  markExpired(): void {
    if (this.expired) return;
    this.expired = true;
    this._emit();
  }

  async api(url: string, init: HttpInit = {}): Promise<HttpResponse> {
    // never send "Bearer null": without an access token try a refresh, else fail like a 401
    if (!this.getAccessToken() && !(await this.refresh())) return { ok: false, status: 401, json: async () => ({}), text: async () => '' };
    const go = () => this._req(url, {
      ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${this.getAccessToken()}`, 'Client-Id': this.store.getConfig().clientId },
    });
    const r = await go();
    if (r.status !== 401 || !(await this.refresh())) return r;
    return go();
  }

  async disconnect(): Promise<void> {
    const tok = this.getAccessToken();
    this.gen += 1;
    if (tok) {
      try { await this._post('revoke', { client_id: this.store.getConfig().clientId, token: tok }); } catch {}
    }
    this.gen += 1; // also void anything that started while the revoke was in flight
    this.store.clearTokens();
    this.expired = false;
    this._emit();
  }
}

export { TokenManager };
