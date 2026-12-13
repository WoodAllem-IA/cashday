"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function CancelButton({ bookingId }: { bookingId: string }) {
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function cancel() {
    if (!confirm("Cancelar este agendamento?")) return;
    setLoading(true);
    await fetch(`/api/admin/bookings/${bookingId}`, { method: "DELETE" });
    router.refresh();
    setLoading(false);
  }

  return (
    <button
      onClick={cancel}
      disabled={loading}
      className="text-xs text-red-500 hover:text-red-700 font-medium disabled:opacity-50"
    >
      {loading ? "..." : "Cancelar"}
    </button>
  );
}
