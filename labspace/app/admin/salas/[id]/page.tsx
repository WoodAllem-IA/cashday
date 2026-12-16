import { prisma } from "@/lib/db";
import { notFound } from "next/navigation";
import EditRoomForm from "./EditRoomForm";

export const dynamic = "force-dynamic";

export default async function EditarSalaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const room = await prisma.room.findUnique({ where: { id } });

  if (!room) notFound();

  return (
    <div className="p-8 max-w-2xl">
      <EditRoomForm room={room} />
    </div>
  );
}
