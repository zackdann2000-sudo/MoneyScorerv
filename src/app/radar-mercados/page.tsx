"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, Flag, Hand, RectangleVertical } from "lucide-react";
import { AnelPorcentagem, BolinhasSerie } from "@/components/match/AnelPorcentagem";
import type { EntradaRadar, MercadoRadar, SemBaseRadar } from "@/lib/radarMercados";

/**
 * RADAR DE MERCADOS — tela.
 *
 * O usuário escolhe o mercado (chips) e a linha (stepper), e a tela lista os
 * jogos do dia com maior probabilidade de bater a linha — mesmos tokens,
 * anel e bolinhas do Padrão Consistente / Escanteios 1ºT.
 *
 * Honestidade herdada dos cards: time sem amostra mínima não recebe número —
 * vai para o bloco recolhido "sem base", com o motivo do time fraco.
 */

type RespostaRadar = {
  geradoEm: string;
  mercado: MercadoRadar;
  rotulo: string;
  linha: number;
  piso: number;
  varridos: number;
  analisados: number;
  semFonte: number;
  selecionados: EntradaRadar[];
  semBase: SemBaseRadar[];
};

/* Espelho local das constantes de faixa — evita puxar o módulo do motor
   (que importa a cauda de Poisson) para o bundle do cliente. */
const MERCADOS: { id: MercadoRadar; rotulo: string; padrao: number; min: number; max: number }[] = [
  { id: "escanteios", rotulo: "Escanteios", padrao: 9.5, min: 5.5, max: 15.5 },
  { id: "cartoes", rotulo: "Cartões", padrao: 4.5, min: 1.5, max: 8.5 },
  { id: "faltas", rotulo: "Faltas", padrao: 24.5, min: 12.5, max: 34.5 },
];

const CORTE_FORTE = 65;

const fmt1 = (v: number): string => v.toFixed(1).replace(".", ",");
const rotuloLinha = (linha: number): string => `Over ${fmt1(linha)}`;
const horaCurta = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
};

const ICONE_MERCADO = { escanteios: Flag, cartoes: RectangleVertical, faltas: Hand } as const;

