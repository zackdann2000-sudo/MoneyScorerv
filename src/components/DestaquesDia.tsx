"use client";

/**
 * DESTAQUES DO DIA — feed visual do produto (King Stats-inspired, ver
 * `docs/RELATORIO_KINGSTATS_BR.md` §2.3).
 *
 * Mostra as oportunidades em que a chance do modelo é ≥ 80%, o jogo começa nas
 * próximas 48h e os DOIS times sustentam a linha (calculado por
 * `lib/destaques`, no servidor). Visual dark + verde neon, com bloqueio VIP:
 * não-assinante vê os 2 primeiros e o resto vira paywall.
 *
 * Recebe os destaques já prontos (serializáveis) — não recalcula nada.
 */
import { Sparkles, Check } from "lucide-react";
import { useApp } from "@/context/AppContext";
import PaywallCard from "@/components/PaywallCard";
import { TrustEstrelas, TrustNota } from "@/components/FaixaRisco";
import type { Destaque } from "@/lib/destaques";

const pct = (v: number) => `${Math.round(v * 100)}%`;

function horaSP(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "—";
  return new Date(t).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });
}

function Item({ d }: { d: Destaque }) {
  const o = d.oportunidade;
  return (
    <li className="rounded-xl border border-acc/30 bg-panel2/70 px-2.5 py-2">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-bold text-ink truncate">
            {o.home.name} × {o.away.name}
          </span>
          <span className="block text-[9px] text-mut truncate">
            {o.leagueName} · {horaSP(o.kickoff)}
          </span>
        </span>
        <span className="text-right shrink-0">
          <span className="block text-[10px] font-extrabold text-ink">{o.rotulo}</span>
          <span className="block text-[11px] font-extrabold text-acc tabular-nums">{pct(o.probModelo)}</span>
        </span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
        <TrustEstrelas nota={o.trust} />
        <TrustNota nota={o.trust} rotulo={o.trustRotulo} amostra={o.amostra} compacto />
        <span className="text-[9px] text-mut tabular-nums">odd {o.odd.toFixed(2)}</span>
        <span className="inline-flex items-center gap-0.5 text-[8px] font-bold text-acc">
          <Check size={9} strokeWidth={3} /> os dois sustentam
        </span>
      </div>
    </li>
  );
}

export default function DestaquesDia({ destaques }: { destaques: Destaque[] }) {
  const { vip } = useApp();
  // Não-assinante vê os 2 primeiros; o resto fica bloqueado (onde a conversão acontece).
  const visiveis = vip ? destaques : destaques.slice(0, 2);
  const bloqueados = vip ? 0 : Math.max(0, destaques.length - visiveis.length);

  return (
    <section
      aria-label="Destaques do dia"
      className="rounded-2xl border border-acc/50 bg-gradient-to-br from-acc/15 via-panel to-panel p-3 space-y-2 shadow-[0_0_22px_rgba(34,224,107,0.12)]"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wide text-acc">
          <Sparkles size={12} /> Destaques
        </h2>
        <span className="text-[9px] text-mut shrink-0">chance ≥ 80% · 48h · os dois sustentam</span>
      </div>

      {destaques.length === 0 ? (
        <p className="text-[10px] text-mut py-1">
          Nenhum destaque agora. Aparecem aqui as melhores chances das próximas 48h em que os dois times
          sustentam a linha.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {visiveis.map((d) => (
            <Item key={`${d.oportunidade.chave}:destaque`} d={d} />
          ))}
        </ul>
      )}

      {bloqueados > 0 && (
        <div className="space-y-2">
          <div className="rounded-xl border border-line bg-panel2/50 px-2.5 py-2 blur-[3px] select-none" aria-hidden>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2/5 rounded bg-line" />
              <span className="ml-auto h-2.5 w-10 rounded bg-line" />
            </div>
            <div className="mt-1.5 flex gap-1.5">
              <span className="h-2 w-14 rounded-full bg-line" />
              <span className="h-2 w-10 rounded-full bg-line" />
            </div>
          </div>
          <p className="text-center text-[10px] font-bold text-mut">
            🔒 Mais {bloqueados} destaque(s) — recurso VIP
          </p>
          <PaywallCard compacto titulo="Destaques do dia é VIP" descricao="Assine para ver todos os jogos em que os dois times sustentam a linha nas próximas 48h." />
        </div>
      )}
    </section>
  );
}
