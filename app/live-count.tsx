"use client";

import { useEffect, useState } from "react";

export default function LiveCount() {
  const [chatting, setChatting] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch("/api/stats", { cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as { chatting: number };
        if (active) setChatting(data.chatting);
      } catch {
        if (active) setChatting(null);
      }
    };

    void refresh();
    const interval = window.setInterval(() => void refresh(), 15_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  return (
    <p aria-live="polite" className="live-count">
      <span className="live-dot" />
      <span>
        {chatting === null
          ? "Connecting to live rooms"
          : `${chatting.toLocaleString()} ${chatting === 1 ? "person" : "people"} chatting right now`}
      </span>
    </p>
  );
}