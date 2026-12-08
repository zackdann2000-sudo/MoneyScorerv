"use client";
import { useEffect, useState } from "react";
import { Modal } from "@/components/ui";
import type { PropTransparente } from "@/lib/playerPropsCalculator";
import type { JogadorRanking, MercadoIndividualId } from "@/lib/playerStatsEngine";

/**
 * MODAL "VER TOP JOGADORES" — o detalhe individual de uma métrica do Raio-X.
 *
 * Aberto a partir de uma linha do Raio-X Tático (Faltas, Cartões, Desarmes…),
 * mostra o Top 3 daquele mercado com a FÓRMULA de cada jogador à vista.
 *
 * Regras:
 *   • a busca só acontece quando o modal abre (nada de request por render);
 *   • mercado sem dado na fonte mostra "Indisponível na fonte" e a lista do que
 *     falta — nunca uma tabela vazia;
 *   • 429/limite e falta de acesso aparecem como texto honesto, não como erro
 *     genérico.
 */

type Item = JogadorRanking & { formula: PropTransparente };
type Resposta = {
  mercados?: { mercado: { id: MercadoIndividualId; rotulo: string; icone: string; linha: number }; itens: Item[] }[];
  indisponiveis?: { id: MercadoIndividualId; rotulo: string; icone: string; texto: string }[];
  motivo?: string | null;
  error?: string;
  semDados?: boolean;
};

export default function TopJogadoresModal({
  open,
  onClose,
  matchId,
  league,
  home,
  away,
  mercado,
  rotulo,
}: {
  open: boolean;
  onClose: () => void;
  matchId: string;
  league: string;
  home: string;
  away: string;
  mercado: MercadoIndividualId;
  rotulo: string;
}) {
  const [d, setD] = useState<Resposta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [verFormula, setVerFormula] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let vivo = true;
    const qs = new URLSearchParams({ league, home, away, n: "3" });
    fetch(`/api/matches/${matchId}/jogadores?${qs}`)
      .then((r) => r.json())
      .then((j: Resposta) => {
        if (!vivo) return;
        if (j.error) setErro(j.error);
        else setD(j);
      })
      .catch(() => vivo && setErro("Não foi possível carregar os jogadores agora."));
    return () => {
      vivo = false;
    };
  }, [open, matchId, league, home, away]);

  const grupo = d?.mercados?.find((m) => m.mercado.id === mercado) ?? null;
  const falta = d?.indisponiveis?.find((m) => m.id === mercado) ?? null;

  return (
    <Modal open={open} onClose={onClose} title={rotulo}>
      <p className="text-[9px] text-mut uppercase tracking-widest mb-2">Top jogadores por mercado · últimos jogos</p>

      {!d && !erro && (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-12 rounded-xl" />
          ))}
          <p className="text-[10px] text-mut text-center">Somando as estatísticas individuais…</p>
        </div>
      )}

      {erro && <p className="text-[11px] text-danger">{erro}</p>}

      {d && (falta || !grupo) && (
        <div className="rounded-xl border border-dashed border-line bg-panel/40 p-3">
          <p className="text-[11px] font-extrabold text-mut">Indisponível na fonte</p>
          <p className="text-[10px] text-mut/80 mt-1 leading-snug">
            {falta?.texto ?? d.motivo ?? "Nenhum jogador desta amostra tem este dado nos últimos jogos."}
          </p>
          {!!d.indisponiveis?.length && (
            <p className="text-[9px] text-mut/70 mt-2 leading-snug">
              Sem dado por jogador: {d.indisponiveis.map((i) => i.rotulo).join(" · ")}.
            </p>
          )}
        </div>
      )}

      {grupo && (
        <div className="space-y-2">
          {grupo.itens.map((it) => {
            const aberto = verFormula === it.jogadorId;
            const f = it.formula;
            return (
              <div key={it.jogadorId} className="rounded-xl border border-line bg-panel2/60 p-2.5">
                <div className="flex items-baseline gap-2">
                  <span className="text-[11px] font-bold text-ink truncate flex-1">{it.nome}</span>
                  <span className="text-[9px] text-mut shrink-0">{it.lado === "home" ? "casa" : "fora"}</span>
                  <span className="text-[12px] font-extrabold tabular-nums text-acc shrink-0">
                    {it.media == null ? "—" : it.media.toFixed(2)}
                    <span className="text-[8px] font-bold text-mut"> /jogo</span>
                  </span>
                </div>

                {!!it.tags.length && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {it.tags.map((t) => (
                      <span
                        key={t}
                        className="rounded-full border border-acc/40 bg-acc/10 px-1.5 py-[1px] text-[8px] font-extrabold uppercase tracking-wide text-acc"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-1 h-1.5 w-full rounded-full bg-panel overflow-hidden">
                  <div
                    className="h-full rounded-full bar-grad"
                    style={{ width: `${Math.round(Math.min(1, Math.max(0, it.barra)) * 100)}%` }}
                  />
                </div>

                <p className="mt-1 text-[9px] text-mut tabular-nums">
                  {it.amostra} de {it.jogosNaJanela} jogos com o dado
                  {it.frequencia != null && ` · ${Math.round(it.frequencia * 100)}% dos jogos com o evento`}
                  {!it.suficiente && <span className="text-warn font-bold"> · amostra curta</span>}
                </p>

                {f.indisponivel ? (
                  <p className="mt-1 text-[9px] text-mut/70">Fórmula indisponível: a fonte não publica a série deste mercado.</p>
                ) : (
                  <button
                    type="button"
                    onClick={() => setVerFormula(aberto ? null : it.jogadorId)}
                    aria-expanded={aberto}
                    className="mt-1 w-full text-left text-[9px] leading-snug text-mut"
                  >
                    <span className="font-extrabold uppercase tracking-wide text-acc/80">fórmula</span>{" "}
                    <span className="tabular-nums">{f.resumo}</span>
                    <span className="ml-1 text-[8px] text-mut/70">{aberto ? "− fechar" : "+ detalhe"}</span>
                  </button>
                )}

                {aberto && (
                  <ul className="mt-1 space-y-0.5 rounded-lg border border-line/60 bg-panel p-1.5">
                    {f.breakdown.map((linha, i) => (
                      <li key={i} className="text-[9px] leading-snug text-mut tabular-nums">
                        {linha}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}

          <p className="text-[9px] text-mut/70 leading-snug">
            A fórmula é declarada: forma (últimos 10) + H2H + média da liga, com o fator casa/fora do modelo. Componente
            sem dado na fonte sai da conta e o peso é redistribuído.
          </p>
        </div>
      )}
    </Modal>
  );
}
