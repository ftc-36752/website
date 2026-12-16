import { o, publicProcedure } from "../../index";
import { locationInputSchema, locationOutputSchema } from "./schema";
import { listLocations } from "./service";

export const whereRouter = o.tag("Where API").router({
  locations: publicProcedure
    .route({
      method: "GET",
      summary: "Current person locations",
      description:
        "Every tracked person with their current zone, preferring the highest-priority (most specific) zone.",
    })
    .input(locationInputSchema)
    .output(locationOutputSchema)
    .handler(({ context, input }) => listLocations(context.db, input ?? undefined)),
});
