// DTD: Derp Theft Dorpu's calls to the server. Everything but /access needs
// the signed-in account to be one that may play.

import { api, derpyToken } from "../../derpland/Account";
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
  look: { skin: number; shirt: number; pants: number; hair: number; style: number; height: number; build: number };
  hello: string;
}

export const missions = () =>
  api<{ missions: Record<string, unknown>; givers: GiverDef[] }>("/dorpu/missions");
