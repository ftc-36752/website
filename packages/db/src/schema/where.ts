import {
  bigint,
  boolean,
  index,
  integer,
  pgSchema,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const whereSchema = pgSchema("where");

export const people = whereSchema.table("people", {
  deviceId: bigint("device_id", { mode: "number" }).primaryKey(),
  personName: text("person_name").notNull(),
  online: boolean("online").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const zoneMemberships = whereSchema.table(
  "zone_memberships",
  {
    deviceId: bigint("device_id", { mode: "number" }).notNull(),
    geofenceId: bigint("geofence_id", { mode: "number" }).notNull(),
    personName: text("person_name").notNull(),
    zoneName: text("zone_name").notNull(),
    priority: integer("priority").notNull().default(0),
    enteredAt: timestamp("entered_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.deviceId, t.geofenceId] }),
    index("zone_memberships_device_idx").on(t.deviceId),
  ],
);
