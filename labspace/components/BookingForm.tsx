"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function BookingForm({ roomId, roomName }: { roomId: string; roomName: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const form = new FormData(e.currentTarget);
    const data = {
      roomId,
      guestName: form.get("guestName"),
      guestEmail: form.get("guestEmail"),
      guestPhone: form.get("guestPhone"),
      date: form.get("date"),
      startTime: form.get("startTime"),
      endTime: form.get("endTime"),
      notes: form.get("notes"),
    };

    const res = await fetch("/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });

    const json = await res.json();
    if (!res.ok) {
      setError(json.error ?? "Erro ao criar reserva.");
      setLoading(false);
      return;
    }

    router.push(`/confirmacao/${json.id}`);
  }

  const inputClass = "w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-400 transition";

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-600 rounded-xl px-4 py-3 text-sm">
          {error}
        </div>
      )}

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Nome completo *</label>
        <input name="guestName" required className={inputClass} placeholder="Seu nome" />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">E-mail *</label>
          <input name="guestEmail" type="email" required className={inputClass} placeholder="seu@email.com" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">WhatsApp *</label>
          <input name="guestPhone" required className={inputClass} placeholder="(51) 99999-9999" />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Data *</label>
        <input
          name="date"
          type="date"
          required
          min={new Date().toISOString().split("T")[0]}
          className={inputClass}
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Início *</label>
          <input name="startTime" type="time" required step="1800" className={inputClass} />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Término *</label>
          <input name="endTime" type="time" required step="1800" className={inputClass} />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Observações</label>
        <textarea name="notes" rows={3} className={inputClass} placeholder="Alguma informação adicional?" />
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full text-white font-semibold py-3 rounded-xl transition-opacity hover:opacity-90 disabled:opacity-60"
        style={{ backgroundColor: "#0b447b" }}
      >
        {loading ? "Confirmando reserva..." : "Confirmar reserva"}
      </button>

      <p className="text-xs text-center text-gray-400">
        Você receberá uma confirmação no WhatsApp informado.
      </p>
    </form>
  );
}
