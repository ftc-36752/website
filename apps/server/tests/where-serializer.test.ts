import { describe, expect, it } from "bun:test";

import {
  deserializeLocations,
  serializeLocations,
} from "@ftc-36752/api/routers/where/serializer";

describe("where SSE serializer", () => {
  it("round-trips dates so the client sees Date objects, not ISO strings", () => {
    const rows = [
      {
        deviceId: 1,
        personName: "Test Runner",
        online: true,
        zoneName: "Test Pits",
        geofenceId: 42,
        enteredAt: new Date("2026-02-01T09:00:00.000Z"),
        updatedAt: new Date("2026-02-01T10:00:00.000Z"),
      },
      {
        deviceId: 2,
        personName: "No Zone",
        online: false,
        zoneName: null,
        geofenceId: null,
        enteredAt: null,
        updatedAt: new Date("2026-02-01T10:05:00.000Z"),
      },
    ];

    const roundTripped = deserializeLocations(serializeLocations(rows));

    expect(roundTripped).toHaveLength(2);
    expect(roundTripped[0]?.updatedAt).toBeInstanceOf(Date);
    expect(roundTripped[0]?.updatedAt.toISOString()).toBe("2026-02-01T10:00:00.000Z");
    expect(roundTripped[0]?.enteredAt?.toISOString()).toBe("2026-02-01T09:00:00.000Z");
    expect(roundTripped[1]?.enteredAt).toBeNull();
  });
});
