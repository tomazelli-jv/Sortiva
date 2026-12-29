import "./globals.css";
export const metadata = {
  icons: { icon: "/favicon.svg" },
  title: "Sortiva | Sorteios ao vivo",
  description: "Acompanhe os sorteios e consulte os resultados.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
