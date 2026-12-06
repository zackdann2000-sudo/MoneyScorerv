/**
 * MOTOR DE RISCO DE ROTAÇÃO ("trap game") — módulo PURO (sem db, sem fetch, sem next).
 *
 * ## O que é
 *
 * Time grande com jogo decisivo em 3 dias joga uma partida "menor" no meio.
 * Escala misto, poupa titulares, o favoritismo que o mercado paga deixa de
 * existir na prática: tropeço (empate/derrota) ou jogo de poucos gols. As odds
 * continuam as de um favorito — é exatamente aí que aparece o valor do outro
 * lado (Under, handicap do azarão, dupla chance).
 *
 * O que este módulo faz: olhar o **próximo** compromisso do time e responder
 * duas coisas, com regra fixa e auditável:
 *
 *   1. qual é o nível de risco (`ALTO` / `MÉDIO` / `BAIXO`);
 *   2. quanto o λ de ataque daquele lado deve cair por causa disso.
 *
 * ## Por que o intervalo é 2 a 4 dias
 *
 * Menos de 2 dias: o jogo decisivo está em cima, e o time reserva é quase
 * certeza — tratamos como ALTO (é o mesmo caso, só mais extremo).
 * De 2 a 3 dias com mata-mata: ALTO.  3 a 4 dias com fase de grupos/derby:
 * MÉDIO.  Mais de 5 dias: descanso de verdade, BAIXO (o motor não mexe em nada).
 *
 * ## Regra de Ouro do projeto
 *
 * Sem jogo de alta prioridade no calendário, fator = 1,00 e nenhum aviso.
 * Nunca "provavelmente vai poupar" — só entra o que está agendado.
 *
 * ## Limite que não pode sair
 *
 * A penalidade mexe SÓ no ataque do lado que rotaciona, e no máximo `FATOR_ALTO`
 * (−18%). O motor não inventa: se o próximo jogo não estiver no banco
 * (`hub_fixture`), o risco é BAIXO e a tela não mostra selo.
 */

export type NivelRiscoRotacao = "alto" | "medio" | "baixo";

/** Competições que puxam rotação no jogo do meio. */
const COMPETICOES_ALTA_PRIORIDADE = [
  "champions league",
  "uefa champions",
  "champions",
  "europa league",
  "uefa europa",
  "conference league",
  "libertadores",
  "sul-americana",
  "sudamericana",
  "sul americana",
];

/** Palavras que caracterizam fase eliminatória (o jogo que ninguém poupa). */
const FASES_MATA_MATA = [
  "round of",
  "oitavas",
  "quartas",
  "quarter",
  "semi",
  "final",
  "playoff",
  "play-off",
  "knockout",
  "eliminat",
  "mata-mata",
  "repescagem",
  "preliminar",
  "qualifying",
];

/** Palavras que caracterizam fase de grupos / liga (importante, mas não eliminatória). */
const FASES_GRUPOS = ["group", "grupo", "league phase", "fase de liga", "regular"];

/** Penalidade no λ de ataque quando o risco é ALTO (−18%, dentro da faixa −15/−20%). */
export const FATOR_ALTO = 0.82;
/** Penalidade no λ de ataque quando o risco é MÉDIO (−10%). */
export const FATOR_MEDIO = 0.9;
/** Sem risco: o motor não mexe em nada. */
export const FATOR_BAIXO = 1;

/** Janela (em dias) em que um jogo de alta prioridade "puxa" a rotação. */
export const JANELA_ROTACAO_DIAS = { min: 2, max: 4 } as const;

/** Um jogo do calendário, como o banco entrega (`hub_fixture` + `hub_league`). */
export type JogoCalendario = {
  /** Início do jogo (ISO ou Date). */
  data: string | Date;
  /** Nome da competição ("UEFA Champions League", "LaLiga", …). */
  competicao: string;
  /** Fase/rodada, quando o fornecedor publica ("Round of 16", "Group Stage"). */
  fase?: string | null;
  /** `true` quando o próximo jogo é clássico/derby (quem chama decide). */
  ehDerby?: boolean | null;
};

export type RiscoRotacao = {
  nivel: NivelRiscoRotacao;
  /** Multiplicador do λ de ataque (1,00 = nada mudou). */
  fator: number;
  /** Dias até o jogo que puxa a rotação. `null` = nenhum jogo na janela. */
  dias: number | null;
  competicao: string | null;
  fase: string | null;
  mataMata: boolean;
  /** Frase de uma linha, pronta para a tela. */
  resumo: string;
  /** Explicação completa ("O time tem um jogo decisivo … em 3 dias"). */
  explicacao: string;
  /** Mercados que passam a ser a leitura principal com esse nível de risco. */
  mercados: string[];
};

