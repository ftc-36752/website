import { StandardRPCJsonSerializer, StandardRPCSerializer } from "@orpc/client/standard";

import { locationOutputSchema, type Location } from "./schema";

const serializer = new StandardRPCSerializer(new StandardRPCJsonSerializer());

/**
 * Serialize locations for the SSE stream using oRPC's own wire format, so the
 * payload round-trips exactly as it does over RPC — in particular `Date` fields
 * stay `Date`s on the other side instead of collapsing to ISO strings.
 */
export function serializeLocations(rows: Location[]): string {
  return JSON.stringify(serializer.serialize(rows));
}

/** Inverse of {@link serializeLocations}; re-validates the shape on the way in. */
export function deserializeLocations(data: string): Location[] {
  return locationOutputSchema.parse(serializer.deserialize(JSON.parse(data)));
}
