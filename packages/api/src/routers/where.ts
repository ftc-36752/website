import { and, desc, eq, inArray, type SQL } from "drizzle-orm";

import { people, zoneMemberships } from "@ftc-36752/db/schema/where";

import { o, publicProcedure } from "../index";
import { locationInputSchema, locationOutputSchema } from "./where.schema";

export const whereRouter = o.tag("Where API").router({
  locations: publicProcedure
    .route({
      method: "GET",
      summary: "Current person locations",
      description:
        "Every tracked person with their current (innermost) zone, newest zone first.",
    })
    .input(locationInputSchema)
    .output(locationOutputSchema)
    .handler(({ context, input }) => {
      const currentZone = context.db
        .selectDistinctOn([zoneMemberships.deviceId], {
          deviceId: zoneMemberships.deviceId,
          geofenceId: zoneMemberships.geofenceId,
          zoneName: zoneMemberships.zoneName,
          enteredAt: zoneMemberships.enteredAt,
        })
        .from(zoneMemberships)
        .orderBy(zoneMemberships.deviceId, desc(zoneMemberships.enteredAt))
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

      return context.db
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
    }),
});
