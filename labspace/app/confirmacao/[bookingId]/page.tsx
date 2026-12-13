import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import Header from "@/components/Header";
import { CheckCircle, Calendar, Clock, MessageCircle } from "lucide-react";

export default async function ConfirmacaoPage({ params }: { params: Promise<{ bookingId: string }> }) {
  const { bookingId } = await params;
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { room: true },
  });
  if (!booking) notFound();

  const dateStr = booking.startAt.toLocaleDateString("pt-BR", {
    weekday: "long", day: "2-digit", month: "long", year: "numeric", timeZone: "America/Sao_Paulo",
  });
  const startStr = booking.startAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  const endStr = booking.endAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />

      <div className="max-w-lg mx-auto px-4 py-16 text-center">
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-10">
          <CheckCircle className="w-16 h-16 mx-auto mb-4" style={{ color: "#0b447b" }} />
          <h1 className="text-2xl font-bold text-gray-800 mb-1">Reserva confirmada!</h1>
          <p className="text-gray-500 text-sm mb-6">
            Você receberá uma confirmação no WhatsApp em instantes.
          </p>

          <div className="bg-gray-50 rounded-xl p-5 text-left space-y-3 mb-6">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ backgroundColor: "#e8f0f9" }}>
                <Calendar className="w-4 h-4" style={{ color: "#0b447b" }} />
              </div>
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wide">Sala</p>
                <p className="font-semibold text-gray-800">{booking.room.name}</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ backgroundColor: "#e8f0f9" }}>
                <Calendar className="w-4 h-4" style={{ color: "#0b447b" }} />
              </div>
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wide">Data</p>
                <p className="font-semibold text-gray-800 capitalize">{dateStr}</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ backgroundColor: "#e8f0f9" }}>
                <Clock className="w-4 h-4" style={{ color: "#0b447b" }} />
              </div>
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wide">Horário</p>
                <p className="font-semibold text-gray-800">{startStr} às {endStr}</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ backgroundColor: "#e8f0f9" }}>
                <MessageCircle className="w-4 h-4" style={{ color: "#0b447b" }} />
              </div>
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wide">Código</p>
                <p className="font-semibold text-gray-800 font-mono">{booking.id.slice(0, 8).toUpperCase()}</p>
              </div>
            </div>
          </div>

          <Link href="/" className="inline-block text-sm font-medium" style={{ color: "#0b447b" }}>
            ← Voltar para as salas
          </Link>
        </div>
      </div>
    </div>
  );
}
