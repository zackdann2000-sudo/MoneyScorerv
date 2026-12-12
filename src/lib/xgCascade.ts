/**
 * CASCATA SUPREMA DO xG — a ordem de tentativa e as regras de corte.
 *
 * POR QUE ESTE MÓDULO É PURO
 * A ordem de fallback é a decisão que mais dói errar: inverter duas fontes
 * troca xG medido por xG estimado sem quebrar nenhum tipo, e o erro só aparece
 * semanas depois na calibração. Por isso a orquestração mora aqui, sem `db`,
 * sem `fetch` e sem `next`: o teste unitário passa fornecedores falsos e
 * verifica a ORDEM e o CURTO-CIRCUITO de verdade.
 *
 * As chamadas reais (rede + Neon) ficam em `understatStore.ts` e em
 * `xgOfficial.ts`, que importam este módulo.
 *
 * A ORDEM (de cima para baixo, primeira que responde vence):
 *
 *   1. Understat      — xG medido, temporada inteira, grátis. Só top-6 europeu.
 *   2. API-Football   — xG medido por partida (`expected_goals` no boxscore).
 *                       Cota de 100 req/dia no free; cache 24h no Neon.
 *   3. SportMonks     — xG medido quando o plano inclui (`xgfixture`).
 *   4. ESPN           — ESTIMADO por chutes (não é xG oficial). Último recurso,
 *                       e o único que nunca falha porque vem no boxscore que o
 *                       app já baixou.
 *
 * REGRA DE OURO: "estimado" nunca se passa por "oficial". Quem chama recebe
 * `estimado: boolean` e a UI usa isso para escrever "Est." em vez de "Oficial".
 *
 * VALIDAÇÃO (não é degrau da cascata): o Football Charts não entra na fila
 * como fornecedor — ele serve para CONFERIR o xG que a cascata escolheu. Se o
 * número dele divergir mais de 15% do escolhido, o dado não é trocado nem
 * descartado: ele é marcado como "baixa confiança" e a UI avisa. Trocar a fonte
 * no meio por causa de uma segunda opinião quebraria a série histórica; marcar
 * preserva o número e deixa a dúvida visível. Ver `validarXg`.
 *
 * ⏸️ DESLIGADO HOJE: o xG do Football Charts (`home_xg`/`away_xg`) é
 * `PaidPlanRequired` — na key free a coluna volta `NaN`, então `validarXg`
 * devolve "sem segunda fonte" e o selo continua "Oficial". Nenhum produtor
 * preenche `validacao` até o plano pago. Ver docs/FERRAMENTAS_EXTERNAS.md §4.
 */

/** De onde veio o xG. `espn` é ESTIMADO por chutes; o resto é medido. */
export type XgFonte = "understat" | "api-football" | "sportmonks" | "espn";

/**
 * O número é xG MEDIDO (não estimativa por chutes)?
 *
 * Existe porque a UI precisa decidir entre escrever "Oficial" e "Est.", e antes
 * disso a comparação era `=== "api-football"` — o que depois da cascata passou a
 * rotular Understat (medido) como estimativa. Uma função só, usada por modelo e
 * por tela, impede as duas pontas de divergirem de novo.
 */
export const xgMedido = (f: XgFonte | null | undefined): boolean =>
  f === "understat" || f === "api-football" || f === "sportmonks";

export type XgValor = {
  xgFor: number;
  xgAgainst: number;
  /** Quantos jogos entraram na média. `0` = sem amostra (não usar o número). */
  sample: number;
  fonte: XgFonte;
  /** `true` só para o chute-based da ESPN — a UI precisa saber. */
  estimado: boolean;
  /**
   * Segunda opinião sobre este número (Football Charts). `null`/ausente = não
   * houve conferência. Quando existe e acusa divergência grande, a UI escreve
   * "baixa confiança" ao lado do selo — o valor NÃO é trocado.
   */
  validacao?: ConfiancaXg | null;
};

export type Tentativa = { provider: string; ok: boolean; reason?: string };

export type ResultadoCascata<T> = {
  data: T | null;
  /** Rótulo humano de quem respondeu ("Understat", "ESPN (estimado)"). */
  source: string;
  attempts: Tentativa[];
};

