import z from "zod";
import { numericIdArrayParam } from "..";

export const locationInputSchema = z.object({
	deviceIds: numericIdArrayParam,
	zoneName: z.string().trim().min(1).optional(),
	onlineOnly: z.enum(["true", "false"])
		.optional()
		.transform((v) => v === "true"),
}).optional();

export const locationOutputSchema = z.array(z.object({
  deviceId: z.number(),
  personName: z.string(),
  online: z.boolean(),
  zoneName: z.string().nullable(),
  geofenceId: z.number().nullable(),
  enteredAt: z.date().nullable(),
  updatedAt: z.date(),
}));
