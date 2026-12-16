"use client";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { deserializeLocations } from "@ftc-36752/api/routers/where/serializer";

import { getApiBaseUrl } from "@/lib/api-url";
import { orpc } from "@/utils/orpc";

// re-render on an interval so the relative times keep ticking
function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

// relative time reads better than toLocaleTimeString for freshness
function relTime(now: number, date: Date) {
  const seconds = Math.round((now - date.getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  if (seconds < 60) return rtf.format(-seconds, "second");
  if (seconds < 3600) return rtf.format(-Math.round(seconds / 60), "minute");
  if (seconds < 86400) return rtf.format(-Math.round(seconds / 3600), "hour");
  return rtf.format(-Math.round(seconds / 86400), "day");
}

export default function Home() {
  const queryClient = useQueryClient();
  const locations = useQuery(orpc.where.locations.queryOptions());
  const now = useNow();

  // live updates: the server pushes the full snapshot over SSE on every webhook
  useEffect(() => {
    const source = new EventSource(`${getApiBaseUrl()}/api/where/stream`);
    source.addEventListener("locations", (event) => {
      queryClient.setQueryData(
        orpc.where.locations.queryOptions().queryKey,
        deserializeLocations((event as MessageEvent<string>).data),
      );
    });
    return () => source.close();
  }, [queryClient]);

  return (
    <div className="container mx-auto max-w-3xl px-4 py-2">
      <section className="rounded-lg border p-4">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="font-medium">Team Member Locations</h2>
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <span
              className={`h-2 w-2 rounded-full ${locations.data ? "bg-green-500" : "bg-red-500"}`}
            />
            {locations.isLoading ? "Checking…" : locations.isError ? "Disconnected" : "Connected"}
          </span>
        </div>

        {locations.data?.length === 0 && (
          <p className="text-sm text-muted-foreground">No one tracked yet.</p>
        )}

        <div className="grid gap-2">
          {locations.data?.map((loc) => {
            const inZone = loc.zoneName !== null;
            return (
              <div
                key={loc.deviceId}
                className={`rounded-lg border p-2 px-3 ${loc.online ? "" : "opacity-50"}`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium">{loc.personName}</span>
                  <span
                    className={
                      loc.online ? "text-xs text-muted-foreground" : "text-xs text-destructive"
                    }
                  >
                    {loc.online ? "online" : "offline"}
                  </span>
                </div>

                <p className="text-sm">
                  {inZone ? (
                    <>
                      {loc.online ? "at " : "last known: "}
                      <span className="font-medium">{loc.zoneName}</span>
                      {loc.enteredAt && ` since ${relTime(now, loc.enteredAt)}`}
                    </>
                  ) : (
                    "not in a tracked zone"
                  )}
                </p>

                <p className="text-xs text-muted-foreground">
                  last seen {relTime(now, loc.updatedAt)}
                </p>
              </div>
            );
          })}
        </div>

        {locations.dataUpdatedAt > 0 && (
          <p className="mt-3 text-xs text-muted-foreground">
            updated {relTime(now, new Date(locations.dataUpdatedAt))}
            {locations.isFetching ? " …" : ""}
          </p>
        )}
      </section>
    </div>
  );
}
