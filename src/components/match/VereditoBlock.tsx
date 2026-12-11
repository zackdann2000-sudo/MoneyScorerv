"use client";
import { useEffect, useState } from "react";
import { Gavel, Sparkles } from "lucide-react";
import type { Veredito } from "@/lib/vereditoEngine";
import type { AjusteFadiga } from "@/lib/fadigaCalendario";
import type { AjusteAusencias } from "@/lib/ausenciasLambda";
import { LadderGols, type LadderInfo } from "@/components/match/LadderGols";

/**
 * Bloco "Veredito Estatístico" da aba Pré-Live.
 *
 * Os números vêm de `/api/matches/[id]/analysis` (forma 70% + H2H 30%) — o
 * motor roda no servidor, onde os históricos já estão carregados. Se a partida
 * não tem base suficiente, o bloco avisa em vez de mostrar probabilidade solta.
 */
export function VereditoBlock({ matchId }: { matchId: string }) {
  const [v, setV] = useState<Veredito | null>(null);
  const [ladder, setLadder] = useState<LadderInfo>(null);
  /**
   * Ajustes que o MOTOR aplicou ao λ (Fator Fadiga e impacto da escalação).
   * Vêm no mesmo payload da análise; `null` quando o jogo não tem base para
   * nenhum dos dois (calendário ausente, escalação não publicada).
   */
  const [ajustes, setAjustes] = useState<{ fadiga: AjusteFadiga | null; ausencias: AjusteAusencias | null } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  /** Qual matchId já voltou da API — o "carregando" é DERIVADO disto. */
  const [carregadoId, setCarregadoId] = useState<string | null>(null);
  const carregando = carregadoId !== matchId;

  useEffect(() => {
    let vivo = true;
    fetch(`/api/matches/${matchId}/analysis`)
      .then((r) => r.json())
      .then((j) => {
        if (!vivo) return;
        if (j?.ladder) setLadder(j.ladder as LadderInfo);
        setAjustes({
          fadiga: (j?.fadiga ?? null) as AjusteFadiga | null,
          ausencias: (j?.ausencias ?? null) as AjusteAusencias | null,
        });
        if (j?.veredito) {
          setV(j.veredito as Veredito);
          setErro(null);
        } else setErro(j?.error || "sem-base");
      })
      .catch(() => vivo && setErro("rede"))
      .finally(() => {
        if (vivo) setCarregadoId(matchId);
      });
    return () => {
      vivo = false;
    };
  }, [matchId]);

  if (carregando) {
    return (
      <div className="surface p-3.5">
        <div className="skeleton h-3 w-32" />
        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="skeleton h-9" />
          <div className="skeleton h-9" />
          <div className="skeleton h-9" />
        </div>
      </div>
    );
  }

  if (!v) {
    return (
      <div className="space-y-4">
        <div className="surface p-3.5">
          <div className="flex items-center gap-1.5 text-mut">
            <Gavel className="h-3.5 w-3.5" aria-hidden /> <span className="eyebrow">veredito estatístico</span>
          </div>
          <p className="mt-1.5 text-[11px] leading-snug text-mut">
            {erro === "rede"
              ? "A análise não chegou agora (falha de rede). Os outros blocos da aba continuam valendo."
              : "Base insuficiente para o veredito: são necessários ao menos 3 jogos recentes de cada time. Confronto direto e xG não bloqueiam este cálculo — se faltar só um deles, os demais cards continuam na tela."}
          </p>
        </div>
        {/* A projeção de gols é INDEPENDENTE do veredito: o ladder é Poisson
            sobre o λ e já vem calculado pela API. */}
        <LadderGols ladder={ladder} />
      </div>
    );
  }

  const p = v.probs;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const corConf = v.confianca === "alta" ? "text-good border-good/40 bg-good/10" : v.confianca === "media" ? "text-warn border-warn/40 bg-warn/10" : "text-mut border-line bg-panel2";

  /* 1X2 em números grandes — é a primeira coisa que a pessoa precisa saber.
     O favorito fica em `ink` (peso máximo) e os outros dois em `mut`: a escala
     de cor do app é mandante/casa (home) → empate (mut) → visitante (away). */
  const tri = [
    { chave: "home" as const, rotulo: "Mandante", valor: p.home, cor: "bg-home", texto: "text-home" },
    { chave: "draw" as const, rotulo: "Empate", valor: p.draw, cor: "bg-mut", texto: "text-mut" },
    { chave: "away" as const, rotulo: "Visitante", valor: p.away, cor: "bg-away", texto: "text-away" },
  ];
  const max = Math.max(p.home, p.draw, p.away);
  const favorito = max === p.home ? "mandante" : max === p.away ? "visitante" : "empate";

  /* Mercados secundários: uma linha por mercado, barra de 3px. */
  const secundarios: { rotulo: string; valor: number; detalhe?: string; destaque?: boolean }[] = [
    { rotulo: "Over 2.5 gols", valor: p.over25, destaque: p.over25 >= 0.5 },
    { rotulo: "Ambas marcam", valor: p.btts, destaque: p.btts >= 0.5 },
  ];
  if (v.cartoes) {
    secundarios.push({ rotulo: "Cartões +3.5", valor: v.cartoes.over35, detalhe: `${v.cartoes.media.toFixed(2)} por jogo` });
  }

  /* Avisos do modelo: o que foi REALMENTE aplicado ao λ nesta partida. Fadiga
     vem do calendário (descanso < 4 dias); desfalque vem da escalação
     publicada (artilheiro fora do XI / goleiro titular fora). Sem dado, a
     lista fica vazia e o card não mostra nada. */
  const avisosModelo = [
    ...(ajustes?.fadiga?.avisos ?? []).map((texto) => ({ texto, icone: "🔋" })),
    ...(ajustes?.ausencias?.avisos ?? []).map((texto) => ({ texto, icone: "🩹" })),
  ];

  return (
    <div className="space-y-4">
    <div className="surface relative overflow-hidden p-3.5">
      {/* fio de luz no topo: o “enquadramento” do card sem contorno chamativo */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-acc/45 to-transparent"
      />
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-acc">
          <Gavel className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span className="eyebrow eyebrow-accent truncate">veredito estatístico</span>
        </div>
        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-wide ${corConf}`}>
          confiança {v.confianca}
        </span>
      </div>

      {/* ---- 1X2: o número grande ---- */}
      <div className="mt-3 grid grid-cols-3 gap-1.5">
        {tri.map((t) => {
          const favoritoDoLado = t.valor === max;
          return (
            <div key={t.chave} className="min-w-0">
              <p className="eyebrow truncate">{t.rotulo}</p>
              <p className={`metric mt-1 text-[26px] ${favoritoDoLado ? "font-bold text-ink" : "font-semibold text-mut"}`}>
                {pct(t.valor)}
              </p>
            </div>
          );
        })}
      </div>

      {/* distribuição 1X2 numa barra fina única (5px): lê-se de relance */}
      <div
        className="mt-2 flex h-[5px] overflow-hidden rounded-full bg-line/50"
        role="img"
        aria-label={`Mandante ${pct(p.home)}, empate ${pct(p.draw)}, visitante ${pct(p.away)}`}
      >
        {tri.map((t) => (
          <i
            key={t.chave}
            className={t.cor}
            style={{ width: `${Math.max(0, Math.min(100, Math.round(t.valor * 100)))}%` }}
          />
        ))}
      </div>

      {/* ---- mercados secundários: linha + barra de 3px ---- */}
      <div className="mt-3 space-y-1.5">
        {secundarios.map((s) => (
          <div key={s.rotulo} className="surface-in px-2.5 py-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="eyebrow min-w-0 truncate">{s.rotulo}</span>
              <span className={`metric shrink-0 text-[15px] font-bold ${s.destaque ? "text-acc" : "text-ink"}`}>
                {pct(s.valor)}
              </span>
            </div>
            <div className={`bar mt-1.5 ${s.destaque ? "text-acc" : "text-mut"}`}>
              <i style={{ width: `${Math.max(0, Math.min(100, Math.round(s.valor * 100)))}%` }} />
            </div>
            {s.detalhe && <p className="mt-1 text-[9px] font-bold num text-mut">{s.detalhe}</p>}
          </div>
        ))}
      </div>

      {/* justificativa com números reais */}
      <p className="mt-2.5 text-[11px] leading-snug text-mut">{v.texto}</p>

      <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 border-t border-line/50 pt-2 text-[9px] font-bold text-mut">
        <Sparkles className="h-3 w-3 text-acc" aria-hidden />
        <span>favorito: {favorito}</span>
        <span className="text-line">·</span>
        <span className="num">λ {v.lambdas.casa.toFixed(2)} × {v.lambdas.fora.toFixed(2)}</span>
        <span className="text-line">·</span>
        <span className="num">base {v.base.jogosCasa}+{v.base.jogosFora} jogos, {v.base.jogosH2H} H2H</span>
      </div>
      <p className="mt-1 text-[9px] leading-snug text-mut-dim">{v.motivoConfianca}</p>

      {/* Ajustes do modelo (fadiga e escalação): uma linha por ajuste aplicado,
          com o efeito no λ — ou dizendo que a ausência já foi contabilizada. */}
      {avisosModelo.length > 0 && (
        <div className="mt-2 space-y-1">
          {avisosModelo.map((a) => (
            <p
              key={a.texto}
              className="flex items-start gap-1.5 rounded-[10px] border border-warn/40 bg-warn/10 px-2 py-1 text-[10px] font-bold leading-snug text-warn"
            >
              <span aria-hidden>{a.icone}</span>
              <span className="min-w-0">{a.texto}</span>
            </p>
          ))}
        </div>
      )}

      {/* Fator Fadiga: só aparece quando a diferença de descanso é real (≥ 2 dias). */}
      {v.fadiga?.alerta && (
        <p className="mt-2 flex items-start gap-1.5 rounded-[10px] border border-warn/40 bg-warn/10 px-2 py-1 text-[10px] font-bold leading-snug text-warn">
          <span aria-hidden>🔋</span>
          <span className="min-w-0">
            {v.fadiga.alerta}
            <span className="block text-[9px] font-semibold text-warn/80">
              mandante descansou {v.fadiga.casaDias}d · visitante {v.fadiga.foraDias}d
            </span>
          </span>
        </p>
      )}
    </div>

    <LadderGols ladder={ladder} />
    </div>
  );
}

export default VereditoBlock;
