/**
 * PESO REAL DO DESFALQUE NO λ — módulo PURO (sem db, sem fetch, sem next).
 *
 * O motor de expectativa (`runModel`) sabe o quanto um time ataca; ele não sabe
 * *quem* está em campo. Este módulo é a ponte: transforma a lista de desfalques
 * publicada pelo fornecedor (`hub_lineup_player`, role = sidelined) em um
 * multiplicador do λ de ataque daquele lado.
 *
 * ## Por que "proporcional" não é a fatia de produção do elenco
 *
 * O caminho oficial (`hub/model.lineupFactor`) tem o elenco inteiro com minutos
 * e gols, então lá a conta é `produção disponível ÷ produção total`. Aqui NÃO
 * temos o elenco: a lista de desfalques traz só os ausentes, com gols e
 * assistências da temporada. Sem denominador, uma "fatia" seria inventada.
 *
 * O que fazemos então — e é honesto — é escalar pela **evidência do jogador**:
 * quantas participações em gol (gols + assistências) ele tem na temporada,
 * comparado ao que se espera de um jogador decisivo (`PARTICIPACOES_DECISIVAS`).
 * É monotônico, limitado e fácil de auditar: 8 participações = teto de 10% do
 * ataque; 4 = 5%; 1 = 1,25%.
 *
 * ## Limites que não podem sair
 *
 * 1. `DESFALQUE_GENERICO` (5%) só entra quando o banco **não** tem a produção do
 *    jogador — exatamente a redução genérica pedida, e a UI diz que é genérica.
 * 2. Nenhum jogador tira mais que `DESFALQUE_TETO_JOGADOR` do ataque.
 * 3. Nenhum lado perde mais que `DESFALQUE_TETO_LADO`, por muitos desfalques
 *    que sejam: λ é expectativa de gols de um time inteiro, não de um jogador.
 * 4. Só o ATAQUE se move. Desfalque de zagueiro não entra aqui — o motor não
 *    reduz λ defensivo, e fingir que reduz seria inventar.
 *
 * Regra de Ouro do projeto: sem desfalque publicado, fator = 1,00 e nenhum
 * aviso. Nunca "provavelmente desfalcado".
 */

/** Um desfalque como o fornecedor publica (subconjunto de `LinhaDesfalque`). */
export type DesfalqueJogador = {
  jogador: string;
  lado: "casa" | "fora";
  gols?: number | null;
  assistencias?: number | null;
  motivo?: string | null;
};

/** Redução genérica por desfalque sem estatística do jogador (5% do ataque). */
export const DESFALQUE_GENERICO = 0.05;
/** Teto de redução por jogador (10% do ataque do lado). */
export const DESFALQUE_TETO_JOGADOR = 0.1;
/** Teto de redução por lado (18% do ataque, somando todos os desfalques). */
export const DESFALQUE_TETO_LADO = 0.18;
/** Participações em gol que tornam um jogador "decisivo" para efeito do teto. */
export const PARTICIPACOES_DECISIVAS = 8;

/** Abaixo disso o fator é ruído de arredondamento e não entra na conta. */
const EPS = 0.0005;

export type ImpactoDesfalque = {
  lado: "casa" | "fora";
  jogador: string;
  /** Gols + assistências na temporada (0 quando o banco não tem o dado). */
  participacoes: number;
  /** Fração do ataque do lado que este jogador tira (0..`DESFALQUE_TETO_JOGADOR`). */
  reducao: number;
  /** `true` = a redução veio da produção real; `false` = redução genérica. */
  medido: boolean;
};

export type AjusteDesfalque = {
  /** Multiplicador do λ de ataque do mandante (1,00 = nada mudou). */
  fatorCasa: number;
  /** Multiplicador do λ de ataque do visitante. */
  fatorFora: number;
  impactos: ImpactoDesfalque[];
  /** Frase de uma linha por lado, pronta para a UI. `null` = lado sem desfalque. */
  detalheCasa: string | null;
  detalheFora: string | null;
  /** Aviso geral (só quando algum λ se moveu). */
  aviso: string | null;
};

const num = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
};

const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;
const sinal = (f: number) => `×${f.toFixed(2).replace(".", ",")}`;

/**
 * Redução de ataque causada por UM desfalque.
 *
 * Com produção conhecida: proporcional às participações em gol, até o teto.
 * Sem produção conhecida: `DESFALQUE_GENERICO`.
 */
