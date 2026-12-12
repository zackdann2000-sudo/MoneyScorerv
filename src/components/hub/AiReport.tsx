"use client";

/**
 * Card "Relatório IA" — a peça final da aba "IA Analista".
 *
 * Duas camadas, duas leituras:
 *
 *  1. O TEXTO DO EDITOR é o relatório principal (título, lead, contexto,
 *     leitura, recomendação, o que pode dar errado). É o que o assinante lê.
 *  2. O JSON DO QUANT fica atrás de um bloco retrátil ("Ver Análise
 *     Quantitativa"). Quem quer conferir a conta — mercado, times, modelo,
 *     edge, confiança, veredito — abre ali e vê os mesmos números que o editor
 *     recebeu, sem passar pela prosa.
 *
 * Sem relatório das duas camadas (chave de LLM ausente, falha de provedor,
 * jogo de demonstração) o card cai no texto determinístico de
 * `@/lib/hub/aiReport`, que é calculado a partir do motor e nunca inventa nada.
 *
 * Componente bobo de propósito: nenhuma regra mora aqui. O freio de mão
 * (confiança < 60 → sem aposta) é aplicado em `normalizarQuant`, no servidor.
 */
import { useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react";
import type { RelatorioIA } from "@/lib/hub/aiReport";
import type { RelatorioAnalista } from "@/lib/hub/analystReport";
import { BLOCOS_QUANT, type BlocoTime, type QuantAnalysis } from "@/lib/hub/analystTypes";

const pct = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);
const num = (v: number | null, casas = 2) => (v == null ? "—" : v.toFixed(casas));

/** Linha "rótulo | valor" do bloco do quant. */
function Linha({ rotulo, valor }: { rotulo: string; valor: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 py-0.5">
      <span className="text-[9px] uppercase text-mut shrink-0 w-24 leading-tight pt-0.5">{rotulo}</span>
      <span className="text-[11px] text-ink leading-snug flex-1 min-w-0">{valor || "—"}</span>
    </div>
  );
}

function Bloco({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-panel2 px-2 py-1.5">
      <p className="text-[9px] font-extrabold uppercase tracking-wide text-acc mb-1">{titulo}</p>
      {children}
    </div>
  );
}

function LadoTime({ nome, t }: { nome: string; t: BlocoTime }) {
  return (
    <Linha
      rotulo={nome}
      valor={
        <span className="tabular-nums">
          xG {num(t.xg_for_10)} / contra {num(t.xg_against_10)} · forma {t.forma ?? "—"} · descanso{" "}
          {t.descanso_dias == null ? "—" : `${t.descanso_dias}d`}
          {t.desfalques.length ? ` · desfalques: ${t.desfalques.join("; ")}` : ""}
        </span>
      }
    />
  );
}

