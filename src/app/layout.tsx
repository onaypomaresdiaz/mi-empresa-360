import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mi Empresa 360 | Plataforma de Gestión Empresarial Integral",
  description:
    "Plataforma profesional 'todo en uno' para emprendedores y PyMEs: punto de venta, inventarios, cotizaciones, finanzas, catálogo digital QR y asistente IA.",
  formatDetection: {
    telephone: false,
    date: false,
    email: false,
    address: false,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className="min-h-screen antialiased flex flex-col">{children}</body>
    </html>
  );
}