function ChipMercado({
  id, rotulo, ativo, onClick,
}: { id: MercadoRadar; rotulo: string; ativo: boolean; onClick: () => void }) {
  const Icone = ICONE_MERCADO[id];
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-black transition-colors ${
        ativo
          ? "border-acc/45 bg-acc/15 text-acc"
          : "border-line bg-panel text-mut hover:text-ink"
      }`}
      aria-pressed={ativo}
    >
      <Icone size={12} />
      {rotulo}
    </button>
  );
}

function CardJogo({ e, piso }: { e: EntradaRadar; piso: number }) {
  const pct = Math.round(e.prob * 100);
  const forte = e.prob >= piso / 100;

  return (
    <article className="rounded-2xl border border-line bg-gradient-to-br from-acc/10 via-panel to-panel p-3 space-y-2.5">
      {/* Cabeçalho: liga · hora, anel à direita */}
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[8.5px] font-black uppercase tracking-wide text-mut">
          {e.liga}
          {e.hora && <> · <span className="text-acc normal-case tracking-normal">{e.hora}</span></>}
        </span>
        <AnelPorcentagem porcentagem={pct} ouro={forte} />
      </div>

      {/* Confronto */}
      <p className="truncate text-[13px] font-extrabold leading-snug text-ink">
        {e.casa} <span className="text-mut">×</span> {e.fora}
      </p>
      <p className="text-[10px] font-bold text-mut">
        {rotuloLinha(e.linha)} bateu em <b className="text-ink">{e.acertos}</b> de{" "}
        <b className="text-ink">{e.total}</b> jogos dos envolvidos
      </p>

      {/* Métricas */}
      <div className="flex gap-2">
        <div className="flex-1 rounded-xl border border-line bg-panel2 px-2.5 py-1.5">
          <p className="text-[8px] font-black uppercase tracking-wide text-mut">Casa média</p>
          <p className="text-[12px] font-black tabular-nums text-home">{fmt1(e.mediaCasa)}</p>
        </div>
        <div className="flex-1 rounded-xl border border-line bg-panel2 px-2.5 py-1.5">
          <p className="text-[8px] font-black uppercase tracking-wide text-mut">Fora média</p>
          <p className="text-[12px] font-black tabular-nums text-away">{fmt1(e.mediaFora)}</p>
        </div>
        <div className="flex-1 rounded-xl border border-line bg-panel2 px-2.5 py-1.5">
          <p className="text-[8px] font-black uppercase tracking-wide text-mut">λ esperado</p>
          <p className="text-[12px] font-black tabular-nums text-acc2">{fmt1(e.lambda)}</p>
        </div>
      </div>

      <BolinhasSerie serie={e.serie} />

      <p className="text-[9px] leading-relaxed text-mut">
        Amostra: <b className="text-ink">{e.amostraCasa}</b> (casa) ·{" "}
        <b className="text-ink">{e.amostraFora}</b> (fora) jogos com dado · probabilidade do
        motor Poisson sobre λ cruzado (produzido × cedido)
      </p>
    </article>
  );
}

export default function RadarMercadosPage() {
  const [mercado, setMercado] = useState<MercadoRadar>("escanteios");
  const [linha, setLinha] = useState<number>(MERCADOS[0].padrao);
  const [dados, setDados] = useState<RespostaRadar | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const config = MERCADOS.find((m) => m.id === mercado)!;

  const trocarMercado = useCallback((id: MercadoRadar) => {
    const m = MERCADOS.find((x) => x.id === id)!;
    setMercado(id);
    /* Cada mercado volta para a sua linha sugerida — nunca carrega uma linha
       do mercado anterior fora da faixa do novo. */
    setLinha(m.padrao);
  }, []);

  const passo = useCallback(
    (dir: 1 | -1) => {
      setLinha((atual) => Math.min(config.max, Math.max(config.min, +(atual + dir).toFixed(1))));
    },
    [config],
  );

  useEffect(() => {
    let vivo = true;
    setCarregando(true);
    setErro(null);
    fetch(`/api/radar-mercados?mercado=${mercado}&linha=${linha}`)
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body?.error ?? "Falha ao carregar o radar.");
        if (vivo) setDados(body as RespostaRadar);
      })
      .catch((e: Error) => {
        if (vivo) setErro(e.message);
      })
      .finally(() => {
        if (vivo) setCarregando(false);
      });
    return () => {
      vivo = false;
    };
  }, [mercado, linha]);

  return (
    <main className="mx-auto max-w-md space-y-3 p-3 pb-16">
      {/* Cabeçalho */}
      <header className="space-y-0.5 pt-1">
        <h1 className="text-[18px] font-black text-ink">Radar de Mercados</h1>
        <p className="text-[10px] font-bold text-mut">
          {dados
            ? `${dados.varridos} jogos varridos nas ligas de elite · atualizado ${horaCurta(dados.geradoEm)}`
            : "jogos do dia com maior chance de bater a linha"}
        </p>
      </header>

      {/* 1 · Seletor de mercado */}
      <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="tablist" aria-label="Mercado">
        {MERCADOS.map((m) => (
          <ChipMercado
            key={m.id}
            id={m.id}
            rotulo={m.rotulo}
            ativo={m.id === mercado}
            onClick={() => trocarMercado(m.id)}
          />
        ))}
      </div>

      {/* 2 · Linha + piso */}
      <div className="flex items-center justify-between rounded-2xl border border-line bg-panel px-3 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-[12px] font-black tabular-nums text-ink">{rotuloLinha(linha)}</span>
          <div className="flex flex-col gap-0.5">
            <button
              type="button"
              onClick={() => passo(1)}
              disabled={linha >= config.max}
              className="flex h-4 w-6 items-center justify-center rounded border border-line bg-panel2 text-mut disabled:opacity-40"
              aria-label="Aumentar linha"
            >
              <ChevronUp size={11} />
            </button>
            <button
              type="button"
              onClick={() => passo(-1)}
              disabled={linha <= config.min}
              className="flex h-4 w-6 items-center justify-center rounded border border-line bg-panel2 text-mut disabled:opacity-40"
              aria-label="Diminuir linha"
            >
              <ChevronDown size={11} />
            </button>
          </div>
        </div>
        <p className="text-[9.5px] font-bold text-mut">
          só listar prob. ≥ <b className="text-acc2">{Math.round(CORTE_FORTE)}%</b>
        </p>
      </div>

      {/* Estados */}
      {carregando && (
        <p className="rounded-2xl border border-line bg-panel p-4 text-center text-[10.5px] font-bold text-mut">
          Varrendo os jogos do dia…
        </p>
      )}

      {erro && (
        <p className="flex items-center gap-2 rounded-2xl border border-red/40 bg-red/10 p-4 text-[10.5px] font-bold text-red">
          <AlertTriangle size={13} /> {erro}
        </p>
      )}

      {!carregando && !erro && dados && (
        <>
          {/* 3 · Lista ranqueada */}
          {dados.selecionados.length > 0 ? (
            <div className="space-y-2.5">
              {dados.selecionados.map((e) => (
                <CardJogo key={`${e.id}-${e.linha}`} e={e} piso={CORTE_FORTE} />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-line bg-panel2/60 p-4 text-center">
              <p className="text-[10.5px] font-bold text-mut">
                Nenhum jogo hoje com {rotuloLinha(linha)} ≥ {Math.round(CORTE_FORTE)}%.
                <br />
                Tente a linha <b className="text-ink">{rotuloLinha(linha - 1)}</b> — deve ter
                mais qualificados.
              </p>
            </div>
          )}

          {/* 4 · Sem base — recolhido, com o motivo honesto */}
          {dados.semBase.length > 0 && (
            <details className="rounded-2xl border border-line bg-panel px-3 py-2.5">
              <summary className="cursor-pointer text-[10px] font-black uppercase tracking-wide text-mut">
                Fora do rank por amostra curta ({dados.semBase.length})
              </summary>
              <ul className="mt-2 space-y-1.5">
                {dados.semBase.map((s) => (
                  <li key={s.id} className="text-[9.5px] leading-relaxed text-mut">
                    <b className="text-ink">{s.casa} × {s.fora}</b>
                    {s.hora && <> · {s.hora}</>} —{" "}
                    {s.motivo === "amostra-casa" ? s.casa : s.fora} tem só{" "}
                    <b className="text-ink">
                      {s.motivo === "amostra-casa" ? s.amostraCasa : s.amostraFora}
                    </b>{" "}
                    jogos com dado (mínimo 8).
                  </li>
                ))}
              </ul>
              {dados.semFonte > 0 && (
                <p className="mt-2 text-[9px] text-mut">
                  Além destes, {dados.semFonte} jogo(s) ficaram sem histórico da fonte — sem
                  número para nenhum dos lados.
                </p>
              )}
            </details>
          )}

          <p className="px-1 text-[9px] leading-relaxed text-mut">
            Probabilidade = cauda de Poisson sobre o λ do confronto, com cada lado estimado
            pelo cruzamento entre o que o time produz e o que o adversário cede. Igual ao
            bloco de análises da tela de jogo — nenhuma odd, nenhuma promessa de valor.
          </p>
        </>
      )}
    </main>
  );
}
