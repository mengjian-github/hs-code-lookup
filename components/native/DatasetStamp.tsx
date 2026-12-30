"use client";

// The tariff schedule's last-checked date. The 3.5 MB dataset stays out of
// the first paint: this stamp fills in after the heading is already visible.
import { useEffect, useState } from "react";
import { getEngine } from "@/lib/hts/search";

export function DatasetStamp() {
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    getEngine()
      .then((engine) => {
        if (cancelled) return;
        const stamp = engine.dataset().lastCheckedAt.slice(0, 10);
        if (stamp) setLastUpdated(stamp);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  if (!lastUpdated) return null;
  return (
    <p className="ss-updated">
      Last updated <time dateTime={lastUpdated}>{lastUpdated}</time>
    </p>
  );
}
