import Link from "next/link";
import { Activity, ArrowUpRight, Radar, Scale, Sparkles, Trophy } from "lucide-react";

/**
 * Atalhos da home logada — ficam ABAIXO da lista de jogos.
 *
 * São server-safe (sem hook nenhum): quem já entrou vê a grade primeiro e as
 * ferramentas logo depois.
 *
 * ## Hierarquia (por que não são cinco cards iguais)
 *
 * Cinco atalhos com o mesmo peso não têm atalho nenhum — a pessoa lê os cinco e
 * escolhe nenhum. As duas ferramentas que respondem à pergunta do dia ("o que
 * tem valor agora?") vêm primeiro, em card; as três de consulta (radar,
 * desempenho, tabelas) vêm como chips numa linha. O peso visual segue a ordem
 * de uso, não a ordem alfabética.
 */
const PRIMARIOS = [
  {
    href: "/screener",
    label: "Screener",
    desc: "filtra os jogos que batem os mercados",
    icon: Radar,
  },
  {
    href: "/oportunidades",
    label: "Valor esperado",
    desc: "só o que tem EV positivo",
    icon: Sparkles,
  },
];

const SECUNDARIOS = [
  { href: "/tips-radar", label: "Tips Radar", icon: Activity },
  { href: "/desempenho", label: "Desempenho", icon: Scale },
  { href: "/hub/classificacao", label: "Tabelas", icon: Trophy },
];

export default function Atalhos() {
  return (
    <nav aria-label="Ferramentas" className="space-y-2">
      <div className="flex items-baseline justify-between gap-2 px-0.5">
        <h2 className="eyebrow">ferramentas</h2>
        <span className="text-[10px] font-bold text-mut-dim">ir direto ao que interessa</span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {PRIMARIOS.map((a) => (
          <Link
            key={a.href}
            href={a.href}
            className="group surface card-hover flex min-h-[76px] flex-col justify-between p-3"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-[10px] border border-acc/25 bg-acc/10 text-acc">
                <a.icon className="h-4 w-4" aria-hidden />
              </span>
              <ArrowUpRight
                className="h-3.5 w-3.5 shrink-0 text-mut-dim transition-colors group-hover:text-acc"
                aria-hidden
              />
            </div>
            <div className="mt-2 min-w-0">
              <p className="truncate text-[13px] font-bold leading-tight tracking-tight text-ink">{a.label}</p>
              <p className="truncate text-[11px] leading-snug text-mut">{a.desc}</p>
            </div>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {SECUNDARIOS.map((a) => (
          <Link
            key={a.href}
            href={a.href}
            className="surface-in card-hover flex min-h-11 items-center justify-center gap-1.5 px-2 text-[11px] font-bold tracking-tight text-mut hover:text-ink"
          >
            <a.icon className="h-3.5 w-3.5 shrink-0 text-acc" aria-hidden />
            <span className="truncate">{a.label}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
