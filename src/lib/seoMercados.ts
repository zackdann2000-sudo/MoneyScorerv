/**
 * Catálogo das páginas de SEO por MERCADO e DATA (`/palpite-futebol-{data}/{mercado}`).
 *
 * FONTE ÚNICA do que cada página é, do que ela promete e do que ela NÃO promete.
 * A rota, o sitemap e o link interno leem daqui — nenhum slug é digitado duas vezes.
 *
 * Por que este arquivo existe separado de `seoLigas.ts`:
 * `/palpites/{liga}` responde "palpites do Brasileirão" (entidade = liga);
 * `/palpite-futebol-hoje/{mercado}` responde "ambas marcam hoje" (entidade =
 * evento + data). São intenções diferentes, com donos diferentes — misturar as
 * duas num arquivo só é como o conteúdo começa a canibalizar a si mesmo.
 *
 * REGRA DE OURO (a mesma do resto do app): página só é INDEXADA quando tem base.
 * Abaixo do piso ela continua no ar (o link não quebra), mas com `noindex`.
 * URL viva ≠ URL indexada — é isso que separa SEO programático de spam.
 *
 * Módulo puro: sem banco, sem rede, sem `Date.now()` escondido (a data entra
 * como parâmetro). Serve para a rota, para o sitemap e para o teste.
 */
import { analisesDegeneradas } from "./seoLigas";

export type FamiliaMercado = "valor" | "resultado" | "gols" | "ambas";

/**
 * Como o número sai do banco para cada linha da tabela.
 *
 * - `valor`: a value bet gravada (`hub_value_bet`) — pick, odd e EV prontos;
 * - `maior`: a maior probabilidade entre as seleções persistidas do mercado;
 * - `fixo`: uma seleção específica (`BTTS/Yes`, `Over/Under/Over 2.5`).
 */
export type SeletorMercado =
  | { tipo: "valor" }
  | { tipo: "maior"; mercado: "1X2" | "DoubleChance" }
  | { tipo: "fixo"; mercado: "BTTS" | "Over/Under"; selecao: string; linha: number };

export type FaqMercado = { pergunta: string; resposta: string };

export type MercadoSeo = {
  /** Segmento da URL: `/palpite-futebol-hoje/{slug}`. */
  slug: string;
  /** Nome que aparece no H1, nos cards e no índice. */
  rotulo: string;
  /** Versão curta para a coluna da tabela. */
  rotuloCurto: string;
  familia: FamiliaMercado;
  seletor: SeletorMercado;
  /**
   * Probabilidade mínima (%) para o jogo ENTRAR na tabela.
   * Não confundir com o piso de indexação (`PISO_JOGOS_MERCADO`): aqui é
   * curadoria da lista, lá é o mínimo de base para o Google indexar.
   */
  piso: number;
  /** Termo principal + variações. Alimenta title/description e o teste de unicidade. */
  termos: string[];
  /** Como o número é calculado. Específico do mercado — nunca genérico. */
  metodologia: string;
  /** O que a página não promete (honestidade explícita, como no resto do app). */
  limite: string;
  faq: FaqMercado[];
  /**
   * `false` = mercado catalogado mas ainda sem dado para publicar.
   *
   * `melhores-dicas` depende de `hub_value_bet` e está desligado por DOIS
   * motivos, ambos medidos em 30/11:
   *
   *  1. o sync do hub roda com `oddsEnabled: false` (a Sportmonks free bloqueia
   *     odds), então análise nova não calcula valor esperado;
   *  2. as odds que EXISTEM em `hub_bookmaker_odd` (1.291 linhas) pertencem a
   *     jogos de 22-23/11 e vêm de análises legadas DEGENERADAS — sem marcador
   *     de amostra e com o mesmo xG de média da liga em todos os jogos da
   *     competição (`resumoDeGenerado`). Cruzá-las com preço real produz EV de
   *     300%-500%: conta certa, dica sem sentido.
   *
   * Por isso o backfill (`npm run hub:backfill-value`) já existe e é a peça que
   * faltava — mas ele se recusa a publicar análise degenerada, e nenhum jogo da
   * janela do SEO (hoje/amanhã/ontem) tem odd. Virar `ativo: true` hoje
   * publicaria página vazia. Vira `true` quando houver, na mesma fixture,
   * análise com amostra real E odd real.
   */
  ativo?: boolean;
};