/** Um fornecedor da cascata. `null` = "não tenho este dado", cai para o próximo. */
export type FornecedorXg = {
  nome: string;
  /** Rótulo publicado quando este fornecedor vence. */
  rotulo: string;
  /** `false` = nem tenta (sem chave, sem cache, liga fora da cobertura). */
  disponivel: () => boolean;
  buscar: () => Promise<XgValor | null>;
};

const motivo = (e: unknown) => String((e as Error)?.message || e || "falha").slice(0, 160);

/**
 * Um valor só vale se for número finito e não negativo.
 *
 * xG negativo é impossível e geralmente significa payload trocado; `NaN` vem de
 * `Number("abc")`. Em qualquer um dos dois o número é DESCARTADO — melhor cair
 * para o próximo fornecedor do que propagar lixo para o modelo.
 */
export function xgValido(v: XgValor | null | undefined): v is XgValor {
  if (!v) return false;
  const { xgFor, xgAgainst, sample } = v;
  return (
    Number.isFinite(xgFor) &&
    Number.isFinite(xgAgainst) &&
    Number.isFinite(sample) &&
    xgFor >= 0 &&
    xgAgainst >= 0 &&
    sample > 0
  );
}

/**
 * Roda a cascata na ordem recebida e para no primeiro fornecedor que devolver
 * valor válido. NUNCA lança: erro de um fornecedor é registrado em `attempts`
 * e a fila continua. Se todos falharem, devolve `data: null` + motivo de cada um.
 */
export async function rodarCascataXg(
  fornecedores: FornecedorXg[]
): Promise<ResultadoCascata<XgValor>> {
  const attempts: Tentativa[] = [];

  for (const f of fornecedores) {
    let pode = false;
    try {
      pode = f.disponivel();
    } catch (e) {
      attempts.push({ provider: f.nome, ok: false, reason: motivo(e) });
      continue;
    }
    if (!pode) {
      attempts.push({ provider: f.nome, ok: false, reason: "indisponível neste contexto" });
      continue;
    }

    try {
      const v = await f.buscar();
      if (xgValido(v)) {
        attempts.push({ provider: f.nome, ok: true });
        return { data: v, source: f.rotulo, attempts };
      }
      attempts.push({
        provider: f.nome,
        ok: false,
        reason: v ? "valor inválido (xG negativo, NaN ou amostra vazia)" : "sem dado",
      });
    } catch (e) {
      attempts.push({ provider: f.nome, ok: false, reason: motivo(e) });
    }
  }

  return { data: null, source: "indisponível", attempts };
}

/**
 * Cascata do xG de TIME, montada com os fornecedores reais.
 *
 * O Understat entra primeiro **só** quando a liga é uma das seis dele — nas
 * outras ele nem é consultado (`disponivel()` devolve `false`), porque não
 * existe temporada para buscar e a chamada seria desperdício de latência.
 */
export function montarCascataTime(opts: {
  ligaUnderstat: string | null;
  understat: () => Promise<XgValor | null>;
  apiFootball: () => Promise<XgValor | null>;
  sportmonks: () => Promise<XgValor | null>;
  espn: () => Promise<XgValor | null>;
}): FornecedorXg[] {
  return [
    {
      nome: "understat",
      rotulo: "Understat",
      disponivel: () => !!opts.ligaUnderstat,
      buscar: opts.understat,
    },
    { nome: "api-football", rotulo: "API-Football", disponivel: () => true, buscar: opts.apiFootball },
    { nome: "sportmonks", rotulo: "SportMonks", disponivel: () => true, buscar: opts.sportmonks },
    {
      nome: "espn",
      rotulo: "ESPN (estimado por chutes)",
      disponivel: () => true,
      buscar: opts.espn,
    },
  ];
}

