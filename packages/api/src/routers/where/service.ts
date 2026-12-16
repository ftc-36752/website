import { and, desc, eq, inArray, lt, type SQL } from "drizzle-orm";
import z from "zod";

import type { Database } from "@ftc-36752/db";
import { people, zoneMemberships } from "@ftc-36752/db/schema/where";

import { locationInputSchema } from "./schema";
import type { TraccarDevice, TraccarGeofence } from "./traccar.schema";

type LocationInput = NonNullable<z.infer<typeof locationInputSchema>>;

export async function listLocations(db: Database, input?: LocationInput) {
  const currentZone = db
    .selectDistinctOn([zoneMemberships.deviceId], {
      deviceId: zoneMemberships.deviceId,
      geofenceId: zoneMemberships.geofenceId,
      zoneName: zoneMemberships.zoneName,
      enteredAt: zoneMemberships.enteredAt,
    })
    .from(zoneMemberships)
    .orderBy(
      zoneMemberships.deviceId,
      desc(zoneMemberships.priority),
      desc(zoneMemberships.enteredAt),
    )
    .as("current_zone");

  const deviceIds = input?.deviceIds?.map(Number) ?? [];

  const filters: SQL[] = [];
  if (deviceIds.length) {
    filters.push(inArray(people.deviceId, deviceIds));
  }
  if (input?.zoneName) {
    filters.push(eq(currentZone.zoneName, input.zoneName));
  }
  if (input?.onlineOnly) {
    filters.push(eq(people.online, true));
  }

  return db
    .select({
      deviceId: people.deviceId,
      personName: people.personName,
      online: people.online,
      zoneName: currentZone.zoneName,
      geofenceId: currentZone.geofenceId,
      enteredAt: currentZone.enteredAt,
      updatedAt: people.updatedAt,
    })
    .from(people)
    .leftJoin(currentZone, eq(people.deviceId, currentZone.deviceId))
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(people.personName);
}

export async function upsertUser(
  db: Database,
  device: TraccarDevice,
  online: boolean,
  seenAt: Date = new Date(),
) {
  await db
    .insert(people)
    .values({
      deviceId: device.id,
      personName: device.name,
      online,
      updatedAt: seenAt,
    })
    .onConflictDoUpdate({
      target: people.deviceId,
      set: {
        personName: device.name,
        online,
        updatedAt: seenAt,
      },
    });
}

export async function enterZone(
  db: Database,
  device: TraccarDevice,
  geofenceId: number,
  geofence: TraccarGeofence | undefined,
  enteredAt: Date,
) {
  await upsertUser(db, device, true, enteredAt);

  const zoneName = geofence?.name ?? "Unknown zone";
  const priority = zonePriority(geofence);

  await db
    .insert(zoneMemberships)
    .values({
      deviceId: device.id,
      geofenceId,
      personName: device.name,
      zoneName,
      priority,
      enteredAt,
    })
    .onConflictDoUpdate({
      target: [zoneMemberships.deviceId, zoneMemberships.geofenceId],
      set: { personName: device.name, zoneName, priority, enteredAt },
      setWhere: lt(zoneMemberships.enteredAt, enteredAt),
    });
}

export async function exitZone(
  db: Database,
  device: TraccarDevice,
  geofenceId: number,
  eventTime: Date,
) {
  await upsertUser(db, device, true, eventTime);

  await db
    .delete(zoneMemberships)
    .where(
      and(
        eq(zoneMemberships.deviceId, device.id),
        eq(zoneMemberships.geofenceId, geofenceId),
        lt(zoneMemberships.enteredAt, eventTime),
      ),
    );
}

// Specificity of a zone, from the Traccar geofence's `priority` attribute.
// Attributes are user-defined and may arrive as a number or a string, so coerce.
function zonePriority(geofence: TraccarGeofence | undefined): number {
  const raw = geofence?.attributes?.priority;
  const value = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(value) ? value : 0;
}
