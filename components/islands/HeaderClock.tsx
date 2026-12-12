"use client";

import { useSyncExternalStore } from "react";
import { site } from "@/data/portfolio";

const formatter = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: site.location.timeZone,
});

function subscribe(onChange: () => void) {
  const id = window.setInterval(onChange, 1000);
  return () => { window.clearInterval(id); };
}

const getSnapshot = () => formatter.format(new Date());
const getServerSnapshot = () => "--:--";

/** Live city clock. The snapshot is a minute-resolution string, so React only re-renders once a minute. */
export function HeaderClock({ showCity = false }: { showCity?: boolean }) {
  const time = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  return (
    <p className="tabular-meta text-meta flex items-center gap-2 text-muted" suppressHydrationWarning>
      {showCity ? <span>{site.location.city}</span> : null}
      <time suppressHydrationWarning>
        {time} {site.location.zoneLabel}
      </time>
    </p>
  );
}
