import Link from "next/link";
import { prisma } from "@/lib/db";
import Header from "@/components/Header";
import { Users, Image as ImageIcon } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const rooms = await prisma.room.findMany({
    where: { active: true },
    orderBy: { name: "asc" },
  });

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />

      {/* Hero */}
      <section className="text-white py-14 px-4" style={{ background: "linear-gradient(135deg, #0b447b 0%, #0d5a9e 100%)" }}>
        <div className="max-w-6xl mx-auto text-center">
          <h1 className="text-4xl font-bold mb-3">Reserve sua sala</h1>
          <p className="text-blue-100 text-lg max-w-xl mx-auto">
            Espaços modernos do Lab Fecomércio RS disponíveis para você. Rápido, simples e sem burocracia.
          </p>
        </div>
      </section>

      {/* Rooms grid */}
      <section className="max-w-6xl mx-auto px-4 py-12">
        {rooms.length === 0 ? (
          <div className="text-center py-20 text-gray-400">
            <p>Nenhuma sala disponível no momento.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {rooms.map((room) => (
              <Link key={room.id} href={`/sala/${room.id}`} className="group bg-white rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-shadow border border-gray-100">
                {/* Photo */}
                <div className="relative h-48 bg-gray-100 flex items-center justify-center overflow-hidden">
                  {room.photos[0] ? (
                    <img
                      src={room.photos[0]}
                      alt={room.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <ImageIcon className="w-10 h-10 text-gray-300" />
                  )}
                </div>

                {/* Info */}
                <div className="p-5">
                  <h2 className="text-lg font-semibold text-gray-800 mb-1 group-hover:text-blue-700 transition-colors">
                    {room.name}
                  </h2>
                  <p className="text-sm text-gray-500 line-clamp-2 mb-3">{room.description}</p>

                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1 text-sm text-gray-500">
                      <Users className="w-4 h-4" />
                      {room.capacity} pessoas
                    </span>
                    <span className="text-sm font-medium px-3 py-1 rounded-full text-white" style={{ backgroundColor: "#0b447b" }}>
                      Ver sala →
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <footer className="text-center py-8 text-xs text-gray-400 border-t">
        LABSpace · Lab Fecomércio RS · Desenvolvido por Wood Corporation
      </footer>
    </div>
  );
}
