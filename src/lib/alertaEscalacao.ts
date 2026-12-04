/**
 * ALERTA DE ESCALAÇÃO DE RISCO — módulo PURO (sem db, sem fetch, sem next).
 *
 * A ideia vem do `team_warning_lineup` do AiScore (ver `replica/aiscore/recon.md`):
 * avisar, antes do palpite, que o jogador que decide o time não vai jogar.
 *
 * ## De onde sai o dado
 *
 * Nada é inventado aqui. A fonte é o fator que o `runHubModel` já gravou em
 * `hub_xg_factor` quando comparou o XI confirmado com o elenco:
 *
 *   - `MissingKeyPlayerAbsent` → o jogador mais decisivo está **fora do jogo**
 *   - `MissingKeyPlayerBench`  → o jogador mais decisivo **começa no banco**
 *
 * O motor só escolhe esse jogador quando a produção por 90 dele supera 0.25,
 * ou seja: a "importância" já foi medida antes de chegar aqui. Este módulo não
 * recoloca a pergunta — só traduz a resposta para um selo.
 *
 * ## Regra de Ouro (a mesma do resto do app)
 *
 * Sem dado de escalação, sem alerta. Nome ausente, fator ausente, ou contexto
 * vazio → lista vazia. Nunca "provavelmente desfalcado": ou o fornecedor
 * publicou o XI e o jogador não está nele, ou não há selo.
 */
import type { FatorXgBruto } from "./hub/fatoresXg";

export type AlertaEscalacao = {
  /** Lado do confronto, do ponto de vista da partida. */
  lado: "casa" | "fora";
  jogador: string;
  situacao: "fora" | "banco";
  gols: number;
  assistencias: number;
  /** Participações em gol na temporada (gols + assistências) — a evidência. */
  participacoes: number;
  /** Fatia do deslocamento do xG do lado que este desfalque explica, em %. */
  impactoPct: number;
  gravidade: "alta" | "media";
  /** Linha do selo. */
  texto: string;
  /** Evidência curta, para a segunda linha do selo. */
  detalhe: string;
};

/** Fatores do motor que descrevem escalação — os únicos que viram selo. */
const FATORES_NOMEADOS = new Set(["MissingKeyPlayerAbsent", "MissingKeyPlayerBench"]);

/**
 * A partir daqui o desfalque deixa de ser rotação e passa a ser risco.
 *
 * O critério é a produção do jogador (gols + assistências na temporada), não o
 * peso do fator no xG: o peso diz quanto o motor mexeu no λ, não se o jogador
 * era decisivo. Sem estatística de jogador no banco, participações = 0 e o
 * alerta sai como "média" — o selo continua verdadeiro, só não grita.
 */
const MIN_PARTICIPACOES_ALTA = 5;

const num = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
};

const arred = (v: number, casas = 1) => Number(v.toFixed(casas));

/** Mesma conta do `fatoresPorLado`: impacto × peso ÷ Σ pesos do lado. */
function impactoPctDoFator(f: FatorXgBruto, todos: FatorXgBruto[]): number {
  const lado = f.side;
  const pesoTotal = Math.max(1, todos.filter((x) => x.side === lado).reduce((s, x) => s + (num(x.weight) ?? 0), 0));
  const impacto = num(f.impact) ?? 0;
  const peso = num(f.weight) ?? 0;
  return Math.abs(arred(((impacto * peso) / pesoTotal) * 100));
}

/**
 * Lista de alertas, do mais grave para o menos. Vazia quando não há dado.
 *
 * Um alerta por jogador: se o mesmo nome aparecer duas vezes (fator duplicado
 * por reprocessamento), fica o de maior impacto.
 */
export function alertasDeEscalacao(fatores: FatorXgBruto[] | null | undefined): AlertaEscalacao[] {
  if (!Array.isArray(fatores) || !fatores.length) return [];

  const porJogador = new Map<string, AlertaEscalacao>();

  for (const f of fatores) {
    if (!f || !FATORES_NOMEADOS.has(String(f.factorType))) continue;

    const ctx = (f.context ?? {}) as Record<string, unknown>;
    const nome = typeof ctx.playerName === "string" ? ctx.playerName.trim() : "";
    /* Regra de Ouro: fator sem nome não vira selo — vira nada. */
    if (!nome) continue;

    const situacao: "fora" | "banco" = ctx.status === "bench" ? "banco" : "fora";
    const gols = Math.max(0, num(ctx.goals) ?? 0);
    const assistencias = Math.max(0, num(ctx.assists) ?? 0);
    const participacoes = gols + assistencias;
    const impactoPct = impactoPctDoFator(f, fatores);
    const gravidade: "alta" | "media" = participacoes >= MIN_PARTICIPACOES_ALTA ? "alta" : "media";

    const chave = `${f.side}|${nome.toLowerCase()}`;
    const candidato: AlertaEscalacao = {
      lado: f.side === "Away" ? "fora" : "casa",
      jogador: nome,
      situacao,
      gols: arred(gols, 0),
      assistencias: arred(assistencias, 0),
      participacoes: arred(participacoes, 0),
      impactoPct,
      gravidade,
      texto:
        situacao === "banco"
          ? `Alerta de Escalação: ${nome} começa no banco`
          : `Alerta de Escalação: ${nome} fora`,
      detalhe: detalheDoAlerta({ gols, assistencias, impactoPct, situacao }),
    };

    const anterior = porJogador.get(chave);
    if (!anterior || candidato.impactoPct > anterior.impactoPct) porJogador.set(chave, candidato);
  }

  return [...porJogador.values()].sort(
    (a, b) => Number(b.gravidade === "alta") - Number(a.gravidade === "alta") ||
      b.impactoPct - a.impactoPct ||
      b.participacoes - a.participacoes,
  );
}

function detalheDoAlerta(p: {
  gols: number;
  assistencias: number;
  impactoPct: number;
  situacao: "fora" | "banco";
}): string {
  const gols = arred(p.gols, 0);
  const assist = arred(p.assistencias, 0);
  const producao = `${gols} gol${gols === 1 ? "" : "s"} e ${assist} assistência${assist === 1 ? "" : "s"} na temporada`;

  if (p.impactoPct < 0.05) {
    /* Sem número para citar: a produção ainda é evidência suficiente. */
    return p.situacao === "banco" ? `${producao} · ainda pode entrar` : producao;
  }

  const peso = `peso ${p.impactoPct.toFixed(1).replace(".", ",")}% no xG do time`;
  return p.situacao === "banco" ? `${producao} · ${peso} se ficar de fora` : `${producao} · ${peso}`;
}

/** Só o alerta que merece o topo da tela (o resto fica na lista). */
export function alertaPrincipal(fatores: FatorXgBruto[] | null | undefined): AlertaEscalacao | null {
  return alertasDeEscalacao(fatores)[0] ?? null;
}
