import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import Header from "@/components/Header";
import { Users, CheckCircle, ArrowLeft } from "lucide-react";

export const dynamic = "force-dynamic";

export default async function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const room = await prisma.room.findUnique({ where: { id, active: true } });
  if (!room) notFound();

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />

      <div className="max-w-4xl mx-auto px-4 py-8">
        <Link href="/" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800 mb-6">
          <ArrowLeft className="w-4 h-4" /> Voltar às salas
        </Link>

        {/* Photos */}
        <div className="rounded-2xl overflow-hidden bg-gray-100 h-72 mb-6 shadow-sm">
          {room.photos[0] ? (
            <img src={room.photos[0]} alt={room.name} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-gray-300 text-sm">Sem fotos</div>
          )}
        </div>

        <div className="grid md:grid-cols-3 gap-8">
          {/* Details */}
          <div className="md:col-span-2 space-y-5">
            <div>
              <h1 className="text-3xl font-bold text-gray-800">{room.name}</h1>
              <div className="flex items-center gap-2 mt-2 text-gray-500">
                <Users className="w-4 h-4" />
                <span className="text-sm">Capacidade: {room.capacity} pessoas</span>
              </div>
            </div>

            <p className="text-gray-600 leading-relaxed">{room.description}</p>

            {room.amenities.length > 0 && (
              <div>
                <h3 className="font-semibold text-gray-700 mb-3">O que tem na sala</h3>
                <ul className="grid grid-cols-2 gap-2">
                  {room.amenities.map((item) => (
                    <li key={item} className="flex items-center gap-2 text-sm text-gray-600">
                      <CheckCircle className="w-4 h-4 flex-shrink-0" style={{ color: "#0b447b" }} />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* More photos */}
            {room.photos.length > 1 && (
              <div>
                <h3 className="font-semibold text-gray-700 mb-3">Mais fotos</h3>
                <div className="grid grid-cols-3 gap-2">
                  {room.photos.slice(1).map((photo, i) => (
                    <img key={i} src={photo} alt="" className="rounded-lg h-24 w-full object-cover" />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* CTA */}
          <div className="md:col-span-1">
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 sticky top-6">
              <p className="text-sm text-gray-500 mb-1">Disponível para reserva</p>
              <p className="text-2xl font-bold mb-1" style={{ color: "#0b447b" }}>Gratuito</p>
              <p className="text-xs text-gray-400 mb-5">para associados Fecomércio RS</p>

              <Link
                href={`/agendar/${room.id}`}
                className="block text-center text-white font-semibold py-3 px-6 rounded-xl transition-opacity hover:opacity-90"
                style={{ backgroundColor: "#0b447b" }}
              >
                Reservar esta sala
              </Link>

              <p className="text-xs text-center text-gray-400 mt-3">
                Confirmação imediata via WhatsApp
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
