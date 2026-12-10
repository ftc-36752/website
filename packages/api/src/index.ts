import { ORPCError, os } from "@orpc/server";

import type { Context } from "./context";
import z from "zod";

export const o = os.$context<Context>();

export const publicProcedure = o.errors({
 BAD_REQUEST: { status: 400, message: "Bad request" },
});

const requireAuth = o.middleware(async ({ context, next }) => {
  if (!context.session?.user) {
    throw new ORPCError("UNAUTHORIZED");
  }
  return next({
    context: {
      session: context.session,
    },
  });
});

export const protectedProcedure = publicProcedure.use(requireAuth);

export const numericIdArrayParam = z.preprocess((val) => {
  if (val === undefined || val === null || val === "") return undefined;
  if (Array.isArray(val)) return val.map(String).map((s) => s.trim()).filter(Boolean);
  if (typeof val === "string") {
    return val
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return val;
}, z.array(z.string().regex(/^\d+$/)).optional());