/** Os seis blocos do quant, do jeito que o analista sênior confere. */
function AnaliseQuantitativa({ quant, casa, fora }: { quant: QuantAnalysis; casa: string; fora: string }) {
  const m = quant.mercado;
  const mo = quant.modelo;
  const e = quant.edge;
  const v = quant.veredito;

  return (
    <div className="mt-2 space-y-1.5">
      <Bloco titulo="Mercado">
        <Linha
          rotulo="Principal"
          valor={
            m.mercado_principal
              ? `${m.mercado_principal}${m.selecao ? ` · ${m.selecao}` : ""}${m.odd != null ? ` @${num(m.odd)}` : ""}${
                  m.casa ? ` (${m.casa})` : ""
                }`
              : "não informado"
          }
        />
        <Linha rotulo="Fechamento" valor={m.odd_fechamento != null ? num(m.odd_fechamento) : "indisponível"} />
        <Linha rotulo="Movimento" valor={m.movimento ?? "indisponível"} />
        <Linha rotulo="Outras casas" valor={m.outras_casas ?? "indisponível"} />
        {m.observacao && <p className="text-[10px] text-mut leading-snug mt-1">{m.observacao}</p>}
      </Bloco>

      <Bloco titulo="Times">
        <LadoTime nome={casa} t={quant.times.casa} />
        <LadoTime nome={fora} t={quant.times.fora} />
        {quant.times.confronto_direto && <Linha rotulo="H2H" valor={quant.times.confronto_direto} />}
        {quant.times.leitura && <p className="text-[10px] text-mut leading-snug mt-1">{quant.times.leitura}</p>}
      </Bloco>

      <Bloco titulo="Modelo">
        <Linha
          rotulo="1X2"
          valor={`${pct(mo.prob_casa)} / ${pct(mo.prob_empate)} / ${pct(mo.prob_fora)}`}
        />
        <Linha rotulo="λ (gols)" valor={`${num(mo.lambda_casa)} + ${num(mo.lambda_fora)} = ${num(mo.gols_esperados)}`} />
        <Linha rotulo="Cartões" valor={num(mo.cartoes_esperados)} />
        <Linha rotulo="Top placar" valor={mo.placar_mais_provavel ?? "—"} />
        <Linha rotulo="Confiança" valor={mo.confianca_modelo == null ? "—" : `${mo.confianca_modelo}/100`} />
        {mo.alertas.length > 0 && (
          <ul className="mt-1 list-disc pl-3.5 text-[10px] text-warn leading-snug">
            {mo.alertas.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        )}
      </Bloco>

      <Bloco titulo="Edge">
        <Linha rotulo="Existe" valor={e.existe ? "sim, contra o preço cotado" : "não"} />
        <Linha rotulo="EV" valor={e.ev_pct == null ? "indisponível" : `${e.ev_pct > 0 ? "+" : ""}${num(e.ev_pct, 1)}%`} />
        <Linha rotulo="Prob. modelo" valor={pct(e.prob_modelo)} />
        <Linha rotulo="Prob. implícita" valor={pct(e.prob_implicita)} />
        <Linha rotulo="Kelly" valor={e.kelly_pct == null ? "—" : `${num(e.kelly_pct, 1)}%`} />
        <Linha rotulo="Fonte" valor={e.fonte ?? "indisponível"} />
        {e.observacao && <p className="text-[10px] text-mut leading-snug mt-1">{e.observacao}</p>}
      </Bloco>

      <Bloco titulo="Confiança">
        <Linha rotulo="Score" valor={`${quant.confianca.score}/100`} />
        {quant.confianca.justificativa && (
          <p className="text-[10px] text-mut leading-snug mt-1">{quant.confianca.justificativa}</p>
        )}
        {quant.confianca.lacunas.length > 0 && (
          <div className="mt-1">
            <p className="text-[9px] uppercase text-mut">Lacunas declaradas</p>
            <ul className="list-disc pl-3.5 text-[10px] text-warn leading-snug">
              {quant.confianca.lacunas.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          </div>
        )}
      </Bloco>

      <Bloco titulo="Veredito">
        <Linha
          rotulo="Ação"
          valor={
            <span className={v.acao === "aposta" ? "text-acc font-bold" : "text-mut font-bold"}>
              {v.acao === "aposta" ? "APOSTA" : "SEM APOSTA"}
            </span>
          }
        />
        <Linha rotulo="Mercado" valor={v.selecao ? `${v.mercado ?? "—"} · ${v.selecao}` : v.mercado} />
        <Linha rotulo="Odd mínima" valor={v.odd_minima == null ? "—" : num(v.odd_minima)} />
        <Linha rotulo="Stake" valor={v.stake_pct == null ? "—" : `${num(v.stake_pct, 1)}% da banca`} />
        {v.resumo && <p className="text-[10px] text-ink leading-snug mt-1">{v.resumo}</p>}
      </Bloco>
    </div>
  );
}

/** Parágrafo do texto do editor, com rótulo sóbrio (nada de hype). */
function SecaoTexto({ rotulo, texto, destaque }: { rotulo: string; texto: string | null; destaque?: boolean }) {
  if (!texto) return null;
  return (
    <div>
      <p className="text-[9px] font-extrabold uppercase tracking-wide text-mut">{rotulo}</p>
      <p className={`text-[12px] leading-relaxed ${destaque ? "text-ink font-semibold" : "text-ink/90"}`}>{texto}</p>
    </div>
  );
}

export default function AiReport({
  relatorio,
  analista,
  casaNome = "Casa",
  foraNome = "Fora",
}: {
  /** Texto determinístico do motor (fallback quando não houve geração). */
  relatorio?: RelatorioIA | null;
  /** Peça do editor + JSON do quant. */
  analista?: RelatorioAnalista | null;
  /** Nome dos times no bloco quantitativo (o card não adivinha mandante). */
  casaNome?: string;
  foraNome?: string;
}) {
  const [brutoAberto, setBrutoAberto] = useState(false);

  if (analista) {
    const t = analista.texto;
    return (
      <div className="rounded-xl border border-acc/30 bg-panel p-3">
        <div className="flex items-start gap-1.5">
          <Sparkles size={13} className="mt-0.5 shrink-0 text-acc" />
          <p className="font-display text-[13px] font-bold leading-snug text-acc">{t.titulo ?? "Relatório do jogo"}</p>
          <span className="ml-auto shrink-0 text-[8px] text-mut/70" title={`Modelo: ${analista.modelo}`}>
            quant + editor
          </span>
        </div>

        <div className="mt-2 space-y-2">
          <SecaoTexto rotulo="Lead" texto={t.lead} destaque />
          <SecaoTexto rotulo="Contexto" texto={t.contexto} />
          <SecaoTexto rotulo="Leitura do modelo" texto={t.leitura} />
          <SecaoTexto rotulo="Recomendação" texto={t.recomendacao} />
          {t.risco && (
            <div className="rounded-lg border border-warn/30 bg-warn/10 px-2 py-1.5">
              <p className="text-[9px] font-extrabold uppercase tracking-wide text-warn">O que pode dar errado</p>
              <p className="text-[11px] leading-relaxed text-ink/90">{t.risco}</p>
            </div>
          )}
        </div>

        {/* ---- Bloco retrátil: a conta crua, para quem quer auditar ---- */}
        <details
          className="mt-2 rounded-lg border border-line bg-panel2/60 px-2 py-1.5"
          onToggle={(e) => setBrutoAberto((e.currentTarget as HTMLDetailsElement).open)}
        >
          <summary className="flex cursor-pointer list-none items-center gap-1 text-[10px] font-bold text-mut hover:text-acc">
            <ChevronDown size={11} className={`transition-transform ${brutoAberto ? "rotate-180" : ""}`} />
            Ver Análise Quantitativa
            <span className="ml-auto text-[9px] font-normal text-mut/70">
              {BLOCOS_QUANT.map((b) => b.rotulo).join(" · ")}
            </span>
          </summary>

          <AnaliseQuantitativa quant={analista.quant} casa={casaNome} fora={foraNome} />

          <details className="mt-1.5">
            <summary className="cursor-pointer list-none text-[9px] font-bold text-mut/80 hover:text-acc">JSON estruturado</summary>
            <pre className="mt-1 max-h-64 overflow-auto rounded bg-black/40 p-2 text-[9px] leading-snug text-ink/80">
              {JSON.stringify(analista.quant, null, 2)}
            </pre>
          </details>
        </details>

        <p className="mt-2 border-t border-line pt-1.5 text-[9px] leading-snug text-mut">
          Texto gerado em duas camadas (quant → editor) a partir dos números desta análise. O bloco quantitativo mostra a
          conta e as lacunas declaradas — nenhum dado foi preenchido fora do que o motor e as casas publicaram. Não é
          garantia de resultado.
        </p>
      </div>
    );
  }

  if (!relatorio) return null;

  return (
    <div className="rounded-xl border border-acc/30 bg-panel p-3">
      <div className="flex items-start gap-1.5">
        <Sparkles size={13} className="mt-0.5 shrink-0 text-acc" />
        <p className="font-display text-[12px] font-bold leading-snug text-acc">{relatorio.manchete}</p>
      </div>
      <div className="mt-1.5 space-y-1.5">
        {relatorio.paragrafos.map((texto, i) => (
          <p key={i} className="text-[12px] leading-relaxed text-ink">
            {texto}
          </p>
        ))}
      </div>
      <p className="mt-2 border-t border-line pt-1.5 text-[9px] leading-snug text-mut">
        Texto gerado a partir dos números desta análise (1X2, gols esperados, xG, H2H, forma e Value Bet). Não é garantia de
        resultado — e nada aqui foi inventado fora do que o modelo calculou.
      </p>
    </div>
  );
}
