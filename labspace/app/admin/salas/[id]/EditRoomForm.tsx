"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Plus, X } from "lucide-react";
import type { Room } from "@prisma/client";

const AMENITIES_OPTIONS = [
  "Projetor",
  "TV",
  "Ar-condicionado",
  "Quadro branco",
  "Videoconferência",
  "Wi-Fi",
  "Impressora",
  "Cafeteira",
  "Mesa redonda",
  "Palco",
];

export default function EditRoomForm({ room }: { room: Room }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [name, setName] = useState(room.name);
  const [description, setDescription] = useState(room.description);
  const [capacity, setCapacity] = useState(String(room.capacity));
  const [photoUrl, setPhotoUrl] = useState("");
  const [photos, setPhotos] = useState<string[]>(room.photos);
  const [amenities, setAmenities] = useState<string[]>(room.amenities);

  function toggleAmenity(a: string) {
    setAmenities((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );
  }

  function addPhoto() {
    const url = photoUrl.trim();
    if (url && !photos.includes(url)) {
      setPhotos((prev) => [...prev, url]);
      setPhotoUrl("");
    }
  }

  function removePhoto(url: string) {
    setPhotos((prev) => prev.filter((p) => p !== url));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch(`/api/admin/rooms/${room.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description, capacity: Number(capacity), amenities, photos }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Erro ao atualizar sala");
      }

      router.push("/admin/salas");
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erro ao atualizar sala");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <div className="flex items-center gap-3 mb-8">
        <Link href="/admin/salas" className="text-gray-400 hover:text-gray-600 transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <h1 className="text-2xl font-bold text-gray-800">Editar Sala</h1>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {error && (
          <div className="bg-red-50 border border-red-100 text-red-600 text-sm px-4 py-3 rounded-xl">
            {error}
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">
            Nome da sala <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-300"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">
            Descrição <span className="text-red-500">*</span>
          </label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
            rows={3}
            className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-300 resize-none"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">
            Capacidade (pessoas) <span className="text-red-500">*</span>
          </label>
          <input
            type="number"
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            required
            min={1}
            max={500}
            className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-300"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Comodidades
          </label>
          <div className="flex flex-wrap gap-2">
            {AMENITIES_OPTIONS.map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => toggleAmenity(a)}
                className={`text-sm px-3 py-1.5 rounded-full border transition-all ${
                  amenities.includes(a)
                    ? "border-transparent text-white font-medium"
                    : "border-gray-200 text-gray-600 hover:border-gray-300"
                }`}
                style={amenities.includes(a) ? { backgroundColor: "#0b447b" } : {}}
              >
                {a}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">Fotos (URLs)</label>
          <div className="flex gap-2 mb-2">
            <input
              type="url"
              value={photoUrl}
              onChange={(e) => setPhotoUrl(e.target.value)}
              placeholder="https://..."
              className="flex-1 border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-300"
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addPhoto())}
            />
            <button
              type="button"
              onClick={addPhoto}
              className="px-4 py-2.5 rounded-xl text-sm font-medium text-white flex items-center gap-1.5"
              style={{ backgroundColor: "#0b447b" }}
            >
              <Plus className="w-4 h-4" /> Adicionar
            </button>
          </div>
          {photos.length > 0 && (
            <div className="space-y-2">
              {photos.map((url) => (
                <div key={url} className="flex items-center gap-2 bg-gray-50 rounded-xl px-3 py-2">
                  <img src={url} alt="" className="w-10 h-10 object-cover rounded-lg flex-shrink-0" onError={(e) => (e.currentTarget.src = "")} />
                  <span className="text-xs text-gray-500 flex-1 truncate">{url}</span>
                  <button type="button" onClick={() => removePhoto(url)} className="text-gray-400 hover:text-red-500 transition-colors">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 pt-2">
          <button
            type="submit"
            disabled={loading}
            className="px-6 py-2.5 rounded-xl text-sm font-medium text-white disabled:opacity-50"
            style={{ backgroundColor: "#0b447b" }}
          >
            {loading ? "Salvando..." : "Salvar alterações"}
          </button>
          <Link href="/admin/salas" className="px-6 py-2.5 rounded-xl text-sm font-medium text-gray-600 border border-gray-200 hover:bg-gray-50 transition-colors">
            Cancelar
          </Link>
        </div>
      </form>
    </>
  );
}
