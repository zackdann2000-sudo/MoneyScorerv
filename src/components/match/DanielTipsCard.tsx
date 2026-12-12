"use client";
import { useEffect, useState } from "react";
import { Trophy, ChevronDown, ShieldCheck, TriangleAlert } from "lucide-react";
import type { Candidato, MelhorApostaTime } from "@/lib/danielTipsScore";
import { semValorPct, ODD_VALOR_MIN } from "@/lib/valorExibicao";
import type { MercadoEdge } from "@/lib/edgeReal";
import type { AjusteRotacao } from "@/lib/riscoRotacao";

/**
 * CARD "DANIEL TIPS SCORE" — a Top 1 oportunidade do jogo.
 *
 * Regra de ouro na tela: o card só existe se o servidor devolveu um candidato
 * com amostra suficiente (`matchup.top`). Sem isso, ele DIZ que não há base —
 * não mostra pick vazio, não arredonda, não escolhe a "menos ruim".
 *
 * Fonte do número: `lib/danielTipsScore.ts` (puro), alimentado pela MESMA carga
 * de histórico do Raio-X (`team_history_cache`). Nenhuma chamada nova.
 */

type Resposta = {
  matchup?: {
    top: Candidato | null;
    alternativas: Candidato[];
    amostra: { casa: number; fora: number; h2h: number };
    semAmostra: string[];
    melhor?: { casa: MelhorApostaTime | null; fora: MelhorApostaTime | null };
  };
  /** Modelo (Dixon-Coles) × odd da Pinnacle, mercado a mercado. */
  edge?: { mercados: MercadoEdge[]; fonteOdd: string; nota: string; modelo: string | null };
  /** Risco de rotação (trap game). `null`/ausente = nenhum dos dois lados rotaciona. */
  rotacao?: AjusteRotacao | null;
  /**
   * O QUE MAIS ACONTECE NO CONFRONTO — as 3 métricas mais frequentes no H2H
   * (`lib/h2hEngine.analiseH2H`). `null` = H2H curto demais; a seção não aparece.
   */
  h2h?: { id: string; rotulo: string; acertos: number; total: number; pct: number }[] | null;
  /** Quantos confrontos diretos entraram na conta. */
  h2hJogos?: number;
  match?: { home: { name: string; short?: string }; away: { name: string; short?: string } };
  error?: string;
};

const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

/**
 * SELO + CONTA DO RISCO DE ROTAÇÃO — “trap game”.
 *
 * O motor reduziu o xG de ataque de um lado porque aquele time tem um jogo
 * decisivo em 2–4 dias (Champions, Libertadores, mata-mata). Aqui isso vira uma
 * linha de aviso e, ao expandir, a frase que o modelo usou — com a mesma
 * porcentagem, sem número novo.
 *
 * Quando o alerta existe, os mercados que ganham com rotação (Under, handicap do
 * azarão, dupla chance) sobem para o topo da lista: é a leitura que o favoritismo
 * artificial do mercado costuma ignorar.
 */
