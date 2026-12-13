import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LABSpace — Agendamento de Salas",
  description: "Reserve salas do Lab Fecomércio RS de forma simples e rápida.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="bg-white text-gray-800 min-h-screen">{children}</body>
    </html>
  );
}
