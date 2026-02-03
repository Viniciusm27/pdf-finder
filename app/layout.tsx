import type { Metadata } from "next";
import "./globals.css";
import PwaRegister from "@/components/pwa/PwaRegister";

export const metadata: Metadata = {
  title: "Biblioteca Inteligente",
  description: "Pesquisa em PDFs e planilhas salvos no navegador.",
  manifest: "/manifest.webmanifest",
  themeColor: "#0b0b0f",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Biblioteca",
  },
  icons: {
    // você vai criar esse arquivo depois
    apple: "/icons/apple-touch-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body>
        <PwaRegister />
        {children}
      </body>
    </html>
  );
}
