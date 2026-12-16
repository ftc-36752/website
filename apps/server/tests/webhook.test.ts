import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";

import { people, zoneMemberships } from "@ftc-36752/db/schema/where";

import { ENV } from "../src/env.server";
import app from "../src/index";
import { db } from "../src/services";

const DEVICE_ID = 990001;
const PERSON = "Test Runner";
const VENUE = { id: 990011, name: "Test Venue", attributes: { priority: 0 } };
const PITS = { id: 990012, name: "Test Pits", attributes: { priority: 1 } };
const TOKEN = ENV.TRACCAR_WEBHOOK_SECRET;

type Geofence = { id: number; name: string; attributes?: Record<string, unknown> };

let clock = Date.parse("2026-01-01T00:00:00.000Z");
let seq = 0;
const tick = () => new Date((clock += 1000)).toISOString();

function payload(type: string, geofence?: Geofence) {
  return {
    event: {
      id: ++seq,
      type,
      deviceId: DEVICE_ID,
      geofenceId: geofence?.id,
      eventTime: tick(),
    },
    device: { id: DEVICE_ID, name: PERSON },
    ...(geofence ? { geofence } : {}),
  };
}

async function send(type: string, geofence?: Geofence, token: string | null = TOKEN) {
  return app.request("http://localhost/api/where/webhook/event", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload(type, geofence)),
  });
}

async function sendPosition(fixTime: string, token: string | null = TOKEN) {
  return app.request("http://localhost/api/where/webhook/position", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      position: { id: ++seq, deviceId: DEVICE_ID, fixTime },
      device: { id: DEVICE_ID, name: PERSON },
    }),
  });
}

async function location() {
  const res = await app.request(`http://localhost/api/where/locations?deviceIds=${DEVICE_ID}`);
  const rows = (await res.json()) as Array<{
    personName: string;
    online: boolean;
    zoneName: string | null;
    updatedAt: string;
  }>;
  const row = rows[0];
  if (!row) throw new Error(`no location row for device ${DEVICE_ID}`);
  return row;
}

async function reset() {
  await db.delete(zoneMemberships).where(eq(zoneMemberships.deviceId, DEVICE_ID));
  await db.delete(people).where(eq(people.deviceId, DEVICE_ID));
}

describe("where webhook", () => {
  beforeAll(reset);
  afterAll(reset);

  it("rejects a webhook without the bearer token", async () => {
    const res = await send("geofenceEnter", VENUE, null);
    expect(res.status).toBe(401);
  });

  it("creates the person and tracks movement into and out of nested zones", async () => {
    expect((await send("geofenceEnter", VENUE)).status).toBe(200);

    // person + zone membership were created
    const [person] = await db.select().from(people).where(eq(people.deviceId, DEVICE_ID));
    expect(person?.personName).toBe(PERSON);
    const memberships = await db
      .select()
      .from(zoneMemberships)
      .where(eq(zoneMemberships.deviceId, DEVICE_ID));
    expect(memberships.map((m) => m.zoneName)).toEqual([VENUE.name]);

    expect(await location()).toMatchObject({
      personName: PERSON,
      online: true,
      zoneName: VENUE.name,
    });

    // move into the nested zone -> innermost wins
    await send("geofenceEnter", PITS);
    expect((await location()).zoneName).toBe(PITS.name);

    // leave the nested zone -> falls back to the outer zone
    await send("geofenceExit", PITS);
    expect((await location()).zoneName).toBe(VENUE.name);

    // leave everything -> no zone
    await send("geofenceExit", VENUE);
    expect((await location()).zoneName).toBeNull();
  });

  it("prefers the higher-priority zone even when an outer zone re-fires later", async () => {
    await reset();

    await send("geofenceEnter", VENUE);
    await send("geofenceEnter", PITS);
    expect((await location()).zoneName).toBe(PITS.name);

    await send("geofenceEnter", VENUE);
    expect((await location()).zoneName).toBe(PITS.name);

    await reset();
  });

  it("tracks device online/offline without losing the last zone", async () => {
    await send("geofenceEnter", VENUE);
    expect((await location()).online).toBe(true);

    await send("deviceOffline");
    expect(await location()).toMatchObject({ online: false, zoneName: VENUE.name });

    await send("deviceOnline");
    expect(await location()).toMatchObject({ online: true, zoneName: VENUE.name });
  });

  it("sets the person online when a geofence event arrives while offline", async () => {
    await send("deviceOffline");
    expect((await location()).online).toBe(false);

    await send("geofenceEnter", PITS);
    expect(await location()).toMatchObject({ online: true, zoneName: PITS.name });
  });

  it("records last-seen from a position forward and marks the device online", async () => {
    await send("deviceOffline");
    expect((await location()).online).toBe(false);

    const fixTime = "2026-03-01T10:00:00.000Z";
    expect((await sendPosition(fixTime)).status).toBe(200);

    const row = await location();
    expect(row.online).toBe(true);
    expect(row.updatedAt).toBe(fixTime);
  });
});
