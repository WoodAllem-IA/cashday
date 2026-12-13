const BASE = process.env.EVOLUTION_API_URL;
const KEY = process.env.EVOLUTION_API_KEY;
const INSTANCE = process.env.EVOLUTION_INSTANCE ?? "labspace";

function toE164(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits.startsWith("55") ? digits : `55${digits}`;
}

export async function sendWhatsApp(phone: string, message: string) {
  if (!BASE || !KEY) return;
  const number = toE164(phone);
  await fetch(`${BASE}/message/sendText/${INSTANCE}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: KEY },
    body: JSON.stringify({ number, text: message }),
  });
}

export function bookingConfirmationMessage(opts: {
  guestName: string;
  roomName: string;
  date: string;
  startTime: string;
  endTime: string;
  bookingId: string;
}) {
  return `Olá, ${opts.guestName}! ✅

Sua reserva foi confirmada no *LABSpace — Lab Fecomércio RS*.

🏢 *Sala:* ${opts.roomName}
📅 *Data:* ${opts.date}
⏰ *Horário:* ${opts.startTime} às ${opts.endTime}
🔖 *Código:* ${opts.bookingId.slice(0, 8).toUpperCase()}

Em caso de dúvidas ou cancelamento, entre em contato conosco.

_Lab Fecomércio RS_`;
}

export function bookingReminderMessage(opts: {
  guestName: string;
  roomName: string;
  date: string;
  startTime: string;
}) {
  return `Olá, ${opts.guestName}! 🔔

Lembrete: você tem uma reserva *amanhã* no LABSpace.

🏢 *Sala:* ${opts.roomName}
📅 *Data:* ${opts.date}
⏰ *Horário:* ${opts.startTime}

_Lab Fecomércio RS_`;
}