/* ============================================================
   Mercados da FASE 1 — todos já persistidos em `hub_prediction`
   ============================================================ */

export const MERCADOS_SEO: MercadoSeo[] = [
  {
    slug: "melhores-dicas",
    rotulo: "Melhores dicas do dia",
    rotuloCurto: "Dica",
    familia: "valor",
    seletor: { tipo: "valor" },
    /* Sem value bet gravada não há dica: fica fora das rotas até existir
       fixture com análise de amostra real E odd de verdade. O backfill já roda
       (`npm run hub:backfill-value`), mas hoje só encontra análise degenerada —
       e publicar EV de 500% em cima da média da liga seria pior que página
       nenhuma. Catálogo pronto, página desligada. */
    ativo: false,
    /* EV já é o filtro: quem não tem odd não entra, então o piso de
       probabilidade é o mesmo mínimo que o motor usa para sugerir (`minProbability`). */
    piso: 30,
    termos: ["melhores dicas de apostas hoje", "melhores palpites do dia", "picks com valor"],
    metodologia:
      "A lista é o que o motor escolheu em cada jogo: a seleção com maior valor esperado entre 1X2, ambas marcam, gols e dupla chance. Valor esperado é probabilidade do modelo vezes a odd da casa, menos 1. O pick só aparece quando existe odd publicada para aquela seleção — sem preço, não há valor a comparar.",
    limite:
      "Odd alta não é sinônimo de valor: a lista pode trazer EV positivo em jogo difícil. O histórico de acerto, com lucro e prejuízo, fica aberto em Desempenho.",
    faq: [
      {
        pergunta: "Como as dicas do dia são escolhidas?",
        resposta:
          "Para cada jogo com análise, o motor testa as seleções de 1X2, ambas marcam, gols (1.5, 2.5 e 3.5) e dupla chance contra as odds publicadas. Fica a de maior valor esperado, desde que a probabilidade passe o mínimo do modelo. Sem odd, a seleção não é sugerida.",
      },
      {
        pergunta: "O que é valor esperado (EV)?",
        resposta:
          "É probabilidade multiplicada pela odd, menos 1. EV de +8% quer dizer que, no preço oferecido, a aposta devolve 8% por unidade no longo prazo se a probabilidade do modelo estiver certa. É estimativa, não garantia.",
      },
      {
        pergunta: "Por que às vezes há poucas dicas?",
        resposta:
          "Porque só entra jogo com odd real e com histórico suficiente dos dois times. Dia com poucos jogos nas ligas cobertas rende lista curta — e lista curta é melhor do que lista inflada.",
      },
    ],
  },
  {
    slug: "1x2",
    rotulo: "Resultado (1X2)",
    rotuloCurto: "1X2",
    familia: "resultado",
    seletor: { tipo: "maior", mercado: "1X2" },
    piso: 45,
    termos: ["palpite 1x2 hoje", "probabilidade 1x2", "vitória casa empate fora hoje"],
    metodologia:
      "O 1X2 sai de uma matriz de placares Poisson (com ajuste Dixon-Coles), montada com os gols esperados de cada time — λ calculado a partir do histórico recente, do mando de campo e do xG quando a fonte publica. A probabilidade de cada resultado é a soma dos placares que o produzem, não um palpite por peso de tabela.",
    limite:
      "O modelo não sabe de lesão de última hora, nem de time misto em jogo de copa. Escalação confirmada muda o número, e a página mostra o que foi gravado antes do apito.",
    faq: [
      {
        pergunta: "O 1X2 considera mando de campo?",
        resposta:
          "Sim. O λ do mandante e o do visitante são calculados com recortes diferentes do histórico, então jogar em casa muda a probabilidade. É a razão de o mesmo confronto ter número diferente no jogo de volta.",
      },
      {
        pergunta: "Por que a probabilidade não some 100%?",
        resposta:
          "Soma: os três resultados sempre fecham 100%. Números arredondados na tabela podem parecer 99% ou 101%, mas a conta interna é a matriz completa.",
      },
      {
        pergunta: "Empate alto é bom sinal?",
        resposta:
          "É sinal de jogo equilibrado e/ou de baixo total de gols esperados. Empate com probabilidade alta costuma pagar odd alta, mas também é o resultado que mais erra na prática — por isso a odd aparece ao lado.",
      },
    ],
  },
  {
    slug: "dupla-chance",
    rotulo: "Dupla chance",
    rotuloCurto: "Dupla",
    familia: "resultado",
    seletor: { tipo: "maior", mercado: "DoubleChance" },
    piso: 60,
    termos: ["dupla chance hoje", "palpite dupla chance", "casa ou empate hoje"],
    metodologia:
      "Dupla chance é a soma de duas das três probabilidades do 1X2: casa ou empate, fora ou empate, casa ou fora. A página mostra a maior das três por jogo, que é a leitura natural de quem quer cobrir dois resultados com uma linha.",
    limite:
      "Cobertura maior significa odd menor. Dupla chance com 80% de probabilidade costuma pagar perto de 1,20 — e é aí que a margem da casa come o valor. Sempre compare com a odd publicada.",
    faq: [
      {
        pergunta: "Dupla chance substitui o 1X2?",
        resposta:
          "Não: é o mesmo modelo com outra pergunta. Se a probabilidade do favorito é alta, a dupla chance dele vira quase certeza e paga pouco; o 1X2 é onde o valor costuma aparecer.",
      },
      {
        pergunta: "Qual dupla chance a tabela mostra?",
        resposta:
          "A de maior probabilidade entre as três. O jogo continua tendo as outras duas disponíveis no detalhe do confronto.",
      },
      {
        pergunta: "Tem linha de dupla chance no primeiro tempo?",
        resposta:
          "Esta página é só jogo inteiro. Mercado de tempo (1º e 2º) está em fase separada do produto e não é publicado aqui.",
      },
    ],
  },
  {
    slug: "ambas-marcam",
    rotulo: "Ambas marcam",
    rotuloCurto: "BTTS",
    familia: "ambas",
    seletor: { tipo: "fixo", mercado: "BTTS", selecao: "Yes", linha: 0 },
    piso: 55,
    termos: ["ambas marcam hoje", "btts hoje", "palpite ambas equipes marcam"],
    metodologia:
      "A probabilidade de ambas marcarem é o produto das chances de cada time marcar pelo menos um gol, na matriz de placares: (1 − e^−λcasa) × (1 − e^−λfora). Ou seja, depende do ataque dos dois lados ao mesmo tempo — jogo com um time muito superior tende a derrubar o número, não a subir.",
    limite:
      "BTTS não mede se o jogo é aberto; mede se os dois lados convertem. Jogo com muitos chutes e um time sem pontaria pode ter BTTS baixo.",
    faq: [
      {
        pergunta: "Como sei a probabilidade de NÃO ambas marcarem?",
        resposta:
          "É o complemento: 100% menos o número desta página. O detalhe do jogo mostra as duas seleções lado a lado.",
      },
      {
        pergunta: "Ambas marcam combina com mais de 2.5 gols?",
        resposta:
          "Costumam andar juntas, mas não são a mesma aposta: existe 1-1 (BTTS sim, under 2.5) e 3-0 (BTTS não, over 2.5). Quando as duas páginas apontam o mesmo jogo, a leitura é mais forte.",
      },
      {
        pergunta: "Por que dois times ofensivos às vezes têm BTTS baixo?",
        resposta:
          "Porque o modelo usa λ do confronto, não a média isolada de cada time: o ataque de um enfrenta a defesa do outro. Ataque forte contra defesa muito forte derruba o número.",
      },
    ],
  },
  {
    slug: "menos-mais-1-5",
    rotulo: "Gols: menos/mais de 1.5",
    rotuloCurto: "O/U 1.5",
    familia: "gols",
    seletor: { tipo: "fixo", mercado: "Over/Under", selecao: "Over 1.5", linha: 1.5 },
    piso: 60,
    termos: ["mais de 1.5 gols hoje", "menos de 1.5 gols hoje", "palpite over 1.5"],
    metodologia:
      "Linha de 1.5 sai da soma dos gols esperados dos dois times na matriz Poisson: a probabilidade de 2 ou mais gols no jogo é 100% menos a chance de 0 ou 1 gol. É a linha mais fácil de acertar e, por isso, a que paga menos.",
    limite:
      "Linha fácil tem odd baixa e margem alta da casa. Sem comparar preço, 'mais de 1.5' vira aposta de acumular risco por pouco retorno.",
    faq: [
      {
        pergunta: "A página mostra mais ou menos de 1.5?",
        resposta:
          "As duas leituras do mesmo jogo: a tabela traz a probabilidade de MAIS de 1.5 e o complemento é o MENOS de 1.5. O piso da lista é aplicado na direção de mais gols.",
      },
      {
        pergunta: "O que muda em relação a 2.5?",
        resposta:
          "Só a linha. 1.5 precisa de 2 gols, 2.5 de 3, 3.5 de 4. Comparar as três do mesmo jogo mostra onde a odd começa a não pagar o risco.",
      },
      {
        pergunta: "Jogo começa 0-0: a probabilidade muda?",
        resposta:
          "Esta página é pré-jogo: o número é gravado antes do apito e não é recalculado ao vivo. Leitura ao vivo fica na aba do jogo, com placar e minuto.",
      },
    ],
  },
  {
    slug: "menos-mais-2-5",
    rotulo: "Gols: menos/mais de 2.5",
    rotuloCurto: "O/U 2.5",
    familia: "gols",
    seletor: { tipo: "fixo", mercado: "Over/Under", selecao: "Over 2.5", linha: 2.5 },
    piso: 55,
    termos: ["mais de 2.5 gols hoje", "menos de 2.5 gols hoje", "palpite over 2.5"],
    metodologia:
      "A linha 2.5 é a mais negociada do mercado de gols: probabilidade de 3 ou mais gols na matriz Poisson. Como é a linha onde a casa concentra volume, é também onde a odd publicada costuma ter a menor margem — e onde o valor esperado aparece com mais frequência.",
    limite:
      "É a linha em que o modelo mais erra em jogo de ritmo atípico (clássico travado, time que joga pelo empate). A amostra e o xG do jogo aparecem na tabela para você julgar.",
    faq: [
      {
        pergunta: "Por que 2.5 é a linha principal?",
        resposta:
          "Porque fica no meio da distribuição de gols do futebol: separa jogo de 2 gols de jogo de 3. É a linha com melhor equilíbrio entre risco e preço.",
      },
      {
        pergunta: "O modelo usa xG ou gols marcados?",
        resposta:
          "Os dois, quando existem. O λ parte do histórico recente com peso por recência e é ajustado pelo xG oficial quando a fonte entrega. Sem xG, o número é só de gols — e a tabela diz qual foi o caso.",
      },
      {
        pergunta: "Over 2.5 e ambas marcam são a mesma coisa?",
        resposta:
          "Não. Um 2-1 tem as duas; um 3-0 tem over 2.5 e não tem ambas. São perguntas diferentes sobre o mesmo jogo.",
      },
    ],
  },
  {
    slug: "menos-mais-3-5",
    rotulo: "Gols: menos/mais de 3.5",
    rotuloCurto: "O/U 3.5",
    familia: "gols",
    seletor: { tipo: "fixo", mercado: "Over/Under", selecao: "Over 3.5", linha: 3.5 },
    piso: 45,
    termos: ["mais de 3.5 gols hoje", "menos de 3.5 gols hoje", "palpite over 3.5"],
    metodologia:
      "Linha alta: exige 4 gols. A probabilidade vem da cauda da matriz Poisson, então é muito sensível ao λ total do jogo — um décimo de gol esperado a mais muda o número de forma visível. Por isso é a linha em que a diferença entre modelo e mercado costuma ser maior.",
    limite:
      "Cauda da distribuição tem mais erro: acertar 4+ gols depende de um evento raro. Amostra pequena de time goleador infla o λ e o número.",
    faq: [
      {
        pergunta: "Quando o under 3.5 faz mais sentido?",
        resposta:
          "Em jogo com total de gols esperado baixo (λ somado abaixo de ~2,4) e times que jogam por resultado. A página mostra a direção de mais gols; o complemento é sempre o under da mesma linha.",
      },
      {
        pergunta: "Por que a lista de 3.5 é menor?",
        resposta:
          "Porque o piso de probabilidade é aplicado na direção de mais gols: poucos jogos passam de 45% de chance de 4+ gols. Lista menor aqui é sinal de piso funcionando, não de falta de dado.",
      },
      {
        pergunta: "Uma goleada histórica no histórico distorce?",
        resposta:
          "Pode distorcer, e é por isso que a média é ponderada por recência: jogo antigo pesa menos que os três últimos. A amostra usada aparece na linha do jogo.",
      },
    ],
  },
];

