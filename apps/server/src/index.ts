import { OpenAPIHandler } from "@orpc/openapi/fetch";
import { OpenAPIReferencePlugin } from "@orpc/openapi/plugins";
import { onError } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { ZodToJsonSchemaConverter } from "@orpc/zod/zod4";
import { and, eq, lt } from "drizzle-orm";
import { parseOrigins } from "@ftc-36752/auth";
import { appRouter } from "@ftc-36752/api/routers/index";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { timingSafeEqual } from "node:crypto";

import { createContext } from "./context";
import { ENV } from "./env.server";
import { auth, db } from "./services";
import { people, zoneMemberships } from "@ftc-36752/db/schema/where";
import { traccarWebhookPayloadSchema } from "./traccar-webhook.schema";

const app = new Hono();

app.use(logger());
app.use(
  "/*",
  cors({
    origin: parseOrigins(ENV.CORS_ORIGINS),
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  }),
);

app.on(["POST", "GET"], "/api/auth/*", async (c) => auth.handler(c.req.raw));

export const apiHandler = new OpenAPIHandler(appRouter, {
  plugins: [
    new OpenAPIReferencePlugin({
      schemaConverters: [new ZodToJsonSchemaConverter()],
      docsPath: "/docs",
      docsConfig: {
        agent: {
          disabled: true,
        },
        mcp: {
          disabled: true,
        },
				hideClientButton: true,
        customCss: `
          .scalar-mcp-layer,
          a[href*="scalar.com"] {
            display: none !important;
          }
        `,
      },
    }),
  ],
  interceptors: [
    onError((error) => {
      console.error(error);
    }),
  ],
});

export const rpcHandler = new RPCHandler(appRouter, {
  interceptors: [
    onError((error) => {
      console.error(error);
    }),
  ],
});

app.use("/*", async (c, next) => {
  const context = await createContext({ context: c });

  const rpcResult = await rpcHandler.handle(c.req.raw, {
    prefix: "/rpc",
    context: context,
  });

  if (rpcResult.matched) {
    return c.newResponse(rpcResult.response.body, rpcResult.response);
  }

  const apiResult = await apiHandler.handle(c.req.raw, {
    prefix: "/api",
    context: context,
  });

  if (apiResult.matched) {
    return c.newResponse(apiResult.response.body, apiResult.response);
  }

  await next();
});

app.get("/", (c) => {
  return c.text("Sharktooth Robotics API");
});

app.post("/api/where/webhook", async (c) => {
  const auth = c.req.header("authorization");
  if (!isValidToken(auth, ENV.TRACCAR_WEBHOOK_SECRET)) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const rawBody = await c.req.json().catch(() => null);
  const parsed = traccarWebhookPayloadSchema.safeParse(rawBody);

  if (!parsed.success) {
    return c.json({ error: "Invalid payload", issues: parsed.error.issues }, 400);
  }

  const { event, device, geofence } = parsed.data;

  if (event.type === "geofenceEnter") {
    const eventTime = new Date(event.eventTime);
    const zoneName = geofence?.name ?? "Unknown zone";

    await db
      .insert(people)
      .values({ deviceId: device.id, personName: device.name })
      .onConflictDoUpdate({
        target: people.deviceId,
        set: { personName: device.name, updatedAt: new Date() },
      });

    await db
      .insert(zoneMemberships)
      .values({
        deviceId: device.id,
        geofenceId: event.geofenceId,
        personName: device.name,
        zoneName,
        enteredAt: eventTime,
      })
      .onConflictDoUpdate({
        target: [zoneMemberships.deviceId, zoneMemberships.geofenceId],
        set: { personName: device.name, zoneName, enteredAt: eventTime },
        setWhere: lt(zoneMemberships.enteredAt, eventTime),
      });
  } else if (event.type === "geofenceExit") {
    const eventTime = new Date(event.eventTime);

    await db
      .insert(people)
      .values({ deviceId: device.id, personName: device.name })
      .onConflictDoUpdate({
        target: people.deviceId,
        set: { personName: device.name, updatedAt: new Date() },
      });

    await db
      .delete(zoneMemberships)
      .where(
        and(
          eq(zoneMemberships.deviceId, device.id),
          eq(zoneMemberships.geofenceId, event.geofenceId),
          lt(zoneMemberships.enteredAt, eventTime),
        ),
      );
  } else if (event.type === "deviceOffline" || event.type === "deviceOnline") {
    const online = event.type === "deviceOnline";

    await db
      .insert(people)
      .values({ deviceId: device.id, personName: device.name, online })
      .onConflictDoUpdate({
        target: people.deviceId,
        set: { personName: device.name, online, updatedAt: new Date() },
      });
  }

  return c.json({ ok: true });
});

function isValidToken(header: string | undefined, expected: string): boolean {
  if (!header) return false;
  const provided = Buffer.from(header);
  const target = Buffer.from(`Bearer ${expected}`);
  return provided.length === target.length && timingSafeEqual(provided, target);
}

export default app;
