// DTD: the player's settings, kept in this browser.

import type { Quality } from "./game/Graphics";

export interface Settings {
  /** Blood on hits and where people fell (on by default). */
  blood: boolean;
  sensitivity: number;
  invertY: boolean;
  /** Graphics: Auto (by the graphics card), Low, Medium or High. */
  quality: Quality;
  volume: number;
}

const KEY = "dorpu_settings";

export const DEFAULT_SETTINGS: Settings = {
  blood: true,
  sensitivity: 1,
  invertY: false,
  quality: "auto",
  volume: 0.7,
};

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = {
        ...DEFAULT_SETTINGS,
        ...(JSON.parse(raw) as Partial<Settings>),
      };
      if (!["auto", "low", "medium", "high"].includes(s.quality))
        s.quality = "auto";
      return s;
    }
  } catch {
    // private window, blocked storage: the defaults
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // not kept, that's all
  }
}