/* ============================================================
   Janelas de data — a URL carrega a intenção temporal
   ============================================================ */

export type JanelaSeo = {
  /** Segmento da URL: `hoje`, `amanha` ou `ontem`. */
  slug: "hoje" | "amanha" | "ontem";
  /** Como aparece no texto. */
  rotulo: string;
  /** Deslocamento em dias em relação a hoje (Brasília). */
  offsetDias: number;
  /** `aberto` = jogo ainda vai acontecer; `encerrado` = já tem resultado. */
  estado: "aberto" | "encerrado";
  /** `true` só na janela que mostra acerto real (Green/Red). */
  mostraResultado: boolean;
};

export const JANELAS_SEO: JanelaSeo[] = [
  { slug: "hoje", rotulo: "hoje", offsetDias: 0, estado: "aberto", mostraResultado: false },
  { slug: "amanha", rotulo: "amanhã", offsetDias: 1, estado: "aberto", mostraResultado: false },
  { slug: "ontem", rotulo: "ontem", offsetDias: -1, estado: "encerrado", mostraResultado: true },
];

/** Prefixo de rota. Um lugar só decide onde as páginas moram. */
export const PREFIXO_MERCADO = "/palpite-futebol";

export function indicePorSlug(slug: string | undefined | null): JanelaSeo | undefined {
  if (!slug) return undefined;
  return JANELAS_SEO.find((j) => j.slug === slug);
}

