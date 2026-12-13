import Image from "next/image";
import Link from "next/link";

export default function Header() {
  return (
    <header className="bg-white border-b border-gray-100 shadow-sm">
      <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-2xl font-bold" style={{ color: "#0b447b" }}>
              lab
              <span style={{ color: "#bf8931" }}>.</span>
            </span>
            <span className="text-sm text-gray-400 hidden sm:block">Fecomércio RS</span>
          </div>
          <span className="text-gray-300 hidden sm:block">|</span>
          <span className="text-sm font-semibold text-gray-600 hidden sm:block">LABSpace</span>
        </Link>
        <span className="text-xs text-gray-400">Agendamento de Salas</span>
      </div>
    </header>
  );
}