/** Ajuste dos dois lados de um jogo, no formato que o motor consome. */
export type AjusteRotacao = {
  fatorCasa: number;
  fatorFora: number;
  casa: RiscoRotacao;
  fora: RiscoRotacao;
  /** Aviso de uma linha. `null` = nenhum dos dois lados rotaciona. */
  aviso: string | null;
};

const MILISSEGUNDO_DIA = 86400000;

const normaliza = (v: unknown): string =>
  typeof v === "string" ? v.trim().toLowerCase() : "";

/** `true` quando a competição é uma das que fazem o time poupar no jogo do meio. */
export function prioridadeAlta(competicao: string | null | undefined): boolean {
  const c = normaliza(competicao);
  if (!c) return false;
  return COMPETICOES_ALTA_PRIORIDADE.some((alvo) => c.includes(alvo));
}

/** `true` quando a fase é eliminatória (ida/volta, oitavas, final…). */
export function ehMataMata(fase: string | null | undefined): boolean {
  const f = normaliza(fase);
  if (!f) return false;
  /* "final" aparece em "quarter-final" e "semi-final" também — tudo isso é
     eliminatória, então a checagem por substring está correta aqui. */
  if (FASES_MATA_MATA.some((alvo) => f.includes(alvo))) return true;
  /* Em compensação, "group stage" nunca é mata-mata. */
  return false;
}

/** `true` quando a fase é de grupos / pontos corridos. */
export function ehFaseDeGrupos(fase: string | null | undefined): boolean {
  const f = normaliza(fase);
  if (!f) return false;
  return FASES_GRUPOS.some((alvo) => f.includes(alvo));
}

const emMs = (v: string | Date | null | undefined): number | null => {
  if (v instanceof Date) return Number.isFinite(v.getTime()) ? v.getTime() : null;
  if (typeof v === "string" && v.trim()) {
    const t = new Date(v).getTime();
    return Number.isFinite(t) ? t : null;
  }
  return null;
};

/** Dias inteiros entre dois instantes (arredondado: 3,4 dias = 3). */
export function diasEntre(de: string | Date, ate: string | Date): number | null {
  const a = emMs(de), b = emMs(ate);
  if (a == null || b == null) return null;
  return Math.round((b - a) / MILISSEGUNDO_DIA);
}

/** Mercados prioritários para cada nível (copiado para a tela, sem inventar odd). */
export function mercadosDoRisco(nivel: NivelRiscoRotacao): string[] {
  if (nivel === "baixo") return [];
  const base = ["Under gols (2.5)", "Handicap asiático +1.5 no azarão", "Dupla chance empate/fora"];
  if (nivel === "alto") return [...base, "Ambas marcam: não", "Under 1.5 gols (linha agressiva)"];
  return base;
}

/** Risco zero: o objeto que o motor e a tela esperam quando não há alerta. */
export function semRisco(): RiscoRotacao {
  return {
    nivel: "baixo",
    fator: FATOR_BAIXO,
    dias: null,
    competicao: null,
    fase: null,
    mataMata: false,
    resumo: "Sem jogo decisivo no calendário — nenhum ajuste de rotação.",
    explicacao:
      "Nenhum jogo de competição prioritária nos próximos dias. O modelo usou o ataque do time sem desconto de rotação.",
    mercados: [],
  };
}

/**
 * O cálculo em si.
 *
 * `fixtureAtual` é o jogo que está sendo analisado — entra só para medir a
 * distância em dias. `proximosJogosDoTime` é o calendário do MESMO time depois
 * dele (a fonte é `hub_fixture`, o cache do banco: nenhuma chamada nova).
 *
 * Nunca lança: entrada vazia ou inválida devolve `semRisco()`.
 */
