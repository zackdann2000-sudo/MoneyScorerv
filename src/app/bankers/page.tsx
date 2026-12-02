import Link from "next/link";
import { Crown, Download, FileSpreadsheet, Info, Target, TriangleAlert } from "lucide-react";
import { analisarOportunidades, type OportunidadeValor } from "@/lib/opportunitiesEngine";
import { dadosBankers, hojeEmSP, type DadosBankers } from "@/lib/bankersLedger";
import {
  AMOSTRA_MINIMA_FAIXA,
  BANKER_PROB_MIN,
  BANKER_TRUST_MIN,
  ehBanker,
  type LinhaConfianca,
} from "@/lib/bankers";
import { TrustNota, FaixaTagDeOdd } from "@/components/FaixaRisco";
import { SourceFoot } from "@/components/ui";

/**
 * /bankers — o topo da régua de confiança, com prova.
 *
 * Duas metades, de propósito:
 *
 *  1. **Ao vivo** — o que o motor classifica como Banker nos jogos de hoje
 *     (TRUST ≥ 9). É o que o usuário pode usar agora.
 *  2. **Prova** — o mesmo recorte medido no ledger (`value_bet_history`):
 *     quantos foram, quantos fecharam, acerto e ROI por faixa de confiança, e
 *     os dois downloads (CSV/Excel) sem cadastro.
 *
 * Nenhum número aqui é estimado: o bloco ao vivo vem de `analisarOportunidades`
 * (o mesmo motor do resto do app) e o bloco de prova vem do banco. Quando não há
 * amostra, a tela diz que não há — nunca publica 2 acertos em 3 como "67%".
 */

export const revalidate = 600;

export const metadata = {
  title: "Bankers — palpites de confiança 9+ | GreenScore",
  description:
    "Os palpites que o modelo classifica com TRUST 9 ou mais, o acerto medido por faixa de confiança e o histórico completo para download.",
};

const pct = (v: number | null): string => (v == null ? "—" : `${v.toFixed(1).replace(".", ",")}%`);
const num = (v: number | null, casas = 1): string => (v == null ? "—" : v.toFixed(casas).replace(".", ","));

/** Card de KPI da faixa de prova. */
function Kpi({ valor, rotulo, detalhe, cor }: { valor: string; rotulo: string; detalhe?: string; cor?: string }) {
  return (
    <div className="rounded-xl bg-panel2 p-2.5">
      <p className={`font-display text-xl font-bold tabular-nums leading-none ${cor ?? "text-ink"}`}>{valor}</p>
      <p className="mt-1 text-[9px] font-extrabold uppercase tracking-wide text-mut">{rotulo}</p>
      {detalhe && <p className="mt-0.5 text-[9px] leading-snug text-mut/80">{detalhe}</p>}
    </div>
  );
}

