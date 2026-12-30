// DTD: the player's settings, kept in this browser.

export interface Settings {
  /** Blood on hits and where people fell (on by default). */
  blood: boolean;
  sensitivity: number;
  invertY: boolean;
  /** "high": shadows and full resolution; "low": neither. */
  quality: "high" | "low";
  volume: number;
}

const KEY = "dorpu_settings";

export const DEFAULT_SETTINGS: Settings = {
  blood: true,
  sensitivity: 1,
  invertY: false,
  quality: "high",
  volume: 0.7,
};

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw)
      return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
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
