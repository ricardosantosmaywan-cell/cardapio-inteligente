import { RoleGate } from "@/components/auth";
import { ClientOnly } from "@/components/ui";

export default function DonoLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClientOnly>
      <RoleGate
        allow={["dono"]}
        area="dono"
        nav={[
          { href: "/dono", label: "Produtos" },
          { href: "/dono/categorias", label: "Categorias" },
          { href: "/dono/ofertas", label: "Ofertas do dia" },
          { href: "/dono/perfil", label: "Perfil da loja" },
          { href: "/dono/divulgar", label: "Link e QR do cardápio", modulo: "whatsapp" },
          { href: "/dono/mesas", label: "Mesas e QR", modulo: "mesa" },
          { href: "/dono/relatorio", label: "Relatório", modulo: "mesa" },
          { href: "/dono/equipe", label: "Equipe", modulo: "mesa" },
          { href: "/garcom", label: "Área do garçom ↗", modulo: "mesa" },
        ]}
        exigir={[
          { prefixo: "/dono/divulgar", modulo: "whatsapp" },
          { prefixo: "/dono/mesas", modulo: "mesa" },
          { prefixo: "/dono/relatorio", modulo: "mesa" },
          { prefixo: "/dono/equipe", modulo: "mesa" },
        ]}
      >
        {children}
      </RoleGate>
    </ClientOnly>
  );
}
