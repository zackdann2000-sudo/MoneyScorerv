const assert = require("assert");
const {
  calcularEscanteiosRapidos,
  calcularEscanteios1T,
  escanteiosAprovados,
  MIN_AMOSTRA_ESCANTEIOS,
  HISTORICO_TEM_MINUTO,
  META_HT_PADRAO,
  rotuloOver,
} = require("./escanteiosRapidos.js");

const dia = (i) => `2026-10-${String(i + 1).padStart(2, "0")}T20:00:00Z`;

/* 1. Via minuto: 2+ escanteios até o 10' em 8 de 10 jogos */
{
  const jogos = Array.from({ length: 10 }, (_, i) => ({
    date: dia(i),
    home: i % 2 === 0,
    // i < 8 → dois escanteios cedo; os dois últimos só depois do 10'
    minutos: i < 8 ? [3, 9, 22] : [12, 25, 40],
  }));
  const r = calcularEscanteiosRapidos(jogos, 10, 2);
  assert.strictEqual(r.via, "minuto");
  assert.strictEqual(r.minutoCorte, 10);
  assert.strictEqual(r.total, 10);
  assert.strictEqual(r.acertos, 8);
  assert.strictEqual(r.porcentagem, 80);
  assert.strictEqual(r.serie.length, 10);
  assert.strictEqual(r.serie[9], 0, "série é cronológica: o mais recente é o último");
  assert.ok(r.descricao.includes("primeiros 10 minutos"));
}

/* 2. Corte de 15 minutos muda a contagem */
{
  const jogos = [
    { date: dia(0), home: true, minutos: [4, 13, 20] },
    { date: dia(1), home: false, minutos: [4, 13, 20] },
  ];
  assert.strictEqual(calcularEscanteiosRapidos(jogos, 10, 2).acertos, 0);
  assert.strictEqual(calcularEscanteiosRapidos(jogos, 15, 2).acertos, 2);
}

/* 3. Sem minuto nenhum: nunca inventa número */
{
  const jogos = [{ date: dia(0), home: true }, { date: dia(1), home: false, minutos: null }];
  const r = calcularEscanteiosRapidos(jogos, 10, 2);
  assert.strictEqual(r.total, 0);
  assert.strictEqual(r.porcentagem, null);
  assert.strictEqual(r.media, null);
  assert.strictEqual(escanteiosAprovados(r), false);
}

/* 4. Amostra curta não publica porcentagem */
{
  const jogos = Array.from({ length: MIN_AMOSTRA_ESCANTEIOS - 1 }, (_, i) => ({
    date: dia(i),
    home: true,
    minutos: [2, 5],
  }));
  const r = calcularEscanteiosRapidos(jogos, 10, 2);
  assert.strictEqual(r.porcentagem, null, "abaixo da amostra mínima não há porcentagem");
  assert.strictEqual(escanteiosAprovados(r), false, "sem porcentagem não vira filtro");
}

/* 5. Fallback 1º tempo: 5+ escanteios no HT em 6 de 8 jogos */
{
  const jogos = Array.from({ length: 8 }, (_, i) => ({
    date: dia(i),
    home: i % 2 === 0,
    htCorners: i < 6 ? 3 : 1,
    htOppCorners: i < 6 ? 2 : 1,
  }));
  const r = calcularEscanteios1T(jogos, 5);
  assert.strictEqual(r.via, "primeiro-tempo");
  assert.strictEqual(r.minutoCorte, null);
  assert.strictEqual(r.total, 8);
  assert.strictEqual(r.acertos, 6);
  assert.strictEqual(r.porcentagem, 75);
  assert.strictEqual(r.media, 4.3);
  assert.ok(r.descricao.includes("1º tempo"));
  assert.strictEqual(escanteiosAprovados(r, 60), true);
  assert.strictEqual(escanteiosAprovados(r, 80), false);
}

/* 6. Fallback ignora jogo sem cache (não vira 0 no denominador) */
{
  const jogos = [
    { date: dia(0), home: true, htCorners: 4, htOppCorners: 3 },
    { date: dia(1), home: false, htCorners: null, htOppCorners: null },
    { date: dia(2), home: true },
  ];
  const r = calcularEscanteios1T(jogos, 5);
  assert.strictEqual(r.total, 1);
  assert.strictEqual(r.acertos, 1);
  assert.strictEqual(r.serie.length, 1);
}

/* 7. Metade do dado presente ainda conta (só um lado publicado) */
{
  const r = calcularEscanteios1T([{ date: dia(0), home: true, htCorners: 5 }], 5);
  assert.strictEqual(r.acertos, 1);
  assert.strictEqual(r.media, 5);
}

/* 8. O veredito da auditoria está declarado no módulo */
{
  assert.strictEqual(HISTORICO_TEM_MINUTO, false);
}

/* 9. Linha publicada: meta 6 = "Over 5.5" (o rótulo que a UI mostra) */
{
  assert.strictEqual(META_HT_PADRAO, 6);
  assert.strictEqual(rotuloOver(6), "Over 5,5");
  assert.strictEqual(rotuloOver(4), "Over 3,5");
  const jogos = Array.from({ length: 8 }, (_, i) => ({
    date: dia(i),
    home: i % 2 === 0,
    htCorners: i < 5 ? 4 : 2,
    htOppCorners: i < 5 ? 3 : 2,
  }));
  const r = calcularEscanteios1T(jogos);
  assert.strictEqual(r.meta, 6, "padrão publicado é Over 5.5 (6+)");
  assert.strictEqual(r.acertos, 5);
  assert.strictEqual(r.total, 8);
  assert.strictEqual(r.porcentagem, 63);
  assert.ok(r.descricao.includes("Over 5,5"));
}