export function janelaPorSlug(slug: string | undefined | null): JanelaSeo | undefined {
  return indicePorSlug(slug);
}

/** Aceita qualquer caixa: `/palpite-futebol-hoje/Ambas-Marcam` funciona. */
export function mercadoPorSlug(slug: string | undefined | null): MercadoSeo | undefined {
  if (!slug) return undefined;
  const alvo = String(slug).trim().toLowerCase();
  return MERCADOS_SEO.find((m) => m.slug === alvo);
}

/** Mercado publicado (o que entra em rota, índice e sitemap). */
export function mercadoAtivo(mercado: MercadoSeo): boolean {
  return mercado.ativo !== false;
}

/** Os mercados com dado para publicar — hoje 6 dos 7 catalogados. */
export function mercadosAtivos(): MercadoSeo[] {
  return MERCADOS_SEO.filter(mercadoAtivo);
}

/** Busca já filtrando: slug de mercado inativo responde `undefined`. */
export function mercadoPublicadoPorSlug(slug: string | undefined | null): MercadoSeo | undefined {
  const m = mercadoPorSlug(slug);
  return m && mercadoAtivo(m) ? m : undefined;
}

export function caminhoIndice(janela: JanelaSeo): string {
  return `${PREFIXO_MERCADO}-${janela.slug}`;
}

