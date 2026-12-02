/**
 * PLAYER LAST 10 — média do jogador nos últimos jogos, IGNORANDO os jogos em
 * que ele não entrou em campo.
 *
 * Módulo PURO (sem rede, sem banco). Recebe uma entrada por jogo (mais recente
 * primeiro) com o valor da métrica, os minutos e as flags de substituição, e
 * devolve a média + as contagens + a série para a UI.
 *
 * Regra de ouro (dados): se a fonte não publicou os minutos de um jogo, o jogo
 * continua na lista com `minutos: null` (a UI mostra "Indisponível") — NUNCA
 * assume 90. E jogo em que o jogador não entrou (`jogou: false`) NÃO entra na
 * média, então banco/lesão não puxam o número para baixo.
 */

export type JogoJogador = {
  /** Data ISO do jogo (opcional, repassada para a UI). */
  data?: string;
  /** Adversário (opcional, repassado para a UI). */
  adversario?: string;
  /** Valor da métrica no jogo; `null` quando a fonte não publicou. */
  valor: number | null;
  /** Minutos jogados; `null` = fonte não informou (mostrar "Indisponível"). */
  minutos: number | null;
  /** Entrou em campo (titular ou entrou no decorrer); `null` = desconhecido. */
  entrou: boolean | null;
  /** Foi substituído (saiu no decorrer); `null` = desconhecido. */
  saiu: boolean | null;
  /** `false` = não entrou em campo neste jogo (fica fora da média). */
  jogou: boolean;
};

export type ResumoJogador = {
  /** Média só dos jogos em que entrou E tem valor. `null` quando não há base. */
  media: number | null;
  /** Jogos que entraram na média (jogou && valor != null). */
  amostra: number;
  /** Quantos dos jogos da janela ele entrou em campo. */
  jogou: number;
  /** Quantos dos jogos da janela ele não entrou. */
  naoJogou: number;
  /** `true` quando não há nenhum jogo com valor para calcular. */
  indisponivel: boolean;
  /** Janela já cortada (mais recente primeiro), para a UI. */
  jogos: JogoJogador[];
};

/** Janela padrão pedida pelo produto. */
export const JANELA_PADRAO = 10;

/**
 * Calcula a média dos últimos `janela` jogos excluindo quem não entrou.
 *
 * `entradas` deve vir do jogo mais recente para o mais antigo (a mesma ordem
 * de `getTeamHistory`). Jogos sem valor entram na lista mas não na média.
 */
export function mediaUltimosJogos(
  entradas: readonly JogoJogador[] | null | undefined,
  janela: number = JANELA_PADRAO,
): ResumoJogador {
  const n = Number.isFinite(janela) && janela > 0 ? Math.floor(janela) : JANELA_PADRAO;
  const jogos = (entradas ?? []).slice(0, n);

  const jogou = jogos.filter((j) => j.jogou).length;
  const naoJogou = jogos.length - jogou;

  const valores = jogos
    .filter((j) => j.jogou && j.valor != null && Number.isFinite(j.valor as number))
    .map((j) => j.valor as number);

  const media = valores.length ? valores.reduce((s, v) => s + v, 0) / valores.length : null;

  return {
    media: media == null ? null : +media.toFixed(2),
    amostra: valores.length,
    jogou,
    naoJogou,
    indisponivel: valores.length === 0,
    jogos,
  };
}

/**
 * Preenche os minutos que a fonte principal (ESPN) não publicou com o valor
 * vindo da API-Football.
 *
 * Só TOCA em quem está `null`: minuto já existente nunca é sobrescrito, valor
 * inválido (negativo, NaN) é ignorado e `undefined`/furo no array mantém o
 * `null` original. Também ignora jogo em que o atleta NÃO entrou (`jogou:
 * false`) — mostrar "90'" num jogo marcado como "não jogou" seria contraditório.
 * Assim, sem dado confiável o card continua "Indisponível" — nada de assumir
 * 90 minutos.
 *
 * `minutos` vem alinhado com `entradas` (mesmo índice/ordem).
 */
export function aplicarMinutos(
  entradas: readonly JogoJogador[],
  minutos: readonly (number | null | undefined)[] | null | undefined,
): JogoJogador[] {
  return entradas.map((j, i) => {
    const atual = j.minutos;
    if (atual != null) return j;
    if (!j.jogou) return j;
    const bruto = minutos?.[i];
    if (bruto == null) return j;
    const n = Number(bruto);
    if (!Number.isFinite(n) || n < 0) return j;
    return { ...j, minutos: n };
  });
}
