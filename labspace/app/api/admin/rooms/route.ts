import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { name, description, capacity, amenities, photos } = body;

  if (!name || !description || !capacity) {
    return NextResponse.json({ error: "Campos obrigatórios faltando" }, { status: 400 });
  }

  const room = await prisma.room.create({
    data: {
      name,
      description,
      capacity: Number(capacity),
      amenities: amenities ?? [],
      photos: photos ?? [],
      active: true,
    },
  });

  return NextResponse.json(room, { status: 201 });
}