export function reducaoDoJogador(d: DesfalqueJogador): {
  reducao: number;
  medido: boolean;
  participacoes: number;
} {
  const gols = num(d?.gols);
  const assists = num(d?.assistencias);
  /* Nenhum dos dois publicado → não há evidência do jogador: redução genérica. */
  if (gols == null && assists == null) return { reducao: DESFALQUE_GENERICO, medido: false, participacoes: 0 };

  const participacoes = Math.max(0, gols ?? 0) + Math.max(0, assists ?? 0);
  /* Jogador sem participação em gol na temporada: ataque não muda (honesto). */
  if (participacoes <= 0) return { reducao: 0, medido: true, participacoes: 0 };
  const reducao = DESFALQUE_TETO_JOGADOR * Math.min(1, participacoes / PARTICIPACOES_DECISIVAS);
  return { reducao, medido: true, participacoes };
}

/**
 * Ajuste completo de um jogo: fatores por lado + evidência de cada jogador.
 *
 * Nunca lança: entrada vazia, nula ou lixo devolve `fatorCasa = fatorFora = 1`.
 */
export function ajusteDeDesfalques(desfalques: DesfalqueJogador[] | null | undefined): AjusteDesfalque {
  const vazio: AjusteDesfalque = {
    fatorCasa: 1,
    fatorFora: 1,
    impactos: [],
    detalheCasa: null,
    detalheFora: null,
    aviso: null,
  };
  if (!Array.isArray(desfalques) || !desfalques.length) return vazio;

  const impactos: ImpactoDesfalque[] = [];
  /* Um nome por lado (o fornecedor pode repetir o mesmo jogador em dois snapshots). */
  const vistos = new Set<string>();

  for (const d of desfalques) {
    const nome = typeof d?.jogador === "string" ? d.jogador.trim() : "";
    if (!nome) continue; /* Regra de Ouro: sem nome, sem impacto */
    const lado: "casa" | "fora" = d.lado === "fora" ? "fora" : "casa";
    const chave = `${lado}|${nome.toLowerCase()}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);

    const { reducao, medido, participacoes } = reducaoDoJogador(d);
    /* Redução zero (jogador sem participação) não entra na lista: não move nada. */
    if (reducao < EPS) continue;
    impactos.push({ lado, jogador: nome, participacoes, reducao: +reducao.toFixed(4), medido });
  }

  if (!impactos.length) return vazio;

  const ladoFator = (lado: "casa" | "fora") => {
    const soma = impactos.filter((i) => i.lado === lado).reduce((s, i) => s + i.reducao, 0);
    const cortado = Math.min(soma, DESFALQUE_TETO_LADO);
    return +(1 - cortado).toFixed(4);
  };

  const detalheDe = (lado: "casa" | "fora"): string | null => {
    const lista = impactos.filter((i) => i.lado === lado);
    if (!lista.length) return null;
    const soma = lista.reduce((s, i) => s + i.reducao, 0);
    const cortado = Math.min(soma, DESFALQUE_TETO_LADO);
    const nomes = lista
      .slice(0, 4)
      .map((i) => `${i.jogador} (${i.medido ? `${i.participacoes} gol${i.participacoes === 1 ? "" : "s"}/assist.` : "sem estatística"})`)
      .join(", ");
    const resto = lista.length > 4 ? ` e mais ${lista.length - 4}` : "";
    return `Fora: ${nomes}${resto}. Ataque ${sinal(1 - cortado)} (−${pct(cortado)} do λ).`;
  };

  const fatorCasa = ladoFator("casa");
  const fatorFora = ladoFator("fora");
  const cortadoEmAlgumLado = impactos.some((i) => {
    const soma = impactos.filter((x) => x.lado === i.lado).reduce((s, x) => s + x.reducao, 0);
    return soma > DESFALQUE_TETO_LADO + EPS;
  });

  const partes: string[] = [];
  if (fatorCasa < 1) partes.push(`mandante ${sinal(fatorCasa)}`);
  if (fatorFora < 1) partes.push(`visitante ${sinal(fatorFora)}`);
  const genericos = impactos.filter((i) => !i.medido).length;
  const aviso =
    `Desfalques ajustaram o λ de ataque (${partes.join(" · ")}).` +
    (genericos ? ` ${genericos} sem estatística no banco: redução genérica de ${pct(DESFALQUE_GENERICO)} cada.` : "") +
    (cortadoEmAlgumLado ? ` Teto de ${pct(DESFALQUE_TETO_LADO)} por lado aplicado.` : "");

  return {
    fatorCasa,
    fatorFora,
    impactos,
    detalheCasa: detalheDe("casa"),
    detalheFora: detalheDe("fora"),
    aviso,
  };
}