export function caminhoMercado(janela: JanelaSeo, mercado: MercadoSeo): string {
  return `${caminhoIndice(janela)}/${mercado.slug}`;
}

/**
 * Data (YYYY-MM-DD) de uma janela, no fuso de Brasília.
 *
 * `agora` entra por parâmetro de propósito: módulo puro não lê relógio, e o
 * teste consegue fixar o dia. O fuso é fixo em America/Sao_Paulo porque o site
 * inteiro fala em horário de Brasília — usar o fuso do servidor (UTC na Vercel)
 * faria a página de "hoje" virar "amanhã" às 21h.
 */
export function dataDaJanela(janela: JanelaSeo, agora: Date): string {
  const base = new Date(agora.getTime() + janela.offsetDias * 86_400_000);
  return base.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

/** "2026-11-30" → "30/11". Determinístico: não passa por fuso nenhum. */
export function diaMes(iso: string): string {
  const [, mes, dia] = String(iso).split("-");
  return mes && dia ? `${dia}/${mes}` : "";
}

/**
 * Limites UTC de um dia no fuso de Brasília.
 *
 * O Brasil aboliu o horário de verão em 2019, então o deslocamento é fixo em
 * -03:00 — por isso a conta é literal e auditável, sem tabela de fuso. A janela
 * é [00:00, 24:00) no horário de Brasília, que é o que o usuário chama de
 * "os jogos de hoje".
 *
 * Devolve `null` para data malformada: quem chama prefere página vazia a
 * consulta aberta no banco inteiro.
 */
export function limitesDoDia(dataIso: string): { de: Date; ate: Date } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dataIso))) return null;
  const de = new Date(`${dataIso}T00:00:00.000-03:00`);
  if (Number.isNaN(de.getTime())) return null;
  return { de, ate: new Date(de.getTime() + 86_400_000) };
}

