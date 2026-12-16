import { prisma } from "@/lib/db";
import CancelButton from "./CancelButton";

export const dynamic = "force-dynamic";

export default async function AgendamentosPage() {
  const bookings = await prisma.booking.findMany({
    include: { room: true },
    orderBy: { startAt: "desc" },
    take: 100,
  });

  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold text-gray-800 mb-6">Agendamentos</h1>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100">
              <th className="text-left px-5 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wide">Sala</th>
              <th className="text-left px-5 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wide">Cliente</th>
              <th className="text-left px-5 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wide">Data / Hora</th>
              <th className="text-left px-5 py-4 text-xs font-semibold text-gray-500 uppercase tracking-wide">Status</th>
              <th className="px-5 py-4"></th>
            </tr>
          </thead>
          <tbody>
            {bookings.map((b) => {
              const dateStr = b.startAt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" });
              const startStr = b.startAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
              const endStr = b.endAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
              const isFuture = b.startAt > new Date();

              return (
                <tr key={b.id} className="border-b border-gray-50 hover:bg-gray-50 transition-colors">
                  <td className="px-5 py-3 font-medium text-gray-800">{b.room.name}</td>
                  <td className="px-5 py-3">
                    <p className="text-gray-800">{b.guestName}</p>
                    <p className="text-xs text-gray-400">{b.guestPhone}</p>
                  </td>
                  <td className="px-5 py-3 text-gray-600">
                    {dateStr} · {startStr}–{endStr}
                  </td>
                  <td className="px-5 py-3">
                    <span className={`inline-block text-xs px-2 py-1 rounded-full font-medium ${
                      b.status === "CONFIRMED"
                        ? "bg-green-50 text-green-700"
                        : "bg-red-50 text-red-600"
                    }`}>
                      {b.status === "CONFIRMED" ? "Confirmado" : "Cancelado"}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    {b.status === "CONFIRMED" && isFuture && (
                      <CancelButton bookingId={b.id} />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {bookings.length === 0 && (
          <div className="text-center py-16 text-gray-400 text-sm">
            Nenhum agendamento encontrado.
          </div>
        )}
      </div>
    </div>
  );
}
