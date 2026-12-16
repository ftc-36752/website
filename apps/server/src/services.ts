import { createAuth } from "@ftc-36752/auth";
import { createDb } from "@ftc-36752/db";

import { ENV } from "./env.server";

export const db = createDb(ENV);
export const auth = createAuth(ENV, db);
