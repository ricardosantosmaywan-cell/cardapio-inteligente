import { RoleGate } from "@/components/auth";
import { PortaoCozinha } from "@/components/quiosque-cozinha";
import { ClientOnly } from "@/components/ui";

export default function CozinhaLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClientOnly>
      {/* num aparelho autorizado entra-se com o código de cada pessoa; nos outros, com e-mail e senha */}
      <PortaoCozinha>
        <RoleGate
          tablet
          allow={["cozinha", "garcom", "dono"]}
          area="cozinha"
          exigir={[{ prefixo: "/cozinha", modulo: "mesa" }]}
          nav={[{ href: "/cozinha", label: "Pedidos", icon: "cozinha" }]}
        >
          {children}
        </RoleGate>
      </PortaoCozinha>
    </ClientOnly>
  );
}
