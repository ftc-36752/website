import type { Session } from "@ftc-36752/auth";
import type { Database } from "@ftc-36752/db";

export type Context = {
  session: Session | null;
  db: Database;
};
