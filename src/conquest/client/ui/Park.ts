// PEOPLE (r27): a window set aside. Opening someone's page from inside a
// window (a letter, a scene, the family tree, a table) sets the window
// aside; a button in the drawer's bar goes back to it, while it's still
// there to go back to (a letter answered meanwhile isn't).

import type { Life } from "../../engine/Types";
import type { Modal } from "./Context";

/** What to call a window set aside, on the button back to it. */
const PARKED: Partial<Record<Modal["k"], string>> = {
  event: "the scene",
  interact: "the scene",
  outcome: "the scene",
  battle: "the battle",
  end: "the story's end",
  tree: "the family tree",
  dynasty: "the dynasty",
  write: "your letter",
  host: "the gathering",
  school: "the schooling",
  indenture: "the indenture",
  articles: "the articles",
  dice: "the dice table",
  cards: "the card table",
  startbiz: "the new business",
  intrigue: "the scheme",
  bond: "the bond",
  trade: "the market",
  finder: "I want to…",
  guide: "the guide",
};

export function parkedName(m: Modal): string {
  return PARKED[m.k] ?? "the window";
}

/** Whether a window set aside can still be gone back to. */
export function canUnpark(m: Modal | null, life: Life | null): m is Modal {
  if (!m) return false;
  if (m.k === "event") return !!life?.events.some((e) => e.id === m.id);
  return true;
}
