import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { timingSafeEqual } from "node:crypto";

import {
  enterZone,
  exitZone,
  listLocations,
  upsertUser,
} from "@ftc-36752/api/routers/where/service";
import { serializeLocations } from "@ftc-36752/api/routers/where/serializer";
import {
  traccarEventWebhookSchema,
  traccarPositionWebhookSchema,
} from "@ftc-36752/api/routers/where/traccar.schema";

import { ENV } from "../env.server";
import { db } from "../services";

export const whereRoutes = new Hono();

const sseClients = new Set<(data: string) => void>();

async function broadcastLocations() {
  if (sseClients.size === 0) return;
  const data = serializeLocations(await listLocations(db));
  for (const send of sseClients) send(data);
}

whereRoutes.get("/stream", (c) =>
  streamSSE(c, async (stream) => {
    const send = (data: string) => {
      stream.writeSSE({ event: "locations", data }).catch(() => {});
    };
    sseClients.add(send);
    stream.onAbort(() => {
      sseClients.delete(send);
    });

    // initial snapshot
    await stream.writeSSE({ event: "locations", data: serializeLocations(await listLocations(db)) });

    while (!stream.aborted) {
      await stream.sleep(60_000);
      if (stream.aborted) break;
      await stream.writeSSE({ event: "ping", data: "" }).catch(() => {});
    }
  }),
);

whereRoutes.post("/webhook/event", async (c) => {
  const auth = c.req.header("authorization");
  if (!isValidToken(auth, ENV.TRACCAR_WEBHOOK_SECRET)) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const rawBody = await c.req.json().catch(() => null);
  const parsed = traccarEventWebhookSchema.safeParse(rawBody);

  if (!parsed.success) {
    return c.json({ error: "Invalid payload", issues: parsed.error.issues }, 400);
  }

  const { event, device, geofence } = parsed.data;
  const eventTime = new Date(event.eventTime);

  if (event.type === "geofenceEnter") {
    await enterZone(db, device, event.geofenceId, geofence, eventTime);
  } else if (event.type === "geofenceExit") {
    await exitZone(db, device, event.geofenceId, eventTime);
  } else if (event.type === "deviceOffline" || event.type === "deviceOnline") {
    await upsertUser(db, device, event.type === "deviceOnline", eventTime);
  }

  await broadcastLocations();
  return c.json({ ok: true });
});

whereRoutes.post("/webhook/position", async (c) => {
  const auth = c.req.header("authorization");
  if (!isValidToken(auth, ENV.TRACCAR_WEBHOOK_SECRET)) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const rawBody = await c.req.json().catch(() => null);
  const parsed = traccarPositionWebhookSchema.safeParse(rawBody);

  if (!parsed.success) {
    return c.json({ error: "Invalid payload", issues: parsed.error.issues }, 400);
  }

  const { position, device } = parsed.data;

  await upsertUser(db, device, true, new Date(position.fixTime));

  await broadcastLocations();
  return c.json({ ok: true });
});

function isValidToken(header: string | undefined, expected: string): boolean {
  if (!header) return false;
  const provided = Buffer.from(header);
  const target = Buffer.from(`Bearer ${expected}`);
  return provided.length === target.length && timingSafeEqual(provided, target);
}
