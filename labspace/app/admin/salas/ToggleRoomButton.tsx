"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ToggleRoomButton({ roomId, active }: { roomId: string; active: boolean }) {
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function toggle() {
    setLoading(true);
    await fetch(`/api/admin/rooms/${roomId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !active }),
    });
    router.refresh();
    setLoading(false);
  }

  return (
    <button
      onClick={toggle}
      disabled={loading}
      className="text-xs font-medium text-gray-500 hover:text-gray-800 disabled:opacity-50"
    >
      {loading ? "..." : active ? "Desativar" : "Ativar"}
    </button>
  );
}
