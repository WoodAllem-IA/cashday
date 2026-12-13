import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { sendWhatsApp, bookingConfirmationMessage } from "@/lib/whatsapp";
import { createOutlookEvent } from "@/lib/outlook";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { roomId, guestName, guestEmail, guestPhone, date, startTime, endTime, notes } = body;

  if (!roomId || !guestName || !guestEmail || !guestPhone || !date || !startTime || !endTime) {
    return NextResponse.json({ error: "Preencha todos os campos obrigatórios." }, { status: 400 });
  }

  const room = await prisma.room.findUnique({ where: { id: roomId, active: true } });
  if (!room) return NextResponse.json({ error: "Sala não encontrada." }, { status: 404 });

  const startAt = new Date(`${date}T${startTime}:00-03:00`);
  const endAt = new Date(`${date}T${endTime}:00-03:00`);

  if (endAt <= startAt) {
    return NextResponse.json({ error: "O horário de término deve ser após o início." }, { status: 400 });
  }

  if (startAt < new Date()) {
    return NextResponse.json({ error: "Não é possível agendar no passado." }, { status: 400 });
  }

  // Check conflicts
  const conflict = await prisma.booking.findFirst({
    where: {
      roomId,
      status: "CONFIRMED",
      OR: [
        { startAt: { lt: endAt }, endAt: { gt: startAt } },
      ],
    },
  });

  if (conflict) {
    return NextResponse.json({ error: "Este horário já está ocupado. Escolha outro." }, { status: 409 });
  }

  const booking = await prisma.booking.create({
    data: { roomId, guestName, guestEmail, guestPhone, startAt, endAt, notes, status: "CONFIRMED" },
  });

  // Format for messages
  const dateStr = startAt.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" });
  const startStr = startAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  const endStr = endAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

  // WhatsApp
  await sendWhatsApp(guestPhone, bookingConfirmationMessage({
    guestName,
    roomName: room.name,
    date: dateStr,
    startTime: startStr,
    endTime: endStr,
    bookingId: booking.id,
  }));

  // Outlook
  await createOutlookEvent({
    subject: `[LABSpace] ${room.name} — ${guestName}`,
    start: startAt,
    end: endAt,
    body: `Reserva feita via LABSpace.\nNome: ${guestName}\nEmail: ${guestEmail}\nTelefone: ${guestPhone}${notes ? `\nObs: ${notes}` : ""}`,
    organizerEmail: guestEmail,
  });

  return NextResponse.json({ id: booking.id }, { status: 201 });
}
