// DTD: keeping the player's money and finished quests. The server has the
// real copy (by account); this browser keeps one as a cache, so a save that
// couldn't reach the server goes up next time. Changes go up a few seconds
// after they happen (a finished quest at once), and when the page closes.

import { mergeSaves, SaveSchema, type SaveData } from "../../engine/Save";
import * as Api from "../Api";

const CACHE_KEY = "dorpu_save_v1";
/** Where finished quests were kept before the server had them. */
const OLD_DONE_KEY = "dorpu_quests_done_v1";
const DEBOUNCE = 4;
const RETRY = 15;

function readCache(): SaveData | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const p = SaveSchema.safeParse(JSON.parse(raw));
      if (p.success) return p.data;
    }
    const old = localStorage.getItem(OLD_DONE_KEY);
    const done = old ? (JSON.parse(old) as unknown) : null;
    if (Array.isArray(done)) {
      const p = SaveSchema.safeParse({
        money: 500,
        done: done.filter((x) => typeof x === "string"),
        rev: 0,
      });
      if (p.success) return p.data;
    }
  } catch {
    // no storage here (a private window): the server's copy is enough
  }
  return null;
}

function writeCache(s: SaveData): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(s));
  } catch {
    // the server has it
  }
}

export class SaveSync {
  /** Seconds until the next send (negative: nothing waiting). */
  private wait = -1;
  private sending = false;
  /** Whether the server has heard about everything. */
  synced = false;
  /** Told when a newer save from elsewhere replaces what the game has. */
  onExternal: ((s: SaveData) => void) | null = null;

  private constructor(public data: SaveData) {}

  /** The browser's copy and the server's, merged; the result sent up if it's news. */
  static async open(): Promise<SaveSync> {
    const local = readCache();
    let server: SaveData | null = null;
    let reached = true;
    try {
      server = (await Api.getSave()).save;
    } catch {
      reached = false;
    }
    if (!reached) {
      // offline: play on the cache, send it when the server's back
      const s = new SaveSync(local ?? { money: 500, done: [], rev: 0 });
      s.wait = RETRY;
      return s;
    }
    const { save, push } = mergeSaves(local, server);
    const s = new SaveSync(save);
    writeCache(save);
    s.synced = !push;
    if (push) await s.send();
    return s;
  }

  /** The game's money now, and (when a quest's just been finished) the quests done. */
  update(money: number, done: string[] | null, now = false): void {
    const m = Math.max(0, Math.round(money));
    const changedDone =
      done !== null &&
      (done.length !== this.data.done.length ||
        done.some((d) => !this.data.done.includes(d)));
    if (m === this.data.money && !changedDone) return;
    this.data = {
      money: m,
      done: changedDone
        ? [...new Set([...this.data.done, ...done!])].sort()
        : this.data.done,
      rev: this.data.rev + 1,
    };
    writeCache(this.data);
    this.synced = false;
    if (now) {
      this.wait = -1;
      void this.send();
    } else if (this.wait < 0) this.wait = DEBOUNCE;
  }

  tick(dt: number): void {
    if (this.wait < 0) return;
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = -1;
      void this.send();
    }
  }

  /** Sends what's changed (with `keepalive` as the page closes). */
  async send(keepalive = false): Promise<void> {
    if (this.synced || (this.sending && !keepalive)) return;
    this.sending = true;
    const sent = this.data;
    try {
      const r = await Api.putSave(sent, keepalive);
      if (r.ok) {
        // anything that changed while it was on its way goes next time
        if (this.data === sent) this.synced = true;
      } else {
        // another tab (or device) saved something newer: take it, keeping
        // whatever we've finished
        const { save, push } = mergeSaves(this.data, r.save);
        this.data = save;
        writeCache(save);
        this.synced = !push;
        if (push) this.wait = 1;
        this.onExternal?.(save);
      }
    } catch {
      // offline, or the server's restarting: try again in a bit
      if (!keepalive) this.wait = RETRY;
    } finally {
      this.sending = false;
    }
  }
}
