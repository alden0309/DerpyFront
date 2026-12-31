// DTD: Derp Theft Dorpu's calls to the server. Everything but /access needs
// the signed-in account to be one that may play.

import { api, derpyToken } from "../../derpland/Account";
import type { CourseDef, GolfMode } from "../engine/Golf";
import type { SaveData } from "../engine/Save";
import type { WorldData } from "../engine/WorldData";

export interface Access {
  signedIn: boolean;
  play: boolean;
}

export async function access(): Promise<Access> {
  try {
    return await api<Access>("/dorpu/access");
  } catch {
    return { signedIn: derpyToken() !== null, play: false };
  }
}

export const world = () => api<WorldData>("/dorpu/world");

export interface GiverDef {
  id: string;
  name: string;
  short: string;
  at: { poi: string; dx?: number; dy?: number };
  look: {
    skin: number;
    shirt: number;
    pants: number;
    hair: number;
    style: number;
    height: number;
    build: number;
  };
  hello: string;
  /** Only a look (someone a quest brings along, Doris say): stands nowhere, gives nothing. */
  extra?: boolean;
}

export const missions = () =>
  api<{ missions: Record<string, unknown>; givers: GiverDef[] }>(
    "/dorpu/missions",
  );

// Bongo River Golf: the course, the best-score board, a finished round.
export const golfCourse = () => api<CourseDef>("/dorpu/golf");

export interface GolfBoard {
  board: { name: string; strokes: number; mode: string; at: string }[];
  best: number | null;
}

export const golfBoard = () => api<GolfBoard>("/dorpu/golf/board");

export const golfScore = (strokes: number, mode: GolfMode) =>
  api<{ best: number }>("/dorpu/golf/score", {
    method: "POST",
    body: JSON.stringify({ strokes, holes: 18, mode }),
  });

// The player's money and finished quests, kept by account.
export const getSave = () => api<{ save: SaveData | null }>("/dorpu/save");

export const putSave = (save: SaveData, keepalive = false) =>
  api<{ save: SaveData; ok: boolean }>("/dorpu/save", {
    method: "PUT",
    body: JSON.stringify(save),
    keepalive,
  });
