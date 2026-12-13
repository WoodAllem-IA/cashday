import Link from "next/link";
import { LayoutDashboard, DoorOpen, CalendarCheck } from "lucide-react";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex" style={{ background: "#f8fafc" }}>
      {/* Sidebar */}
      <aside className="w-56 flex-shrink-0 text-white flex flex-col min-h-screen" style={{ backgroundColor: "#0b447b" }}>
        <div className="px-5 py-6 border-b border-blue-800">
          <p className="text-xl font-bold">lab<span style={{ color: "#bf8931" }}>.</span></p>
          <p className="text-xs text-blue-200 mt-0.5">LABSpace Admin</p>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          <Link href="/admin" className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-blue-100 hover:bg-blue-700 transition-colors">
            <LayoutDashboard className="w-4 h-4" /> Dashboard
          </Link>
          <Link href="/admin/agendamentos" className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-blue-100 hover:bg-blue-700 transition-colors">
            <CalendarCheck className="w-4 h-4" /> Agendamentos
          </Link>
          <Link href="/admin/salas" className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-blue-100 hover:bg-blue-700 transition-colors">
            <DoorOpen className="w-4 h-4" /> Salas
          </Link>
        </nav>

        <div className="px-5 py-4 border-t border-blue-800">
          <p className="text-xs text-blue-300">Lab Fecomércio RS</p>
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 overflow-auto">{children}</main>
    </div>
  );
}
