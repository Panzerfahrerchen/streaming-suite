import type { AlertConfig, AlertKind } from '../../shared/types.js';
import { errorMessage } from '../errors.js';
import { createMapper, DEFAULT_COPY, type MappedAlert, type Mapper } from './alertMap.js';

// A mapped alert plus the sound settings it was queued with.
export type QueuedAlert = MappedAlert & { sound: string; volume: number };

const KINDS = Object.keys(DEFAULT_COPY) as AlertKind[]; // Object.keys loses the key type
const MAX_PENDING = 20;
const ANIM_MS = 450;

const base = (k: AlertKind): AlertConfig => ({ enabled: true, ...DEFAULT_COPY[k], sound: '', volume: 0.8 });
const DEFAULT_ALERTS = Object.fromEntries(KINDS.map((k) => [k, base(k)])) as Record<AlertKind, AlertConfig>; // fromEntries loses the key type; every kind is present

function resolveAlerts(raw: unknown): Record<AlertKind, AlertConfig> {
  const r: Record<string, unknown> = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return Object.fromEntries(KINDS.map((k) => {
    const stored = r[k];
    const v = stored && typeof stored === 'object' ? (stored as Partial<AlertConfig>) : {}; // user-edited, merged over the defaults
    return [k, { ...base(k), ...v }];
  })) as Record<AlertKind, AlertConfig>; // fromEntries loses the key type; every kind is present
}

type Sample = [string | null, object];
const SAMPLES: Record<AlertKind, Sample> = {
  follow:   ['channel.follow', { user_name: 'TestViewer' }],
  sub:      [null, { notice_type: 'sub', chatter_user_name: 'TestViewer', sub: { sub_tier: '1000' } }],
  resub:    [null, { notice_type: 'resub', chatter_user_name: 'TestViewer', resub: { cumulative_months: 6, sub_tier: '1000' }, message: { text: 'Test-Nachricht' } }],
  giftbomb: [null, { notice_type: 'community_sub_gift', chatter_user_name: 'TestViewer', community_sub_gift: { id: 'test-bomb', total: 5 } }],
  gift:     [null, { notice_type: 'sub_gift', chatter_user_name: 'TestViewer', sub_gift: { recipient_user_name: 'TestEmpfaenger' } }],
  cheer:    ['channel.cheer', { user_name: 'TestViewer', bits: 100, message: 'Test-Nachricht' }],
  raid:     ['channel.raid', { from_broadcaster_user_name: 'TestViewer', viewers: 42 }],
};

export interface AlertQueueOptions {
  getSettings: () => unknown;
  emit: (alert: QueuedAlert) => void;
  hide?: (alert: QueuedAlert) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  ttlMs?: number;
  gapMs?: number;
  graceMs?: number;
  // true while another source owns alerts: nothing is emitted or queued, test alerts included
  suppressed?: () => boolean;
}

class AlertQueue {
  // assigned by the Object.assign in the constructor
  getSettings!: () => unknown;
  emitFn!: (alert: QueuedAlert) => void;
  hideFn!: (alert: QueuedAlert) => void;
  setTimer!: (fn: () => void, ms: number) => unknown;
  ttlMs!: number;
  gapMs!: number;
  graceMs!: number;
  suppressed!: () => boolean;
  mapper: Mapper;
  pending: QueuedAlert[];
  busy: boolean;

  // `hide(alert)` runs when the alert's slot ends, so the persisted slice does not stay
  // visible (a reloading browser source would replay it, sound included)
  constructor({ getSettings, emit, hide = () => {}, setTimer = setTimeout, ttlMs = 6000, gapMs = 800, graceMs = 1500, suppressed = () => false }: AlertQueueOptions) {
    Object.assign(this, { getSettings, emitFn: emit, hideFn: hide, setTimer, ttlMs, gapMs, graceMs, suppressed });
    this.mapper = createMapper({ copy: () => this.settings() });
    this.pending = [];
    this.busy = false;
  }

  settings(): Record<AlertKind, AlertConfig> { return resolveAlerts(this.getSettings()); }

  push(type: string, event: unknown): void {
    if (type === 'channel.chat.notification' && typeof event === 'object' && event !== null && (event as { notice_type?: unknown }).notice_type === 'sub_gift') {
      this.setTimer(() => this.enqueue(this.mapper.map(type, event), true), this.graceMs);
    } else {
      this.enqueue(this.mapper.map(type, event), true);
    }
  }

  pushTest(kind: string): void {
    const s = (SAMPLES as Partial<Record<string, Sample>>)[kind]; // kind comes from the request body, so it may be anything
    if (!s) return;
    this.enqueue(this.mapper.map(s[0] || 'channel.chat.notification', s[1]), false);
  }

  enqueue(alert: MappedAlert | null, checkEnabled: boolean): void {
    if (!alert || this.suppressed()) return;
    const cfg = this.settings()[alert.kind];
    if (checkEnabled && !cfg.enabled) return;
    this.pending.push({ ...alert, sound: cfg.sound, volume: cfg.volume });
    while (this.pending.length > MAX_PENDING) this.pending.shift();
    this.drain();
  }

  drain(): void {
    if (this.suppressed()) { this.pending = []; return; } // source flipped to third-party: stay silent
    if (this.busy || !this.pending.length) return;
    this.busy = true;
    const alert = this.pending.shift() as QueuedAlert; // pending is non-empty here
    try { this.emitFn(alert); } catch (e) { console.error('[alerts] emit failed:', errorMessage(e)); }
    this.setTimer(() => {
      try { this.hideFn(alert); } catch (e) { console.error('[alerts] hide failed:', errorMessage(e)); }
      this.busy = false;
      this.drain();
    }, this.ttlMs + ANIM_MS + this.gapMs);
  }

  size(): number { return this.pending.length; }
}

export { AlertQueue, DEFAULT_ALERTS, resolveAlerts };
