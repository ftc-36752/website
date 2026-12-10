import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";

import { people, zoneMemberships } from "@ftc-36752/db/schema/where";

import { ENV } from "../src/env.server";
import app from "../src/index";
import { db } from "../src/services";

// Fake Traccar identifiers so the test never touches a real tracker or device.
const DEVICE_ID = 990001;
const PERSON = "Test Runner";
const VENUE = { id: 990011, name: "Test Venue" };
const PITS = { id: 990012, name: "Test Pits" };
const TOKEN = ENV.TRACCAR_WEBHOOK_SECRET;

let clock = Date.parse("2026-01-01T00:00:00.000Z");
let seq = 0;
const tick = () => new Date((clock += 1000)).toISOString();

function payload(type: string, geofence?: { id: number; name: string }) {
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

async function send(
  type: string,
  geofence?: { id: number; name: string },
  token: string | null = TOKEN,
) {
  return app.request("http://localhost/api/where/webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload(type, geofence)),
  });
}

async function location() {
  const res = await app.request(`http://localhost/api/where/locations?deviceIds=${DEVICE_ID}`);
  const rows = (await res.json()) as Array<{
    personName: string;
    online: boolean;
    zoneName: string | null;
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
});
