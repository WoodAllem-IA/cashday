import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import Header from "@/components/Header";
import BookingForm from "@/components/BookingForm";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";

export default async function BookingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const room = await prisma.room.findUnique({ where: { id, active: true } });
  if (!room) notFound();

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      <div className="max-w-2xl mx-auto px-4 py-8">
        <Link href={`/sala/${room.id}`} className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800 mb-6">
          <ArrowLeft className="w-4 h-4" /> Voltar para {room.name}
        </Link>

        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
          <h1 className="text-2xl font-bold text-gray-800 mb-1">Reservar sala</h1>
          <p className="text-gray-500 mb-6 text-sm">{room.name}</p>
          <BookingForm roomId={room.id} roomName={room.name} />
        </div>
      </div>
    </div>
  );
}
