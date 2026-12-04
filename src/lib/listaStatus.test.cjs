/* Suíte: recorte de status da grade (contador do chip × lista renderizada). */
const {
  estadoDoJogo,
  estadoDoHub,
  normalizarStatus,
  passaStatus,
  contarStatus,
  estaAoVivo,
  estaEncerrado,
  estaAgendado,
  FILTROS_STATUS,
} = require("./listaStatus.js");

let falhas = 0;
function ok(nome, cond, extra) {
  if (cond) return;
  falhas++;
  console.error("FALHOU:", nome, extra === undefined ? "" : JSON.stringify(extra));
}

/* ---- estadoDoJogo: todo formato cai em pre/in/post ---- */
ok("state post é post", estadoDoJogo({ state: "post" }) === "post");
ok("state in é in", estadoDoJogo({ state: "in" }) === "in");
ok("state pre é pre", estadoDoJogo({ state: "pre" }) === "pre");
ok("state maiúsculo normaliza", estadoDoJogo({ state: "POST" }) === "post");

/* REGRESSÃO do bug: payload sem `state` (ou com state vazio) mas com a flag
   `finished` — antes o chip contava 0 e o card mostrava placar final. */
ok("finished sem state conta como post", estadoDoJogo({ finished: true }) === "post");
ok("finished com state vazio conta como post", estadoDoJogo({ state: "", finished: true }) === "post");
ok("live sem state conta como in", estadoDoJogo({ live: true }) === "in");
ok("finished com state pre vira post", estadoDoJogo({ state: "pre", finished: true }) === "post");
ok("sem nada é pre", estadoDoJogo({}) === "pre");
ok("null não explode", estadoDoJogo(null) === "pre");
ok("undefined não explode", estadoDoJogo(undefined) === "pre");

/* ---- normalizarStatus: um jogo não é ao vivo E encerrado ---- */
const contradiction = normalizarStatus({ id: "x", state: "in", finished: true, live: true });
ok("ao vivo não fica encerrado junto", contradiction.live === true && contradiction.finished === false, contradiction);

const semFlags = normalizarStatus({ id: "y", state: "post" });
ok("state post gera finished=true", semFlags.finished === true && semFlags.live === false, semFlags);

const semState = normalizarStatus({ id: "z", finished: true });
ok("finished gera state post", semState.state === "post" && semState.finished === true, semState);
ok("normalizar preserva o resto", semState.id === "z");

/* ---- o invariante do bug: contador == tamanho da lista filtrada ---- */
const jogos = [
  { id: "1", state: "post", finished: true, live: false },
  { id: "2", state: "post" }, // payload sem flags (cards/fallback)
  { id: "3", state: "in", live: true, finished: false },
  { id: "4", state: "pre", live: false, finished: false },
  { id: "5", finished: true }, // sem state, com resultado
  { id: "6", live: true }, // sem state, rolando
  { id: "7" }, // agendado, sem nada
  { id: "8", state: "in", live: true, finished: true }, // dado contraditório
];

const counts = contarStatus(jogos);
ok("total bate com a lista", counts.all === jogos.length, counts);
ok("soma dos estados = total", counts.live + counts.post + counts.pre === counts.all, counts);
ok("encerrados = 3", counts.post === 3, counts.post);
ok("ao vivo = 3", counts.live === 3, counts.live);
ok("agenda = 2", counts.pre === 2, counts.pre);

for (const f of ["all", "live", "post", "pre"]) {
  const naLista = jogos.filter((m) => passaStatus(m, f)).length;
  ok(`contador de "${f}" == lista de "${f}"`, counts[f] === naLista, { count: counts[f], naLista });
  ok(`FILTROS_STATUS e passaStatus concordam em "${f}"`, naLista === jogos.filter(FILTROS_STATUS[f]).length);
}

/* Cenário exato do bug relatado: 3 jogos encerrados e o chip dizendo 0. */
const soEncerrados = [
  { id: "a", state: "post" },
  { id: "b", state: "post", finished: true },
  { id: "c", finished: true },
];
ok("3 encerrados contam 3 (o bug antigo dava 0)", contarStatus(soEncerrados).post === 3, contarStatus(soEncerrados));

/* Nenhum jogo pode aparecer em dois recortes. */
const soma2 = FILTROS_STATUS.live(jogos[0]) && FILTROS_STATUS.post(jogos[0]);
ok("jogo não entra em dois chips", soma2 === false);

/* ---- vocabulário do hub (liveState) → pre | in | post ---- */
ok("FT é post", estadoDoHub("FT") === "post");
ok("AET é post", estadoDoHub("AET") === "post");
/* BUG do detalhe: FT_PEN/PEN ficavam em aberto (só FT/AET eram checados). */
ok("FT_PEN é post", estadoDoHub("FT_PEN") === "post");
ok("PEN é post", estadoDoHub("PEN") === "post");
ok("INPLAY_2ND_HALF é in", estadoDoHub("INPLAY_2ND_HALF") === "in");
ok("HT é in", estadoDoHub("HT") === "in");
ok("PEN_LIVE é in", estadoDoHub("PEN_LIVE") === "in");
ok("NS é pre", estadoDoHub("NS") === "pre");
ok("POSTPONED é pre", estadoDoHub("POSTPONED") === "pre");
ok("liveState vazio é pre", estadoDoHub("") === "pre");
ok("liveState nulo é pre", estadoDoHub(null) === "pre");

/* ---- as três leituras do detalhe são os MESMOS predicados do chip ---- */
ok("estaAoVivo é FILTROS_STATUS.live", estaAoVivo === FILTROS_STATUS.live);
ok("estaEncerrado é FILTROS_STATUS.post", estaEncerrado === FILTROS_STATUS.post);
ok("estaAgendado é FILTROS_STATUS.pre", estaAgendado === FILTROS_STATUS.pre);

/* O detalhe aceita os DOIS formatos (payload da grade e linha do hub) e nunca
   responde "ao vivo" e "encerrado" para o mesmo jogo. */
const doHub = { liveState: "FT_PEN" };
ok("detalhe: pênaltis é encerrado", estaEncerrado(doHub) === true && estaAoVivo(doHub) === false, doHub);
const daGrade = { state: "in" };
ok("detalhe: grade ao vivo", estaAoVivo(daGrade) === true && estaEncerrado(daGrade) === false, daGrade);
for (const j of [...jogos, { liveState: "FT_PEN" }, { liveState: "INPLAY_1ST_HALF" }, null, undefined]) {
  ok("nunca ao vivo E encerrado", !(estaAoVivo(j) && estaEncerrado(j)), j);
  ok("sempre exatamente um recorte", [estaAoVivo(j), estaEncerrado(j), estaAgendado(j)].filter(Boolean).length === 1, j);
}

/* Detalhe e grade concordam no mesmo jogo: o que o chip conta é o que o
   detalhe mostra como "ENCERRADO". */
const detalheConcorda = jogos.filter((m) => estaEncerrado(m)).length === contarStatus(jogos).post;
ok("detalhe × chip contam igual", detalheConcorda, { detalhe: jogos.filter((m) => estaEncerrado(m)).length, chip: contarStatus(jogos).post });

if (falhas === 0) console.log("listaStatus: OK");
else process.exit(1);