/** Linha de Banker do ledger (já resolvido ou pendente). */
function LinhaLedger({ p }: { p: DadosBankers["hoje"][number] }) {
  const selo =
    p.status === "green"
      ? { texto: "GREEN", classe: "bg-acc/15 text-acc" }
      : p.status === "red"
        ? { texto: "RED", classe: "bg-danger/15 text-danger" }
        : { texto: "PENDENTE", classe: "bg-panel2 text-mut" };

  return (
    <Link
      href={`/jogos/${p.matchId}?tab=money-tips`}
      className="flex items-center gap-2 border-b border-line/50 py-2 text-[11px] last:border-0"
    >
      <span className="w-11 shrink-0 text-mut">{p.matchDate.slice(8, 10)}/{p.matchDate.slice(5, 7)}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-bold">
          {p.homeName} <span className="text-mut">x</span> {p.awayName}
        </p>
        <p className="truncate text-[10px] text-mut">
          {p.leagueName} · {p.rotulo || p.mercado}
          {p.odd != null ? ` @${p.odd.toFixed(2)}` : " · sem odd"}
          {p.homeScore != null && p.awayScore != null ? ` · placar ${p.homeScore}-${p.awayScore}` : ""}
        </p>
      </div>
      <TrustNota nota={p.trust} compacto />
      <span className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-extrabold ${selo.classe}`}>{selo.texto}</span>
    </Link>
  );
}

/** Card do Banker calculado agora pelo motor (jogo de hoje). */
function CardAoVivo({ o }: { o: OportunidadeValor }) {
  return (
    <Link
      href={`/jogos/${o.matchId}?league=${encodeURIComponent(o.league)}&tab=money-tips`}
      className="block rounded-xl border border-line bg-panel p-2.5 transition-colors hover:border-acc/60"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 truncate text-[12px] font-bold">
          {o.home.name} <span className="text-mut">x</span> {o.away.name}
        </p>
        <TrustNota nota={o.trust} rotulo={o.trustRotulo} amostra={o.amostra} compacto />
      </div>
      <p className="mt-0.5 truncate text-[10px] text-mut">
        {o.leagueName} · {o.kickoff}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-1.5">
        <span className="rounded-md bg-acc/15 px-1.5 py-0.5 text-[10px] font-black text-acc">{o.rotulo}</span>
        <span className="text-[11px] font-bold tabular-nums">@{o.odd.toFixed(2)}</span>
        <span className="text-[10px] text-mut">
          prob. {Math.round(o.probModelo * 100)}% · EV {o.evPct > 0 ? "+" : ""}
          {o.evPct.toFixed(1)}%
        </span>
        <FaixaTagDeOdd odd={o.odd} prob={o.probModelo} />
      </div>
    </Link>
  );
}

/** Tabela de calibração: acerto por faixa de TRUST. */
function TabelaFaixas({ faixas }: { faixas: LinhaConfianca[] }) {
  const visiveis = faixas.filter((f) => f.picks > 0);
  if (!visiveis.length) return null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] border-collapse text-[11px]">
        <thead>
          <tr className="text-[9px] uppercase tracking-wide text-mut">
            <th className="py-1.5 text-left font-extrabold">Faixa de TRUST</th>
            <th className="py-1.5 text-right font-extrabold">Picks</th>
            <th className="py-1.5 text-right font-extrabold">Liquidadas</th>
            <th className="py-1.5 text-right font-extrabold">Acerto</th>
            <th className="py-1.5 text-right font-extrabold">ROI</th>
            <th className="py-1.5 text-right font-extrabold">Lucro</th>
            <th className="py-1.5 text-right font-extrabold">Odd méd.</th>
          </tr>
        </thead>
        <tbody>
          {visiveis.map((f) => (
            <tr key={f.key} className={`border-t border-line/50 ${f.banker ? "bg-acc/[0.07]" : ""}`}>
              <td className="py-1.5">
                <span className="flex items-center gap-1">
                  {f.banker && <Crown size={11} className="shrink-0 text-warn" />}
                  <span className={f.banker ? "font-bold text-ink" : ""}>{f.rotulo}</span>
                </span>
              </td>
              <td className="py-1.5 text-right tabular-nums">{f.picks}</td>
              <td className="py-1.5 text-right tabular-nums">{f.liquidadas}</td>
              <td className="py-1.5 text-right tabular-nums font-bold">
                {f.acerto != null ? pct(f.acerto) : `aguardando ${f.faltamParaPublicar}`}
              </td>
              <td className={`py-1.5 text-right tabular-nums ${f.roi == null ? "text-mut" : f.roi > 0 ? "text-acc" : "text-danger"}`}>
                {f.roi != null ? `${f.roi > 0 ? "+" : ""}${pct(f.roi)}` : "—"}
              </td>
              <td className={`py-1.5 text-right tabular-nums ${f.lucro > 0 ? "text-acc" : f.lucro < 0 ? "text-danger" : "text-mut"}`}>
                {f.lucro > 0 ? "+" : ""}
                {num(f.lucro, 2)}u
              </td>
              <td className="py-1.5 text-right tabular-nums">{num(f.oddMedia, 2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function BankersPage() {
  const hoje = hojeEmSP();

  /* Os dois blocos são independentes: o motor pode falhar e a prova continua
     de pé (e vice-versa). Nenhum `catch` inventa dado — ele esvazia o bloco. */
  const [ledger, motor] = await Promise.all([
    dadosBankers({ hoje }).catch(() => null),
    analisarOportunidades({ date: hoje, maxMatches: 12 }).catch(() => null),
  ]);

  const aoVivo: OportunidadeValor[] = (motor?.oportunidades ?? [])
    .filter((o) => ehBanker({ trust: o.trust, probModelo: o.probModelo }))
    .sort((a, b) => b.trust - a.trust)
    .slice(0, 12);

  const b = ledger?.resumo.bankers;
  const g = ledger?.resumo.geral;

  return (
    <div>
      <div className="flex items-start gap-2">
        <Crown className="mt-0.5 shrink-0 text-warn" size={26} />
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold uppercase leading-none tracking-wide">Bankers</h1>
          <p className="mt-1 text-[10px] text-mut">
            TRUST ≥ {BANKER_TRUST_MIN.toFixed(1)} · ou probabilidade ≥ {Math.round(BANKER_PROB_MIN * 100)}% quando a nota não
            foi gravada
          </p>
        </div>
      </div>

      {/* ---------------- Bloco 1: o que é Banker, em uma linha ---------------- */}
      <div className="mt-3 rounded-2xl border border-line bg-panel p-3">
        <p className="flex items-center gap-1.5 text-[11px] font-bold text-ink">
          <Info size={13} className="shrink-0 text-acc" /> O recorte mais rígido da régua
        </p>
        <p className="mt-1 text-[11px] leading-snug text-mut">
          Banker é a pick cujo <b className="text-ink">TRUST</b> (nota 0–10 que combina probabilidade do modelo, EV e tamanho
          da amostra) chega a 9. É um recorte do mesmo ledger do{" "}
          <Link href="/desempenho" className="font-bold text-acc">
            Track Record
          </Link>
          , não um segundo histórico: cada pick é liquidada uma vez e aparece nos dois lugares. Por isso dá para comparar
          Banker × Geral na mesma tela — se o recorte rígido não acertar mais que o conjunto, o número mostra isso.
        </p>
      </div>

      {/* ---------------- Bloco 2: ao vivo (motor, hoje) ---------------- */}
      <div className="mt-3 rounded-2xl border border-acc/35 bg-gradient-to-br from-acc/[0.10] to-panel p-3">
        <div className="flex items-baseline justify-between gap-2">
          <p className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wide text-acc">
            <Target size={12} /> Bankers de hoje (ao vivo)
          </p>
          <p className="text-[9px] font-bold text-mut">{aoVivo.length} jogo{aoVivo.length === 1 ? "" : "s"}</p>
        </div>

        {aoVivo.length > 0 ? (
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {aoVivo.map((o) => (
              <CardAoVivo key={o.chave} o={o} />
            ))}
          </div>
        ) : (
          <p className="mt-2 rounded-xl bg-panel2 p-3 text-[11px] leading-snug text-mut">
            {motor
              ? `O motor não classificou nenhum jogo de hoje como Banker (corte ${BANKER_TRUST_MIN.toFixed(1)}). O corte é severo de propósito: em dia fraco pode não sobrar nenhum. As oportunidades de valor continuam em `
              : "O motor não respondeu agora (fonte de dados instável). O bloco de prova abaixo vem do banco e continua válido: "}
            <Link href="/oportunidades" className="font-bold text-acc">
              Oportunidades +EV
            </Link>
            .
          </p>
        )}
      </div>

      {/* ---------------- Bloco 3: prova no ledger ---------------- */}
      <div className="mt-3 rounded-2xl border border-line bg-panel p-3">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-[10px] font-black uppercase tracking-wide text-mut">Prova · ledger liquidado</p>
          <p className="text-[9px] font-bold text-mut">{ledger?.lidas ?? 0} pick(s) no histórico</p>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          <Kpi
            valor={b?.acerto != null ? pct(b.acerto) : "—"}
            rotulo="Acerto Banker"
            detalhe={b?.acerto != null ? `${b.greens}/${b.liquidadas}` : b ? `aguardando ${b.faltamParaPublicar} de ${AMOSTRA_MINIMA_FAIXA}` : "sem leitura"}
            cor={b?.acerto != null && b.acerto >= 50 ? "text-acc" : undefined}
          />
          <Kpi
            valor={b?.roi != null ? `${b.roi > 0 ? "+" : ""}${pct(b.roi)}` : "—"}
            rotulo="ROI Banker"
            detalhe="stake fixa de 1 unidade"
            cor={b?.roi == null ? undefined : b.roi > 0 ? "text-acc" : "text-danger"}
          />
          <Kpi
            valor={g?.acerto != null ? pct(g.acerto) : "—"}
            rotulo="Acerto geral"
            detalhe={g ? `${g.greens}/${g.liquidadas} liquidadas` : undefined}
          />
          <Kpi valor={b != null ? String(b.picks) : "—"} rotulo="Picks Banker" detalhe={b ? `${b.pendentes} pendente(s)` : undefined} />
        </div>

        {b && b.acerto == null && (
          <p className="mt-2 flex items-start gap-1.5 rounded-xl bg-warn/10 p-2 text-[10px] font-semibold leading-snug text-warn">
            <TriangleAlert size={12} className="mt-0.5 shrink-0" />
            Ainda não publicamos taxa de acerto de Banker: faltam {b.faltamParaPublicar} liquidação(ões) para chegar a{" "}
            {AMOSTRA_MINIMA_FAIXA}. Publicar 2 acertos em 3 como “67%” seria o oposto de track record.
          </p>
        )}

        <div className="mt-3">
          <p className="mb-1 text-[10px] font-bold uppercase text-mut">Calibração por faixa de confiança</p>
          {ledger && ledger.resumo.faixas.some((f) => f.picks > 0) ? (
            <TabelaFaixas faixas={ledger.resumo.faixas} />
          ) : (
            <p className="rounded-xl bg-panel2 p-3 text-[11px] text-mut">
              O ledger ainda não tem pick com nota de TRUST congelada. As próximas picks registradas entram aqui com a
              nota do momento da publicação.
            </p>
          )}
        </div>

        {/* Downloads: os mesmos arquivos para visitante e assinante. */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <a
            href="/api/bankers/export?formato=csv"
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel2 px-2.5 py-1.5 text-[10px] font-extrabold text-ink transition-colors hover:border-acc hover:text-acc"
            download
          >
            <Download size={12} /> Bankers em CSV
          </a>
          <a
            href="/api/bankers/export?formato=xlsx"
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel2 px-2.5 py-1.5 text-[10px] font-extrabold text-ink transition-colors hover:border-acc hover:text-acc"
            download
          >
            <FileSpreadsheet size={12} /> Bankers em Excel
          </a>
          <span className="text-[9px] text-mut">Sem cadastro. Inclui odd, TRUST, CLV, resultado e placar.</span>
        </div>
      </div>

      {/* ---------------- Bloco 4: listas ---------------- */}
      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="rounded-2xl border border-line bg-panel p-3">
          <p className="text-[10px] font-black uppercase tracking-wide text-mut">Bankers com jogo aberto</p>
          {(ledger?.hoje.length ?? 0) > 0 ? (
            <div className="mt-1">
              {ledger!.hoje.map((p) => (
                <LinhaLedger key={p.id} p={p} />
              ))}
            </div>
          ) : (
            <p className="mt-2 rounded-xl bg-panel2 p-3 text-[11px] leading-snug text-mut">
              Nenhum Banker pendente no ledger agora. Quando o motor registrar uma pick com TRUST 9+, ela aparece aqui
              antes do apito — com a odd publicada e congelada.
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-line bg-panel p-3">
          <p className="text-[10px] font-black uppercase tracking-wide text-mut">Últimos Bankers resolvidos</p>
          {(ledger?.recentes.length ?? 0) > 0 ? (
            <div className="mt-1">
              {ledger!.recentes.map((p) => (
                <LinhaLedger key={p.id} p={p} />
              ))}
            </div>
          ) : (
            <p className="mt-2 rounded-xl bg-panel2 p-3 text-[11px] leading-snug text-mut">
              Nada resolvido neste recorte ainda. Palpite errado não é apagado: ele entra na lista, na taxa do dia e no
              arquivo baixado.
            </p>
          )}
        </div>
      </div>

      <p className="mt-3 text-[10px] leading-snug text-mut">
        Bankers e Geral saem do mesmo arquivo, então não têm como se contradizer. Nota de TRUST só existe para pick
        registrada com o motivo congelado; nas anteriores a régua usa a probabilidade do modelo e a planilha mostra a
        coluna TRUST vazia em vez de nota inventada.
      </p>

      <SourceFoot
        fonte="Ledger próprio (value_bet_history) + motor dc-poisson-1.0"
        extra="Resolução pelo placar final · adiado/cancelado sai da conta em vez de virar derrota"
      />
    </div>
  );
}