/* ============================================================
   Rótulos públicos das seleções gravadas em `hub_prediction`
   ============================================================ */

export const SELECAO_PUBLICA: Record<string, string> = {
  Home: "Casa",
  Draw: "Empate",
  Away: "Fora",
  HomeOrDraw: "Casa ou Empate",
  AwayOrDraw: "Fora ou Empate",
  HomeOrAway: "Casa ou Fora",
  Yes: "Ambas marcam",
  No: "Uma não marca",
};

/**
 * Nome que o leitor entende para uma seleção do banco.
 *
 * "Over 2.5" vira "Mais de 2.5" (e Under, "Menos de") porque é assim que se
 * diz em português — o nome cru do fornecedor não entra em texto público.
 */
export function rotuloSelecao(selecao: string): string {
  const s = String(selecao || "").trim();
  const linha = s.match(/^(Over|Under)\s+(\d+(?:\.\d+)?)$/);
  if (linha) return `${linha[1] === "Over" ? "Mais" : "Menos"} de ${linha[2]}`;
  return SELECAO_PUBLICA[s] ?? s;
}

/**
 * A outra ponta de um mercado de duas vias, com a mesma linha.
 *
 * Serve para a página responder as duas perguntas do mesmo jogo ("mais de 2.5"
 * e "menos de 2.5") sem consultar o banco duas vezes. Mercado de três vias
 * (1X2) devolve `null`: não existe "o contrário" de uma vitória só.
 */
export function selecaoOposta(selecao: string): string | null {
  const s = String(selecao || "").trim();
  const linha = s.match(/^(Over|Under)\s+(\d+(?:\.\d+)?)$/);
  if (linha) return `${linha[1] === "Over" ? "Under" : "Over"} ${linha[2]}`;
  if (s === "Yes") return "No";
  if (s === "No") return "Yes";
  return null;
}

/* ============================================================
   Porta de indexação — o que evita thin content
   ============================================================ */

/** Mínimo de jogos com o mercado calculado para a página ser indexável. */
export const PISO_JOGOS_MERCADO = 6;