export function calcularRiscoRotacao(
  fixtureAtual: JogoCalendario | null | undefined,
  proximosJogosDoTime: JogoCalendario[] | null | undefined,
): RiscoRotacao {
  if (!fixtureAtual || !Array.isArray(proximosJogosDoTime) || !proximosJogosDoTime.length) return semRisco();

  const agora = emMs(fixtureAtual.data);
  if (agora == null) return semRisco();

  /* O jogo atual já é a decisão: se ele próprio é mata-mata de competição
     prioritária, ninguém poupa — o alerta não se aplica. */
  const atualMataMata = ehMataMata(fixtureAtual.fase);
  if (prioridadeAlta(fixtureAtual.competicao) && atualMataMata) return semRisco();

  /* Candidatos: só o que ainda vai acontecer e que puxa rotação. */
  const candidatos = proximosJogosDoTime
    .map((j) => ({ jogo: j, dias: diasEntre(new Date(agora), j.data) }))
    .filter((c): c is { jogo: JogoCalendario; dias: number } => c.dias != null && c.dias >= 0)
    .filter((c) => c.dias <= JANELA_ROTACAO_DIAS.max + 1) /* 5 dias ainda é leitura de descanso */
    .filter((c) => prioridadeAlta(c.jogo.competicao) || !!c.jogo.ehDerby)
    .sort((a, b) => a.dias - b.dias);

  if (!candidatos.length) return semRisco();

  const { jogo, dias } = candidatos[0];
  const alta = prioridadeAlta(jogo.competicao);
  const mataMata = alta && ehMataMata(jogo.fase);
  const grupos = alta && ehFaseDeGrupos(jogo.fase);
  const derby = !!jogo.ehDerby;

  const nomeComp = jogo.competicao?.trim() || "competição prioritária";
  const faseTxt = jogo.fase?.trim() || null;

  /* Mais de 5 dias de descanso: o time chega inteiro, sem ajuste. */
  if (dias > 5) return semRisco();

  /* O próximo jogo está em cima (≤1 dia): reservas quase certos. */
  if (dias <= 1 && (mataMata || alta)) {
    return montar("alto", dias, nomeComp, faseTxt, mataMata, `jogo em cima (${dias}d)`);
  }

  /* MATA-MATA em 2–3 dias → ALTO. */
  if (mataMata && dias <= 3) {
    return montar("alto", dias, nomeComp, faseTxt, true, "mata-mata");
  }

  /* MATA-MATA em 4 dias → MÉDIO (o time ainda abre o jogo). */
  if (mataMata && dias === 4) {
    return montar("medio", dias, nomeComp, faseTxt, true, "mata-mata em 4 dias");
  }

  /* Fase de grupos/liga importante ou derby em 3–4 dias → MÉDIO. */
  if ((grupos || derby) && dias >= 3 && dias <= 4) {
    return montar("medio", dias, nomeComp, faseTxt, false, derby && !grupos ? "derby" : "fase de grupos");
  }

  /* Competição prioritária em 2–4 dias, sem fase publicada → MÉDIO por prudência. */
  if (alta && dias <= 4) {
    return montar("medio", dias, nomeComp, faseTxt, mataMata, "competição prioritária");
  }

  return semRisco();
}

function montar(
  nivel: "alto" | "medio",
  dias: number,
  competicao: string,
  fase: string | null,
  mataMata: boolean,
  motivo: string,
): RiscoRotacao {
  const fator = nivel === "alto" ? FATOR_ALTO : FATOR_MEDIO;
  const reducao = Math.round((1 - fator) * 100);
  const quando = dias <= 0 ? "hoje/amanhã" : `em ${dias} dia${dias === 1 ? "" : "s"}`;
  const trecho = fase ? `${competicao} (${fase})` : competicao;

  return {
    nivel,
    fator,
    dias,
    competicao,
    fase,
    mataMata,
    resumo: `${trecho} ${quando} — ${motivo}`,
    explicacao:
      `O time tem um jogo decisivo da ${competicao} ${quando}. ` +
      `Alta probabilidade de poupar titulares. ` +
      `Modelo ajustou o xG ofensivo em −${reducao}%.`,
    mercados: mercadosDoRisco(nivel),
  };
}

/**
 * Junta os dois lados num ajuste que o motor aplica ao λ e a UI abre.
 *
 * Nunca lança: qualquer lado ausente vira `semRisco()` (fator 1,00).
 */
export function ajusteDeRotacao(
  casa: RiscoRotacao | null | undefined,
  fora: RiscoRotacao | null | undefined,
): AjusteRotacao {
  const c = casa ?? semRisco();
  const f = fora ?? semRisco();
  const partes: string[] = [];
  if (c.fator < 1) partes.push(`mandante ×${c.fator.toFixed(2).replace(".", ",")}`);
  if (f.fator < 1) partes.push(`visitante ×${f.fator.toFixed(2).replace(".", ",")}`);

  return {
    fatorCasa: c.fator,
    fatorFora: f.fator,
    casa: c,
    fora: f,
    aviso: partes.length
      ? `Risco de rotação ajustou o λ de ataque (${partes.join(" · ")}).`
      : null,
  };
}
