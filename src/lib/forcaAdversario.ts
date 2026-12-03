/**
 * Fator de Ajuste do Adversário — módulo PURO (sem I/O, sem banco, sem rede).
 *
 * O problema que isto resolve: "ganhou 3 pontos" não diz o mesmo se o
 * adversário era o líder ou o lanterna. Uma vitória contra o forte vale mais
 * que uma vitória contra o fraco; uma derrota para o forte dói menos que uma
 * derrota para o fraco. É exatamente a leitura que o MFP do UniScore publica
 * ("o MFP varia de acordo com o adversário em cada confronto"), com a diferença
 * de que aqui a regra é explícita e testada.
 *
 * Escala:
 *   • `forca` é um número de 0 (mais fraco da liga) a 1 (mais forte), com
 *     0.5 = time médio. Vem da pontuação por jogo dentro da PRÓPRIA liga
 *     (`forcasDaTabela`) — nunca de uma média de liga inventada.
 *   • O multiplicador vai de `FATOR_MIN` (adversário fraco) a `FATOR_MAX`
 *     (adversário forte), passando por 1.0 exatamente no time médio.
 *
 * Regra de ouro: sem força do adversário, fator = 1 e nada muda. Ausência de
 * dado não vira número — vira neutro.
 */

/** Piso do multiplicador: vitória contra o lanterna conta 80%. */
export const FATOR_MIN = 0.8;
/** Teto do multiplicador: vitória contra o líder conta 150%. */
export const FATOR_MAX = 1.5;
/** Time médio da liga. */
export const FORCA_NEUTRA = 0.5;
/** Abaixo disso a "tabela" é ruído (2-3 times, início de competição). */
export const MIN_TIMES_TABELA = 4;
/** Empate recebe metade do efeito: não é resultado bom nem ruim. */
export const MEIA_FORCA_EMPATE = 0.5;
/** Abaixo disso não há forças suficientes para ajustar uma média. */
export const MIN_FORCAS = 3;
/**
 * Intensidade padrão do ajuste (1 = regra cheia: 0.8× no lanterna, 1.5× no líder).
 *
 * É o "knob" de calibração: 0 desliga o ajuste (fator 1 em tudo), 0.5 aplica
 * metade da amplitude e 2 dobra. A fórmula não muda — só a amplitude.
 */
export const INTENSIDADE_PADRAO = 1;
/** Limite do knob: abaixo de 0 inverteria o sinal, acima de 2 explode o λ. */
export const INTENSIDADE_MAX = 2;
/** Ajuste abaixo de 2% é ruído de arredondamento e não vale mexer no número. */
export const MIN_AJUSTE = 0.02;

const arred3 = (v: number) => Math.round(v * 1000) / 1000;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Normaliza a intensidade: NaN/vazio → padrão; fora da faixa → clampada. */
export function normalizarIntensidade(intensidade: number | null | undefined): number {
  if (intensidade == null || !Number.isFinite(Number(intensidade))) return INTENSIDADE_PADRAO;
  return arred3(clamp(Number(intensidade), 0, INTENSIDADE_MAX));
}

/** Linha mínima de uma tabela de classificação — o que o provedor entrega. */
export type LinhaTabela = {
  teamId?: string;
  name: string;
  /** jogos disputados */
  gp: number;
  /** pontos conquistados */
  pts: number;
};

export type MapaForcas = {
  /** força 0..1 por id de time do provedor */
  porId: Map<string, number>;
  /** força 0..1 por nome normalizado (fallback quando o id não casa) */
  porNome: Map<string, number>;
  /** times que entraram no cálculo */
  times: number;
  /** extremos de pontos por jogo usados na normalização */
  minPPG: number | null;
  maxPPG: number | null;
};

/** Normaliza pontos por jogo para 0..1 dentro dos extremos da liga. */
export function forcaPorPPG(ppg: number, minPPG: number, maxPPG: number): number {
  if (!Number.isFinite(ppg)) return FORCA_NEUTRA;
  const faixa = maxPPG - minPPG;
  if (!Number.isFinite(faixa) || faixa <= 0) return FORCA_NEUTRA;
  return arred3(clamp((ppg - minPPG) / faixa, 0, 1));
}