function AlertaRotacao({ rotacao, casa, fora }: { rotacao?: AjusteRotacao | null; casa?: string; fora?: string }) {
  const [aberto, setAberto] = useState(false);
  if (!rotacao?.aviso) return null;

  const lados = [
    { nome: casa || "Mandante", r: rotacao.casa },
    { nome: fora || "Visitante", r: rotacao.fora },
  ].filter((l) => l.r && l.r.fator < 1);
  const mercados = [...new Set(lados.flatMap((l) => l.r.mercados ?? []))];
  const alto = lados.some((l) => l.r.nivel === "alto");

  return (
    <div className="mt-3 rounded-2xl border border-warn/50 bg-warn/[0.09] px-2.5 py-2">
      <button
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        className="flex w-full items-center gap-1.5 text-left"
      >
        <TriangleAlert size={12} className="shrink-0 text-warn" />
        <span className="text-[10px] font-extrabold uppercase tracking-widest text-warn">
          ⚠️ Alerta de Rotação{alto ? " · risco alto" : ""}
        </span>
        <ChevronDown size={13} className={`ml-auto shrink-0 text-warn transition-transform ${aberto ? "rotate-180" : ""}`} />
      </button>

      <p className="mt-1 text-[10px] leading-snug text-mut">
        {lados.map((l) => `${l.nome}: −${Math.round((1 - l.r.fator) * 100)}% no xG ofensivo`).join(" · ")}
      </p>

      {aberto && (
        <div className="mt-1.5 space-y-1.5 border-t border-warn/30 pt-1.5">
          {lados.map((l) => (
            <p key={l.nome} className="text-[10px] leading-snug text-mut">
              <span className="font-bold text-ink/80">{l.nome}:</span> {l.r.explicacao}
            </p>
          ))}
          {mercados.length > 0 && (
            <div className="rounded-xl border border-line/60 bg-panel/60 px-2 py-1.5">
              <p className="text-[9px] font-extrabold uppercase tracking-widest text-mut">
                Melhores oportunidades com rotação
              </p>
              <ul className="mt-1 flex flex-wrap gap-1">
                {mercados.map((m) => (
                  <li
                    key={m}
                    className="rounded-full border border-acc/30 bg-acc/10 px-1.5 py-0.5 text-[9px] font-bold text-acc"
                  >
                    {m}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-[9px] leading-relaxed text-mut/70">
                Favoritismo do mercado não se sustenta quando o time poupa titulares — o valor migra para o outro lado.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Bolinhas antigo → recente: verde bateu, escuro não bateu. */
function Serie({ serie }: { serie: (0 | 1)[] }) {
  return (
    <div className="flex gap-[3px]" aria-hidden>
      {serie.map((v, i) => (
        <span
          key={i}
          className="h-1.5 w-1.5 rounded-full"
          style={{ background: v ? "var(--acc)" : "color-mix(in srgb, var(--ink) 18%, transparent)" }}
        />
      ))}
    </div>
  );
}

function Selo({ pct, comValor }: { pct: number; comValor: boolean }) {
  /* "Elite" exige valor: 96% de acerto com odd justa de 1,04 é acerto caro,
     não achado — o selo vira "Sem valor" em vez de virar troféu. */
  const elite = comValor && pct >= 85;
  const rotulo = !comValor ? "Sem valor" : elite ? "Elite" : pct >= 75 ? "Forte" : "Ok";
  return (
    <span
      className="text-[9px] font-extrabold uppercase tracking-widest px-1.5 py-0.5 rounded-full"
      style={{
        background: elite ? "color-mix(in srgb, var(--acc) 20%, transparent)" : "color-mix(in srgb, var(--ink) 8%, transparent)",
        color: elite ? "var(--acc)" : "var(--mut)",
      }}
    >
      {rotulo}
    </span>
  );
}

/**
 * "VS MERCADO" — o edge real, aberto.
 *
 * Três linhas por mercado, na ordem em que a conta acontece:
 *   odd da Pinnacle → implícita (1/odd) → probabilidade do nosso modelo → edge.
 *
 * Aparece MESMO quando o Daniel Tips Score não tem base de frequência: são
 * cálculos independentes (frequência × modelo × preço). Sem odd da Pinnacle,
 * o bloco diz que não há referência — não mostra edge zero.
 */
function VsMercado({ edge }: { edge?: { mercados: MercadoEdge[]; fonteOdd: string; nota: string } }) {
  const [aberto, setAberto] = useState(false);
  const lista = edge?.mercados ?? [];
  const melhor = lista[0] ?? null;
  const resto = lista.slice(1);

  if (!edge) return null;

  /* Sem preço de referência não há edge a explicar: em vez do bloco aberto com
     parágrafo, fica só o aviso curto (o detalhe não existe para ser mostrado). */
  if (!melhor) {
    return (
      <div className="mt-3 rounded-xl border border-line/70 bg-panel2/40 px-2 py-1.5">
        <p className="text-[9px] leading-snug text-mut">Odds de referência indisponíveis</p>
      </div>
    );
  }

  const linha = (m: MercadoEdge, destaque?: boolean) => (
    <li key={m.id} className={`rounded-xl px-2 py-1.5 ${destaque ? "bg-acc/[0.07] border border-acc/30" : "border border-transparent"}`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`text-[11px] font-bold ${destaque ? "text-ink" : "text-mut"}`}>{m.rotulo}</span>
        <span className={`text-[11px] font-extrabold tabular-nums ${m.edgePP >= 0 ? "text-acc" : "text-danger/80"}`}>
          {m.edgePP >= 0 ? "+" : ""}
          {m.edgePP} p.p.
        </span>
      </div>
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9px] text-mut tabular-nums">
        <span>
          {edge.fonteOdd} <span className="font-bold text-ink/80">@{m.odd.toFixed(2)}</span> · implícita {m.implicita}%
        </span>
        <span className="text-mut/50">·</span>
        <span>
          Modelo <span className="font-bold text-ink/80">{m.probModelo}%</span>
        </span>
        {m.divergencia.aviso && <span className="text-warn">· linha em fuga</span>}
      </div>
    </li>
  );

  return (
    <div className="mt-3 rounded-2xl border border-line/70 px-2.5 py-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[9px] font-extrabold uppercase tracking-widest text-mut">VS Mercado · edge real</p>
        <span className="rounded-full bg-acc/15 px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-widest text-acc">
          {edge.fonteOdd}
        </span>
      </div>

      <ul className="mt-1">
        {linha(melhor, true)}
        {aberto && resto.map((m) => linha(m))}
      </ul>

      {resto.length > 0 && (
        <button
          onClick={() => setAberto((v) => !v)}
          aria-expanded={aberto}
          className="mt-1 flex w-full items-center justify-between rounded-lg px-2 py-1 text-[9px] font-extrabold uppercase tracking-widest text-mut transition-colors hover:text-ink"
        >
          {aberto ? "Ocultar mercados" : `Ver os ${resto.length} outros mercados`}
          <ChevronDown size={12} className={`transition-transform ${aberto ? "rotate-180" : ""}`} />
        </button>
      )}

      {aberto && melhor.divergencia.aviso && (
        <p className="mt-1 px-2 text-[9px] leading-snug text-warn">{melhor.divergencia.aviso}</p>
      )}

      <p className="mt-1.5 px-2 text-[9px] leading-relaxed text-mut/70">{edge.nota}</p>
    </div>
  );
}

/**
 * ÚLTIMOS 10 JOGOS — o que cada time costuma fazer.
 *
 * Uma linha por lado, com a métrica mais consistente do time na janela e o IC
 * de Wilson 95% (o mesmo `wilsonPct` do motor). O IC é o freio: 8/10 tem piso
 * perto de 49%, e o card diz isso em vez de vender 80% como certeza.
 */
function MelhorPorTime({
  casa,
  fora,
  nomeCasa,
  nomeFora,
}: {
  casa?: MelhorApostaTime | null;
  fora?: MelhorApostaTime | null;
  nomeCasa?: string;
  nomeFora?: string;
}) {
  const lados = [
    { nome: nomeCasa || "Mandante", a: casa ?? null },
    { nome: nomeFora || "Visitante", a: fora ?? null },
  ];
  if (!lados.some((l) => l.a)) return null;

  return (
    <div className="mt-3 rounded-2xl border border-line/70 px-2.5 py-2">
      <p className="text-[9px] font-extrabold uppercase tracking-widest text-mut">
        Últimos 10 · o que cada time costuma fazer
      </p>
      <ul className="mt-1 divide-y divide-line/40">
        {lados.map((l) => (
          <li key={l.nome} className="flex items-center justify-between gap-2 py-1.5">
            <span className="min-w-0">
              <span className="block truncate text-[11px] font-bold text-ink">{l.nome}</span>
              {l.a ? (
                <span className="block truncate text-[9px] text-mut">
                  {l.a.rotulo} · mais de {fmt(l.a.linha)} · média {fmt(l.a.media)}
                </span>
              ) : (
                <span className="block text-[9px] text-mut/70">Sem 5 jogos com esta métrica — não publicamos.</span>
              )}
            </span>
            {l.a && (
              <span className="shrink-0 text-right">
                <span className="block text-[11px] font-extrabold tabular-nums text-ink">
                  {l.a.acertos}/{l.a.amostra}
                  <span className="ml-1 text-[10px] font-bold text-acc">{l.a.pct}%</span>
                </span>
                {l.a.ic && (
                  <span className="block text-[9px] tabular-nums text-mut/70">
                    IC 95%: {l.a.ic.low}–{l.a.ic.high}%
                  </span>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * CONFRONTO DIRETO — as 3 coisas que mais acontecem no H2H.
 *
 * Cada linha é contagem de jogos reais (`acertos/total`). Sem H2H suficiente a
 * função do motor devolve `null` e esta seção simplesmente não existe.
 */
function H2HInsights({
  jogos,
  total,
}: {
  jogos?: { id: string; rotulo: string; acertos: number; total: number; pct: number }[] | null;
  total?: number;
}) {
  if (!jogos?.length) return null;
  return (
    <div className="mt-3 rounded-2xl border border-line/70 px-2.5 py-2">
      <p className="flex items-center justify-between gap-2 text-[9px] font-extrabold uppercase tracking-widest text-mut">
        <span>Confronto direto · o que mais acontece</span>
        {total != null && total > 0 && <span className="text-mut/60">{total} jogos</span>}
      </p>
      <ul className="mt-1 space-y-1">
        {jogos.map((h, i) => (
          <li key={h.id} className="flex items-center gap-2">
            <span className="w-3 shrink-0 text-[9px] font-extrabold tabular-nums text-mut/60">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate text-[11px] font-bold text-ink">{h.rotulo}</span>
            <span className="shrink-0 text-[10px] tabular-nums text-mut">
              {h.acertos}/{h.total}
            </span>
            <span className="w-8 shrink-0 text-right text-[10px] font-extrabold tabular-nums text-acc">
              {h.pct}%
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[9px] leading-relaxed text-mut/70">
        Frequência nos confrontos diretos — histórico, não previsão.
      </p>
    </div>
  );
}

export default function DanielTipsCard({ matchId, league }: { matchId: string; league: string }) {
  const [d, setD] = useState<Resposta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aberto, setAberto] = useState(false);
  const [linhasAbertas, setLinhasAbertas] = useState(false);

  useEffect(() => {
    let on = true;
    fetch(`/api/matches/${matchId}/perfil-confronto?league=${league}`)
      .then((r) => r.json())
      .then((j: Resposta) => {
        if (!on) return;
        if (j.error) setErro(j.error);
        else setD(j);
      })
      .catch(() => on && setErro("sem conexão"));
    return () => {
      on = false;
    };
  }, [matchId, league]);

  if (erro) return null;

  if (!d) {
    return (
      <div className="glass rounded-3xl p-4">
        <div className="skeleton h-4 w-32 rounded-lg mb-2" />
        <div className="skeleton h-8 w-3/4 rounded-lg" />
      </div>
    );
  }

  const m = d.matchup;
  const top = m?.top ?? null;

  /* Sem base suficiente: o card existe para DIZER isso. */
  if (!top) {
    return (
      <div className="glass-card rounded-3xl p-4">
        <p className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest text-mut">
          <Trophy size={12} /> Daniel Tips Score
        </p>
        <p className="mt-1.5 text-sm font-bold text-ink">Sem oportunidade com base suficiente</p>
        <p className="text-[11px] text-mut mt-0.5">
          Nenhuma das seis métricas tem 5 jogos de amostra nos dois lados. Preferimos não publicar a inventar.
        </p>
        <AlertaRotacao rotacao={d.rotacao} casa={d.match?.home?.name} fora={d.match?.away?.name} />
        <MelhorPorTime
          casa={m?.melhor?.casa ?? null}
          fora={m?.melhor?.fora ?? null}
          nomeCasa={d.match?.home?.short || d.match?.home?.name}
          nomeFora={d.match?.away?.short || d.match?.away?.name}
        />
        <H2HInsights jogos={d.h2h} total={d.h2hJogos} />
        <VsMercado edge={d.edge} />
      </div>
    );
  }

  const escopo = top.escopo === "jogo" ? "no jogo" : top.escopo === "casa" ? d.match?.home?.short || d.match?.home?.name : d.match?.away?.short || d.match?.away?.name;
  const rotulo = `${top.rotulo} · Mais de ${fmt(top.linha)}`;

  /* Valor mínimo na vitrine: 90%+ de acerto paga odd justa abaixo de 1,19.
     A linha continua na tela (o dado é real), mas sem selo de destaque e com
     o motivo dito — esconder o motivo seria pior que não mostrar o card. */
  const topComValor = !semValorPct(top.pct);
  const alternativasTodas = m?.alternativas ?? [];
  const alternativas = alternativasTodas.filter((c) => !semValorPct(c.pct));
  const alternativasOcultas = alternativasTodas.length - alternativas.length;

  return (
    <section className="relative overflow-hidden rounded-3xl glass-card p-0.5" aria-label="Daniel Tips Score">
      {/* borda luminosa sutil — some no tema claro para não virar ruído */}
      <div
        className="pointer-events-none absolute inset-0 opacity-70"
        style={{
          background:
            "radial-gradient(120% 80% at 0% 0%, color-mix(in srgb, var(--acc) 22%, transparent), transparent 60%)",
        }}
      />
      <div className="relative rounded-[22px] p-4">
        <div className="flex items-start justify-between gap-2">
          <p className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest text-acc">
            <Trophy size={13} /> Daniel Tips Score
          </p>
          <Selo pct={top.pct} comValor={topComValor} />
        </div>

        <h3 className="mt-2 font-display text-xl font-extrabold leading-tight text-ink">{rotulo}</h3>

        <p className="mt-1 text-[11px] text-mut">
          {top.acertos} de {top.amostra} jogos · {escopo} · média {fmt(top.media)} por jogo
        </p>

        <div className="mt-3 flex items-end justify-between gap-3">
          <div>
            <p className="font-display text-3xl font-extrabold leading-none text-ink tabular-nums">
              {top.pct}
              <span className="text-base align-super">%</span>
            </p>
            <p className="text-[9px] font-bold uppercase tracking-widest text-mut mt-0.5">acerto observado</p>
            {/* O freio: com 10 jogos, 80% pode ser 49%. Mostrar o IC é o que
                diferencia este card de uma promessa de tipster. */}
            {top.ic && (
              <p className="mt-1 text-[10px] font-semibold text-mut tabular-nums">
                IC 95%: {top.ic.low}–{top.ic.high}%
              </p>
            )}
            {!topComValor && (
              <p className="mt-1.5 max-w-[240px] rounded-lg border border-line/70 bg-panel2/50 px-2 py-1 text-[9px] leading-snug text-mut">
                Acerto alto, preço baixo: acima de 90% a odd justa fica abaixo de{" "}
                {ODD_VALOR_MIN.toFixed(2).replace(".", ",")} — sem valor real, por isso não vai como Elite.
              </p>
            )}
          </div>
          <div className="text-right">
            <Serie serie={top.serie} />
            <p className="text-[9px] text-mut mt-1">antigo → recente</p>
          </div>
        </div>

        {top.h2h && (
          <p className="mt-2 flex items-center gap-1 text-[10px] font-bold text-acc2">
            <ShieldCheck size={11} /> H2H confirma: {top.h2h.acertos}/{top.h2h.amostra} confrontos passaram a linha
          </p>
        )}

        {/* Trap game: o time pode entrar misto. O aviso vem antes das
            alternativas porque muda qual mercado faz sentido. */}
        <AlertaRotacao rotacao={d.rotacao} casa={d.match?.home?.name} fora={d.match?.away?.name} />

        {/* HIERARQUIA DO RAIO-X: o veredito já é o topo deste card. Abaixo dele
            vem o que cada time costuma fazer e, na base, o confronto direto. */}
        <MelhorPorTime
          casa={m?.melhor?.casa ?? null}
          fora={m?.melhor?.fora ?? null}
          nomeCasa={d.match?.home?.short || d.match?.home?.name}
          nomeFora={d.match?.away?.short || d.match?.away?.name}
        />
        <H2HInsights jogos={d.h2h} total={d.h2hJogos} />

        {/* Transparência da escada: por que 5.5 e não 6.5. */}
        {top.linhas.length > 0 && (
          <>
            <button
              onClick={() => setLinhasAbertas((v) => !v)}
              aria-expanded={linhasAbertas}
              className="mt-2 flex w-full items-center justify-between rounded-xl border border-line/70 px-2.5 py-1.5 text-[10px] font-extrabold uppercase tracking-widest text-mut transition-colors hover:text-ink"
            >
              {linhasAbertas ? "Ocultar linhas" : "Ver todas as linhas"}
              <ChevronDown size={13} className={`transition-transform ${linhasAbertas ? "rotate-180" : ""}`} />
            </button>
            {linhasAbertas && (
              <ul className="mt-1.5 space-y-1">
                {top.linhas.map((l) => {
                  const escolhida = l.linha === top.linha;
                  return (
                    <li
                      key={l.linha}
                      className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1 ${
                        escolhida ? "bg-acc/10 border border-acc/40" : "border border-transparent"
                      }`}
                    >
                      <span className={`text-[11px] font-bold tabular-nums ${escolhida ? "text-ink" : "text-mut"}`}>
                        Mais de {fmt(l.linha)}
                      </span>
                      <span className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] tabular-nums text-mut">
                          {l.acertos}/{l.amostra}
                        </span>
                        <span
                          className={`text-[10px] font-extrabold tabular-nums w-9 text-right ${
                            l.passa ? "text-acc" : "text-danger/80"
                          }`}
                        >
                          {l.pct}%
                        </span>
                        <span className="text-[9px] w-8 text-right text-mut/70">{l.passa ? "ok" : "baixo"}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            {linhasAbertas && (
              <p className="mt-1 text-[9px] text-mut/70">
                A linha escolhida é a mais alta que mantém 70% de acerto — não a que daria o maior número.
              </p>
            )}
          </>
        )}

        {alternativas.length > 0 && (
          <>
            <button
              onClick={() => setAberto((v) => !v)}
              aria-expanded={aberto}
              className="mt-3 flex w-full items-center justify-between rounded-xl border border-line/70 px-2.5 py-1.5 text-[10px] font-extrabold uppercase tracking-widest text-mut transition-colors hover:text-ink"
            >
              {aberto ? "Ocultar" : `${alternativas.length} alternativas`}
              <ChevronDown size={13} className={`transition-transform ${aberto ? "rotate-180" : ""}`} />
            </button>

            {aberto && (
              <ul className="mt-1.5 divide-y divide-line/40">
                {alternativas.map((c, i) => (
                  <li key={`${c.metrica}-${c.escopo}-${c.linha}-${i}`} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="min-w-0">
                      <span className="block truncate text-[11px] font-bold text-ink">
                        {c.rotulo} · +{fmt(c.linha)}
                      </span>
                      <span className="block text-[9px] text-mut">
                        {c.escopo === "jogo" ? "jogo" : c.escopo === "casa" ? "casa" : "fora"} · média {fmt(c.media)}
                      </span>
                    </span>
                    <span className="shrink-0 text-[11px] font-extrabold tabular-nums text-ink">
                      {c.acertos}/{c.amostra}
                      <span className="ml-1 text-[9px] font-bold text-mut">{c.pct}%</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        {alternativasOcultas > 0 && (
          <p className="mt-1.5 text-[9px] leading-snug text-mut/70">
            {alternativasOcultas} linha{alternativasOcultas === 1 ? "" : "s"} com acerto acima de 90% ficou fora das
            alternativas por não ter valor na odd justa.
          </p>
        )}

        <VsMercado edge={d.edge} />

        <p className="mt-3 text-[9px] leading-relaxed text-mut/80">
          Frequência observada dos últimos 10 jogos — não é previsão nem garantia. Mínimo de 5 jogos por métrica.
        </p>
      </div>
    </section>
  );
}