/**
 * Mapeia nome de liga do projeto -> slug do Understat. `null` = fora do top-6.
 *
 * CUIDADO COM O "SÉRIE A" AMBÍGUO. A busca é por SUBSTRING do nome normalizado,
 * e "Brasileirão Série A" vira `brasileiraoseriea` — que casa com `/seriea/` e
 * daria o xG da Serie A **italiana** para clubes brasileiros. Por isso as
 * exclusões vêm primeiro (nacional/brasileiro/argentino/...), e os padrões são
 * ancorados no começo ou delimitados. Devolver `null` é sempre melhor que
 * devolver a liga errada: o `null` só custa a fonte 1 da cascata.
 */
export function ligaUnderstatPara(nomeLiga: string | null | undefined): string | null {
  const n = String(nomeLiga ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

  if (!n) return null;

  /* 1. Fora do top-6 europeu — inclusive "série a" de outro país. */
  if (/brasileir|brasil|argent|libertadores|sudamericana|mls|liga\s*mx|eredivisie|primeira|superlig|proleague|championship/.test(n)) {
    return null;
  }

  /* 2. Top-6. `^` no código do fornecedor evita casar no meio de outro nome. */
  if (/premierleague|^epl$|^eng1$|inglaterra/.test(n)) return "EPL";
  if (/laliga|^primera$|^esp1$|espanha/.test(n)) return "La_liga";
  if (/bundesliga|^ger1$|alemanha/.test(n)) return "Bundesliga";
  if (/^seriea$|^ita1$|italia|serieaitaliana/.test(n)) return "Serie_A";
  if (/ligue1|^fra1$|franca/.test(n)) return "Ligue_1";
  if (/^rfpl$|^rpl$|russia/.test(n)) return "RFPL";

  return null;
}

/** TTL do cache do Understat: 12h. Exportado para o store e para o teste. */
export const UNDERSTAT_TTL_MS = 12 * 60 * 60 * 1000;

/** O cache venceu? (usado pelo store; puro para poder ser testado) */
export function cacheVencido(updatedAt: Date | string | null | undefined, agora = Date.now()): boolean {
  if (!updatedAt) return true;
  const t = new Date(updatedAt).getTime();
  if (!Number.isFinite(t)) return true;
  return agora - t >= UNDERSTAT_TTL_MS;
}

/**
 * Escolhe a temporada do Understat a partir do ano do calendário.
 *
 * O Understat nomeia a temporada pelo ANO DE INÍCIO (2025 = 2025/26), enquanto
 * o resto do projeto usa "2025-26". A temporada europeia começa em agosto:
 * de julho em diante vale o ano corrente; antes disso, o anterior.
 */
export function temporadaUnderstat(agora = new Date()): number {
  const ano = agora.getUTCFullYear();
  const mes = agora.getUTCMonth() + 1; // 1..12
  return mes >= 7 ? ano : ano - 1;
}

/* ------------------------------------------------------------------ */
/* CONFERÊNCIA DO xG (Football Charts) — não é degrau da cascata       */
/* ------------------------------------------------------------------ */

/**
 * Fontes que só CONFEREM o xG de outra fonte, nunca o substituem.
 *
 * ⏸️ `football-charts` depende do plano pago (ver cabeçalho do módulo). O tipo já
 * existe para a conferência não virar um `string` solto no dia do upgrade.
 */
export type XgFonteValidacao = "football-charts";

/**
 * A partir de quanto o xG de conferência é considerado divergente (15%).
 *
 * Comparação relativa ao xG do fornecedor vencedor, por lado (pró/contra), e
 * vale o **maior** dos dois: um ataque que bate e uma defesa que não bate já é
 * dado em que não se pode confiar para o modelo.
 */
export const LIMIAR_DIVERGENCIA_XG = 0.15;

/** O xG que veio só para conferir (Football Charts). */
export type ValidacaoXg = {
  fonte: XgFonteValidacao;
  xgFor: number;
  xgAgainst: number;
};

export type ConfiancaXg = {
  /** `true` = as duas fontes discordam além do limiar; a UI avisa. */
  baixaConfianca: boolean;
  /**
   * Maior divergência relativa entre as duas fontes (0.15 = 15%). `null`
   * quando não houve conferência possível (sem segunda fonte, xG estimado ou
   * número inválido de qualquer lado).
   */
  divergenciaPct: number | null;
  /** Por que não houve conferência (ou por que foi marcada). `null` = tudo ok. */
  motivo: string | null;
};

const SEM_CONFERENCIA = (motivo: string): ConfiancaXg => ({
  baixaConfianca: false,
  divergenciaPct: null,
  motivo,
});

/**
 * Divergência relativa entre duas médias de xG, por lado, e a maior das duas.
 * Base zero com conferência acima de zero é divergência infinita: não existe
 * percentual de um número sobre nada, e fingir 100% seria inventar.
 */
function divergenciaRelativa(base: number, confere: number): number {
  if (base === 0) return confere === 0 ? 0 : Number.POSITIVE_INFINITY;
  return Math.abs(confere - base) / Math.abs(base);
}

/**
 * Confere o xG escolhido pela cascata contra o do Football Charts.
 *
 * Puro e sem rede: quem tem o segundo número passa aqui. Nunca lança e nunca
 * devolve `baixaConfianca` por falta de dado — ausência de conferência não é
 * desconfiança, é ausência. Só marca quando as DUAS fontes mediram e a
 * diferença passou de `LIMIAR_DIVERGENCIA_XG`.
 *
 * Não confere xG ESTIMADO (ESPN por chutes): comparar estimativa com medição
 * sempre acusa divergência e treinaria a UI a ignorar o aviso.
 */
export function validarXg(
  base: Pick<XgValor, "xgFor" | "xgAgainst" | "estimado" | "fonte"> | null | undefined,
  conferencia: ValidacaoXg | null | undefined,
): ConfiancaXg {
  if (!conferencia) return SEM_CONFERENCIA("sem segunda fonte");
  if (!base) return SEM_CONFERENCIA("sem xG da cascata");
  if (base.estimado) return SEM_CONFERENCIA("xG estimado por chutes não é conferido");

  const numeros = [base.xgFor, base.xgAgainst, conferencia.xgFor, conferencia.xgAgainst];
  if (!numeros.every((n) => Number.isFinite(n) && n >= 0)) {
    return SEM_CONFERENCIA("número inválido na conferência");
  }

  const maior = Math.max(
    divergenciaRelativa(base.xgFor, conferencia.xgFor),
    divergenciaRelativa(base.xgAgainst, conferencia.xgAgainst),
  );

  // `Infinity` sobrevive ao `Math.round` como Infinity — e é o que queremos:
  // divergência sem base é o caso mais grave, não o mais brando.
  const divergenciaPct = Number.isFinite(maior) ? Math.round(maior * 10000) / 10000 : Number.POSITIVE_INFINITY;
  // Compara o valor JÁ ARREDONDADO (o mesmo que a UI mostra). Sem isso,
  // (1.7 − 2.0) / 2.0 dá 0.15000000000000002 e 15% exatos virariam "baixa
  // confiança" por erro de ponto flutuante.
  const baixaConfianca = divergenciaPct > LIMIAR_DIVERGENCIA_XG;

  return {
    baixaConfianca,
    divergenciaPct,
    motivo: baixaConfianca
      ? `${base.fonte} e ${conferencia.fonte} divergem ${(divergenciaPct * 100).toFixed(1)}%`
      : null,
  };
}

/**
 * Devolve o `XgValor` com a conferência anexada (cópia, nunca mutação).
 * Sem conferência devolve o próprio objeto — a cascata não paga por não haver
 * segunda fonte.
 */
export function comValidacao(v: XgValor, conferencia: ValidacaoXg | null | undefined): XgValor {
  if (!conferencia) return v;
  return { ...v, validacao: validarXg(v, conferencia) };
}

/**
 * Selo de xG para a UI: "Oficial", "Oficial · baixa confiança" ou "Est.".
 *
 * Existe para as telas não decidirem o texto cada uma do seu jeito (foi assim
 * que o Understat já saiu rotulado de "Est." uma vez).
 */
export function seloXg(v: { fonte?: XgFonte | null; validacao?: ConfiancaXg | null } | null | undefined): string {
  if (!v?.fonte) return "—";
  if (v.validacao?.baixaConfianca) return "Oficial · baixa confiança";
  return xgMedido(v.fonte) ? "Oficial" : "Est.";
}