/** Normaliza nome de time (sem acento, minúsculo) para casar provedor × tabela. */
function normalizarNome(nome: string): string {
  return String(nome || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Constrói o mapa de forças a partir da classificação real.
 * Times sem jogos (gp = 0) ficam de fora: 0 pontos em 0 jogos não é "fraco",
 * é ausência de dado.
 */
export function forcasDaTabela(rows: readonly LinhaTabela[] | null | undefined): MapaForcas {
  const vazia: MapaForcas = { porId: new Map(), porNome: new Map(), times: 0, minPPG: null, maxPPG: null };
  const validas = (rows || []).filter(
    (r) => r && Number.isFinite(Number(r.gp)) && Number(r.gp) > 0 && Number.isFinite(Number(r.pts)),
  );
  if (validas.length < MIN_TIMES_TABELA) return vazia;

  const ppgs = validas.map((r) => Number(r.pts) / Number(r.gp));
  const minPPG = Math.min(...ppgs);
  const maxPPG = Math.max(...ppgs);

  const porId = new Map<string, number>();
  const porNome = new Map<string, number>();
  validas.forEach((r, i) => {
    const forca = forcaPorPPG(ppgs[i], minPPG, maxPPG);
    if (r.teamId) porId.set(String(r.teamId), forca);
    porNome.set(normalizarNome(r.name), forca);
  });

  return { porId, porNome, times: validas.length, minPPG: arred3(minPPG), maxPPG: arred3(maxPPG) };
}

/** Busca a força de um time no mapa, por id e depois por nome. `null` = desconhecida. */
export function forcaDoTime(
  mapa: MapaForcas | null | undefined,
  time: { id?: string | null; name?: string | null } | null | undefined,
): number | null {
  if (!mapa || !time) return null;
  if (time.id && mapa.porId.has(String(time.id))) return mapa.porId.get(String(time.id)) ?? null;
  if (time.name) {
    const v = mapa.porNome.get(normalizarNome(String(time.name)));
    if (v != null) return v;
  }
  return null;
}

/**
 * Multiplicador bruto pela força do adversário: 0.8 no lanterna, 1.0 no time
 * médio, 1.5 no líder — duas retas com o joelho em `FORCA_NEUTRA` para que o
 * time médio seja de fato neutro.
 *
 * `intensidade` (padrão 1) escala só a AMPLITUDE em torno de 1, sem tocar no
 * ponto neutro: 0 devolve 1, 0.5 devolve metade do desvio, 2 dobra.
 */
export function fatorPorForca(
  forca: number | null | undefined,
  intensidade: number | null | undefined = INTENSIDADE_PADRAO,
): number {
  if (forca == null || !Number.isFinite(Number(forca))) return 1;
  const f = clamp(Number(forca), 0, 1);
  const cheio =
    f >= FORCA_NEUTRA
      ? 1 + (f - FORCA_NEUTRA) * 2 * (FATOR_MAX - 1)
      : 1 - (FORCA_NEUTRA - f) * 2 * (1 - FATOR_MIN);
  return arred3(1 + (cheio - 1) * normalizarIntensidade(intensidade));
}

/**
 * Fator aplicado ao VALOR de um jogo (pontos, gols marcados, saldo).
 *
 *   vitória .......... o multiplicador cheio (forte = 1.5, fraco = 0.8)
 *   empate ........... metade do efeito (empate com o líder vale mais)
 *   derrota .......... espelho (2 − fator): cair contra o líder conta 0.5,
 *                      cair contra o lanterna conta 1.2
 */
export function fatorAjusteAdversario(
  resultado: "V" | "E" | "D" | string | null | undefined,
  forca: number | null | undefined,
  intensidade: number | null | undefined = INTENSIDADE_PADRAO,
): number {
  const bruto = fatorPorForca(forca, intensidade);
  const r = String(resultado || "").toUpperCase();
  if (r === "E") return arred3(1 + (bruto - 1) * MEIA_FORCA_EMPATE);
  if (r === "D") return arred3(2 - bruto);
  return bruto;
}

/**
 * Fator para gols SOFRIDOS: é o espelho do ataque.
 * Sofrer 2 gols do líder é menos grave que sofrer 2 do lanterna, então o valor
 * entra com peso menor (2 − fator).
 */
export function fatorAjusteGolsSofridos(
  forca: number | null | undefined,
  intensidade: number | null | undefined = INTENSIDADE_PADRAO,
): number {
  return arred3(2 - fatorPorForca(forca, intensidade));
}

/** Pontos do jogo ponderados pela força do adversário (0/1/3 × fator). */
export function pontosAjustados(
  resultado: "V" | "E" | "D" | string | null | undefined,
  forca: number | null | undefined,
  intensidade: number | null | undefined = INTENSIDADE_PADRAO,
): number {
  const r = String(resultado || "").toUpperCase();
  const base = r === "V" ? 3 : r === "E" ? 1 : 0;
  if (!base) return 0;
  return arred3(base * fatorAjusteAdversario(r, forca, intensidade));
}
