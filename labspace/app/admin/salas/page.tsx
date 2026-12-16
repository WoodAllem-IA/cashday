import { prisma } from "@/lib/db";
import Link from "next/link";
import { Plus, Users, Eye, EyeOff } from "lucide-react";
import ToggleRoomButton from "./ToggleRoomButton";

export const dynamic = "force-dynamic";

export default async function SalasPage() {
  const rooms = await prisma.room.findMany({ orderBy: { name: "asc" } });

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-800">Salas</h1>
        <Link
          href="/admin/salas/nova"
          className="flex items-center gap-2 text-sm text-white px-4 py-2 rounded-xl font-medium"
          style={{ backgroundColor: "#0b447b" }}
        >
          <Plus className="w-4 h-4" /> Nova sala
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {rooms.map((room) => (
          <div key={room.id} className={`bg-white rounded-2xl border shadow-sm overflow-hidden ${!room.active ? "opacity-60" : "border-gray-100"}`}>
            <div className="h-36 bg-gray-100 relative">
              {room.photos[0] ? (
                <img src={room.photos[0]} alt={room.name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-gray-300 text-xs">Sem foto</div>
              )}
              <div className={`absolute top-2 right-2 text-xs px-2 py-0.5 rounded-full text-white font-medium ${room.active ? "bg-green-500" : "bg-gray-400"}`}>
                {room.active ? "Ativa" : "Inativa"}
              </div>
            </div>

            <div className="p-4">
              <h2 className="font-semibold text-gray-800">{room.name}</h2>
              <p className="text-xs text-gray-500 flex items-center gap-1 mt-1">
                <Users className="w-3 h-3" /> {room.capacity} pessoas
              </p>

              <div className="flex items-center justify-between mt-3">
                <Link href={`/admin/salas/${room.id}`} className="text-xs font-medium" style={{ color: "#0b447b" }}>
                  Editar
                </Link>
                <ToggleRoomButton roomId={room.id} active={room.active} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
