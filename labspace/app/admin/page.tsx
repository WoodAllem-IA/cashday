import { prisma } from "@/lib/db";
import { CalendarCheck, DoorOpen, Clock, TrendingUp } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function AdminDashboard() {
  const [totalBookings, activeRooms, todayBookings, upcomingBookings] = await Promise.all([
    prisma.booking.count({ where: { status: "CONFIRMED" } }),
    prisma.room.count({ where: { active: true } }),
    prisma.booking.count({
      where: {
        status: "CONFIRMED",
        startAt: {
          gte: new Date(new Date().setHours(0, 0, 0, 0)),
          lt: new Date(new Date().setHours(23, 59, 59, 999)),
        },
      },
    }),
    prisma.booking.findMany({
      where: { status: "CONFIRMED", startAt: { gte: new Date() } },
      include: { room: true },
      orderBy: { startAt: "asc" },
      take: 5,
    }),
  ]);

  const stats = [
    { label: "Total de reservas", value: totalBookings, icon: CalendarCheck, color: "#0b447b" },
    { label: "Salas ativas", value: activeRooms, icon: DoorOpen, color: "#bf8931" },
    { label: "Agendamentos hoje", value: todayBookings, icon: Clock, color: "#0b447b" },
  ];

  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold text-gray-800 mb-6">Dashboard</h1>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4 mb-8">
        {stats.map((s) => (
          <div key={s.label} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm text-gray-500">{s.label}</p>
              <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ backgroundColor: s.color + "18" }}>
                <s.icon className="w-5 h-5" style={{ color: s.color }} />
              </div>
            </div>
            <p className="text-3xl font-bold text-gray-800">{s.value}</p>
          </div>
        ))}
      </div>

      {/* Upcoming */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
        <h2 className="font-semibold text-gray-700 mb-4 flex items-center gap-2">
          <TrendingUp className="w-4 h-4" /> Próximas reservas
        </h2>

        {upcomingBookings.length === 0 ? (
          <p className="text-sm text-gray-400">Sem reservas futuras.</p>
        ) : (
          <div className="space-y-3">
            {upcomingBookings.map((b) => {
              const dateStr = b.startAt.toLocaleDateString("pt-BR", { day: "2-digit", month: "short", timeZone: "America/Sao_Paulo" });
              const startStr = b.startAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
              const endStr = b.endAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

              return (
                <div key={b.id} className="flex items-center justify-between p-3 rounded-xl bg-gray-50">
                  <div className="flex items-center gap-3">
                    <div className="text-center bg-white border border-gray-200 rounded-lg px-3 py-1 min-w-[52px]">
                      <p className="text-xs font-bold" style={{ color: "#0b447b" }}>{dateStr}</p>
                    </div>
                    <div>
                      <p className="text-sm font-medium text-gray-800">{b.room.name}</p>
                      <p className="text-xs text-gray-500">{b.guestName} · {startStr}–{endStr}</p>
                    </div>
                  </div>
                  <span className="text-xs px-2 py-1 rounded-full text-white font-medium" style={{ backgroundColor: "#0b447b" }}>
                    Confirmado
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
