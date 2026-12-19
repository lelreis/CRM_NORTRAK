import type { Metadata } from "next";
import { Fraunces, Inter } from "next/font/google";
import { arquivoMarca, empresa } from "@/lib/empresa";
import { variaveisTema } from "@/lib/tema";
import { EmpresaProvider } from "@/components/empresa-context";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", weight: ["400", "600"] });

export async function generateMetadata(): Promise<Metadata> {
  const e = empresa();
  return {
    title: { default: e.nome, template: `%s · ${e.nomeCurto}` },
    description: e.descricao || `Painel administrativo · ${e.nome}`,
    icons: { icon: "/marca/favicon", apple: "/marca/favicon" },
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const e = empresa();
  return (
    <html lang="pt-BR" className={`${inter.variable} ${fraunces.variable}`}>
      <head>
        {/* cores da marca (empresa/empresa.json) */}
        <style dangerouslySetInnerHTML={{ __html: variaveisTema(e.cores) }} />
      </head>
      <body>
        <EmpresaProvider
          valor={{
            nome: e.nome,
            nomeCurto: e.nomeCurto,
            descricao: e.descricao,
            emailExemplo: e.emailExemplo,
            temLogo: !!arquivoMarca("logo"),
            origens: e.origens,
            motivosCancelamento: e.motivosCancelamento,
          }}
        >
          {children}
        </EmpresaProvider>
      </body>
    </html>
  );
}
