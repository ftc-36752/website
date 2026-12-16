import { z } from "zod";

export const traccarAttributesSchema = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.null()]),
);

export const traccarEventTypeSchema = z.union([
  z.enum([
    "deviceOnline",
    "deviceOffline",
    "deviceUnknown",
    "deviceMoving",
    "deviceStopped",
    "deviceOverspeed",
    "geofenceEnter",
    "geofenceExit",
    "alarm",
    "ignitionOn",
    "ignitionOff",
    "maintenance",
    "textMessage",
    "driverChanged",
  ]),
  z.string(),
]);

export const traccarDeviceSchema = z.looseObject({
  id: z.number(),
  name: z.string(),
  uniqueId: z.string().nullish(),
  status: z.union([z.enum(["online", "offline", "unknown"]), z.string()]).nullish(),
  disabled: z.boolean().nullish(),
  lastUpdate: z.iso.datetime({ offset: true }).nullish(),
  positionId: z.number().nullish(),
  groupId: z.number().nullish(),
  phone: z.string().nullish(),
  model: z.string().nullish(),
  contact: z.string().nullish(),
  category: z.string().nullish(),
  expirationTime: z.iso.datetime({ offset: true }).nullish(),
  geofenceIds: z.array(z.number()).nullish(),
  attributes: traccarAttributesSchema.default({}),
});

// ---- event forward (`/api/where/webhook/event`) ----

export const traccarEventSchema = z.looseObject({
  id: z.number(),
  type: traccarEventTypeSchema,
  eventTime: z.iso.datetime({ offset: true }),
  deviceId: z.number(),
  positionId: z.number().default(0),
  geofenceId: z.number().default(0),
  maintenanceId: z.number().default(0),
  attributes: traccarAttributesSchema.default({}),
});

export const traccarGeofenceSchema = z.looseObject({
  id: z.number(),
  name: z.string(),
  description: z.string().nullish(),
  area: z.string().nullish(),
  calendarId: z.number().nullish(),
  attributes: traccarAttributesSchema.default({}),
});

export const traccarEventWebhookSchema = z.looseObject({
  event: traccarEventSchema,
  device: traccarDeviceSchema,
  geofence: traccarGeofenceSchema.optional(),
  position: z.record(z.string(), z.unknown()).optional(),
});

// ---- position forward (`/api/where/webhook/position`) ----

export const traccarPositionSchema = z.looseObject({
  id: z.number(),
  deviceId: z.number(),
  fixTime: z.iso.datetime({ offset: true }),
  deviceTime: z.iso.datetime({ offset: true }).nullish(),
  serverTime: z.iso.datetime({ offset: true }).nullish(),
  latitude: z.number().nullish(),
  longitude: z.number().nullish(),
  altitude: z.number().nullish(),
  speed: z.number().nullish(),
  course: z.number().nullish(),
  accuracy: z.number().nullish(),
  valid: z.boolean().nullish(),
  attributes: traccarAttributesSchema.default({}),
});

export const traccarPositionWebhookSchema = z.looseObject({
  position: traccarPositionSchema,
  device: traccarDeviceSchema,
});

// Inferred TypeScript types
export type TraccarAttributes = z.infer<typeof traccarAttributesSchema>;
export type TraccarEventType = z.infer<typeof traccarEventTypeSchema>;
export type TraccarEvent = z.infer<typeof traccarEventSchema>;
export type TraccarDevice = z.infer<typeof traccarDeviceSchema>;
export type TraccarGeofence = z.infer<typeof traccarGeofenceSchema>;
export type TraccarEventWebhook = z.infer<typeof traccarEventWebhookSchema>;
export type TraccarPosition = z.infer<typeof traccarPositionSchema>;
export type TraccarPositionWebhook = z.infer<typeof traccarPositionWebhookSchema>;
