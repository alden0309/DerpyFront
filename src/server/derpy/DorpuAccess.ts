// DTD: who may play Derp Theft Dorpu. For now only the owner: the account
// carrying the owner mark (based_access given once, by account id, under
// the owner's name: OWNER_SQL, the same check the admin page makes). It
// never moves with a rename, and nobody gains it by renaming to the
// owner's name. Mr. Based given to anyone else doesn't make them a player
// here. Everyone else gets Coming Soon.

import type pg from "pg";
import { OWNER_SQL, SUSPENDED_SQL } from "./admin/AdminSql";
import { accountForToken } from "./DerpyAuth";
import { db } from "./DerpyDb";

type Queryable = Pick<pg.Pool | pg.PoolClient, "query">;

/** Whether this account may play Derp Theft Dorpu. */
export async function hasDorpuAccess(
  q: Queryable,
  accountId: number,
): Promise<boolean> {
  const r = await q.query(
    `SELECT 1 FROM derpy_accounts a
     WHERE a.id = $1 AND ${OWNER_SQL("a")} AND NOT ${SUSPENDED_SQL("a")}`,
    [accountId],
  );
  return (r.rowCount ?? 0) > 0;
}

export async function canPlayDorpu(
  account: { id: number } | null,
): Promise<boolean> {
  return account !== null && hasDorpuAccess(await db(), account.id);
}

/** For the rooms' socket: who a token belongs to, if they may play. */
export async function dorpuAuth(
  token: string,
): Promise<{ id: number; name: string } | "coming_soon" | null> {
  const found = token ? await accountForToken(token) : null;
  if (!found) return null;
  if (!(await canPlayDorpu(found.account))) return "coming_soon";
  return { id: found.account.id, name: found.account.username };
}