/** Mínimo de ligas distintas — evita página de uma liga só competindo com `/palpites/{liga}`. */
export const PISO_LIGAS_MERCADO = 3;

export type CoberturaMercado = {
  /** Jogos com o mercado calculado e acima do piso da lista. */
  jogos: number;
  /** Ligas distintas entre esses jogos. */
  ligas: number;
  /** Assinaturas de análise (uma por jogo) para detectar análise degenerada. */
  assinaturas?: string[];
};

export type PortaMercado = {
  indexavel: boolean;
  /** Motivos legíveis, na ordem em que foram reprovados. Vazio quando passa. */
  motivos: string[];
};

/**
 * Decide se a página entra no índice do Google.
 *
 * Três travas, todas necessárias:
 *  1. base mínima de jogos (página com 2 jogos não tem o que dizer);
 *  2. diversidade de ligas (senão a página é um clone de `/palpites/{liga}`);
 *  3. análises não degeneradas (o mesmo texto repetido é sinal de motor travado —
 *     mesma checagem que a página de liga já usa).
 */
export function passaPorta(cobertura: CoberturaMercado): PortaMercado {
  const motivos: string[] = [];
  if (!(cobertura.jogos >= PISO_JOGOS_MERCADO)) {
    motivos.push(`base curta: ${cobertura.jogos} de ${PISO_JOGOS_MERCADO} jogos`);
  }
  if (!(cobertura.ligas >= PISO_LIGAS_MERCADO)) {
    motivos.push(`poucas ligas: ${cobertura.ligas} de ${PISO_LIGAS_MERCADO}`);
  }
  if (cobertura.assinaturas?.length && analisesDegeneradas(cobertura.assinaturas)) {
    motivos.push("análises repetidas entre jogos");
  }
  return { indexavel: motivos.length === 0, motivos };
}

/* ============================================================
   Textos — um por mercado e por janela, sem clichê repetido
   ============================================================ */

/** Título (sem a marca; o template do layout raiz acrescenta). */
export function tituloMercado(mercado: MercadoSeo, janela: JanelaSeo, dataIso?: string): string {
  const dia = dataIso ? ` (${diaMes(dataIso)})` : "";
  if (mercado.familia === "valor") {
    return `Melhores dicas de apostas para ${janela.rotulo}${dia} — valor esperado por jogo`;
  }
  return `${mercado.rotulo} para ${janela.rotulo}${dia} — probabilidade por jogo`;
}

/** Meta description: cita número da cobertura quando existe. */
export function descricaoMercado(mercado: MercadoSeo, janela: JanelaSeo, cobertura?: CoberturaMercado): string {
  const base =
    mercado.familia === "valor"
      ? `Picks de ${janela.rotulo} escolhidos por valor esperado: probabilidade do modelo, odd da casa e EV de cada jogo.`
      : `${mercado.rotulo} de ${janela.rotulo}: probabilidade do modelo por jogo, odd da casa e valor esperado.`;
  const numeros =
    cobertura && cobertura.jogos > 0
      ? ` ${cobertura.jogos} jogo${cobertura.jogos === 1 ? "" : "s"} em ${cobertura.ligas} liga${cobertura.ligas === 1 ? "" : "s"}.`
      : "";
  return `${base}${numeros} ${mercado.limite}`.slice(0, 300);
}

/** H1: o único lugar que leva o nome do mercado em destaque. */
export function h1Mercado(mercado: MercadoSeo, janela: JanelaSeo): string {
  const alvo =
    mercado.familia === "valor" ? "Melhores dicas" : mercado.rotulo.replace(/^Gols: /, "");
  return `${alvo} de ${janela.rotulo}`;
}

/** Âncora do link interno vindo de `/palpites` e da página de liga. */
export function ancoraMercado(mercado: MercadoSeo): string {
  return mercado.familia === "valor" ? "dicas com valor esperado hoje" : `quem passa o piso em ${mercado.rotulo.toLowerCase()} hoje`;
}
