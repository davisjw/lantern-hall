import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { TableApp } from "@/components/vtt/TableApp";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) {
    return (
      <main className="grid h-dvh place-items-center bg-walnut px-6 text-center text-parchment">
        <div>
          <p className="font-display text-3xl">Lantern Hall</p>
          <p className="mt-2 text-sm text-mist">Lighting the table…</p>
        </div>
      </main>
    );
  }
  return <TableApp />;
}
