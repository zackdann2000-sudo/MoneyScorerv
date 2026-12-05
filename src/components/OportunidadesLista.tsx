"use client";

/**
 * Lista de Oportunidades de valor com FILTRO DE MERCADO:
 * Tudo · Gols · Cartões · Escanteios.
 *
 * Recebe as oportunidades já calculadas no servidor (Value Bet) e só filtra no
 * cliente — nenhuma requisição extra. Os rótulos vêm prontos do motor.
 */
import { useMemo, useState } from "react";
import { Download, Lock } from "lucide-react";
import { useApp } from "@/context/AppContext";
import PaywallCard from "@/components/PaywallCard";
import FiltrosOportunidades, { useFiltroOportunidades } from "@/components/FiltrosOportunidades";
import { OPORTUNIDADES_GRATIS } from "@/lib/oportunidadeFiltros";
import { PorqueValor } from "@/components/ValorEsperado";
import ConfiraAConta from "@/components/ConfiraAConta";
import { FaixaTag, OddJustaLinha, SeloAcertos, TrustEstrelas, TrustNota, estrelasDoTrust } from "@/components/FaixaRisco";
import { csvComBom, linhasParaCSV, nomeArquivoCSV } from "@/lib/csv";
import type { OportunidadeValor } from "@/lib/opportunitiesEngine";

type Filtro = "tudo" | "gols" | "cartoes" | "escanteios";
type Categoria = Exclude<Filtro, "tudo">;

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** Classifica o mercado do Value Bet nas três famílias pedidas. */
function categoria(mercado: string): Categoria {
  if (mercado.startsWith("cards")) return "cartoes";
  if (mercado.startsWith("corners")) return "escanteios";
  return "gols";
}

export default function OportunidadesLista({ oportunidades }: { oportunidades: OportunidadeValor[] }) {
  const [filtro, setFiltro] = useState<Filtro>("tudo");
  /* FREEMIUM: as 6 melhores ficam abertas para qualquer visitante; o resto vem
     bloqueado com o paywall, que é onde a conversão acontece (o usuário vê que
     existe valor ali). Conta free logada mantém a quota do dia como piso, mas
     nunca abaixo das 6 — a lista é pública, o que a quota limita é a análise
     completa do jogo. */
  const { user, vip } = useApp();
  const quota = user?.quota;
  const liberadoPorPlano = !quota || quota.ilimitada ? Infinity : Math.max(0, quota.restante);
  const liberado = vip ? Infinity : Math.max(OPORTUNIDADES_GRATIS, Number.isFinite(liberadoPorPlano) ? liberadoPorPlano : 0);
  // Piso de 75% + chips da nata antes do filtro de mercado.
  const { filtradas, ocultasPeloPiso, contagem, mostrarAbaixoDe70, setMostrarAbaixoDe70, chips, toggleChip } =
    useFiltroOportunidades(oportunidades);

  const conta = (c: Categoria) => filtradas.filter((o) => categoria(o.mercado) === c).length;
  const listaCompleta = useMemo(
    () => (filtro === "tudo" ? filtradas : filtradas.filter((o) => categoria(o.mercado) === filtro)),
    [filtro, filtradas],
  );
  /* Corta no limite do plano: o resto vira um único card de paywall (não N
     cadeados repetidos, que só empurram a lista para baixo). */
  const lista = Number.isFinite(liberado) ? listaCompleta.slice(0, liberado) : listaCompleta;
  const bloqueadas = Number.isFinite(liberado) ? listaCompleta.length - lista.length : 0;

  /* Exporta em CSV exatamente o que o usuário vê (respeita filtros e quota).
     Formatação pura em `@/lib/csv`; aqui só disparamos o download no navegador. */
  const baixarPicks = () => {
    if (!lista.length) return;
    const cabecalho = [
      "Jogo",
      "Liga",
      "Início",
      "Mercado",
      "Linha",
      "Prob. modelo %",
      "Odd",
      "Odd justa",
      "Valor %",
      "EV %",
      "TRUST /10",
      "Estrelas",
      "Amostra",
      "Fonte odd",
      "Movimento da linha %",
      "Divergência",
      "Por quê",
    ];
    const linhas = lista.map((o) => [
      `${o.home.name} x ${o.away.name}`,
      o.leagueName,
      o.kickoff,
      o.rotulo,
      o.linha ?? "",
      Math.round(o.probModelo * 100),
      o.odd.toFixed(2),
      o.oddJusta != null ? o.oddJusta.toFixed(2) : "",
      (o.valor * 100).toFixed(1),
      o.evPct.toFixed(1),
      o.trust.toFixed(1),
      estrelasDoTrust(o.trust) ?? "",
      o.amostra ?? "",
      o.fonteOdd,
      o.movimentoPct ?? "",
      o.divergenciaMercado ?? "",
      o.porque,
    ]);
    const csv = csvComBom(linhasParaCSV(cabecalho, linhas));
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nomeArquivoCSV("oportunidades");
    a.click();
    URL.revokeObjectURL(url);
  };

  const chipsMercado: [Filtro, string, number][] = [
    ["tudo", "Tudo", filtradas.length],
    ["gols", "Gols", conta("gols")],
    ["cartoes", "Cartões", conta("cartoes")],
    ["escanteios", "Escanteios", conta("escanteios")],
  ];

  return (
    <section className="rounded-2xl border border-acc/40 bg-gradient-to-br from-acc/10 via-panel to-panel p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[11px] font-extrabold uppercase tracking-wide text-acc">Oportunidades de valor</h2>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[9px] text-mut">modelo ≥ 75% · odd 1.45–2.50</span>
          <button
            type="button"
            onClick={baixarPicks}
            disabled={lista.length === 0}
            title="Baixar as oportunidades visíveis em CSV (abre no Excel)"
            className="inline-flex items-center gap-1 rounded-md border border-line bg-panel px-2 py-1 text-[9px] font-bold text-ink transition-colors hover:border-acc hover:text-acc disabled:opacity-40"
          >
            <Download size={11} /> Baixar planilha
          </button>
        </div>
      </div>

      <FiltrosOportunidades
        visiveis={filtradas.length}
        total={oportunidades.length}
        ocultas={ocultasPeloPiso}
        mostrarAbaixoDe70={mostrarAbaixoDe70}
        onToggleAbaixo={setMostrarAbaixoDe70}
        chips={chips}
        onToggleChip={toggleChip}
        contagem={contagem}
      />

      <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
        {chipsMercado.map(([key, label, n]) => (
          <button
            key={key}
            onClick={() => setFiltro(key)}
            disabled={key !== "tudo" && n === 0}
            className={`shrink-0 h-7 px-2.5 rounded-full border text-[10px] font-bold transition-colors disabled:opacity-40 ${
              filtro === key ? "bg-acc text-bg border-acc" : "bg-panel border-line text-ink"
            }`}
          >
            {label} <span className="opacity-70">({n})</span>
          </button>
        ))}
      </div>

      {lista.length === 0 ? (
        <div className="rounded-xl border border-line bg-panel2/50 px-3 py-2.5 text-[11px] leading-snug text-mut">
          {oportunidades.length > 0 && filtradas.length === 0 ? (
            <>
              <b className="text-ink">Nada de elite com esse filtro.</b> As {oportunidades.length} linha(s) do dia
              ficaram abaixo de 75% ou fora dos chips escolhidos — o mercado hoje está mais apertado. Toque em
              <b className="text-ink"> Mostrar abaixo de 75%</b> para ver as linhas de valor que existem.
            </>
          ) : (
            <>
              <b className="text-ink">Ainda não há oportunidade de valor hoje.</b> O modelo só publica quando a
              probabilidade passa de 75% e a odd da casa bate o preço justo — dias sem jogo grande ficam vazios de
              propósito. Volte mais perto dos jogos (ou amanhã cedo) para ver os destaques.
            </>
          )}
        </div>
      ) : (
        <ul className="space-y-1.5">
          {lista.map((o) => (
            <li key={o.chave} className="rounded-xl border border-line bg-panel2/70 px-2.5 py-2">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] font-bold text-ink truncate">
                    {o.home.name} × {o.away.name}
                  </span>
                  <span className="block text-[9px] text-mut truncate">
                    {o.leagueName} · {o.estado}
                  </span>
                </span>
                <span className="text-right shrink-0">
                  <span className="block text-[10px] font-extrabold text-ink">{o.rotulo}</span>
                  <span className="block text-[10px] font-extrabold text-acc tabular-nums">{pct(o.probModelo)}</span>
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <TrustNota nota={o.trust} rotulo={o.trustRotulo} amostra={o.amostra} />
                <TrustEstrelas nota={o.trust} />
                <FaixaTag faixa={o.faixa} />
                <OddJustaLinha odd={o.odd} oddJusta={o.oddJusta} margem={o.margemMercado} />
              </div>
              {/* Divergência de mercado: a linha andou contra o nosso lado e o
                  TRUST já foi descontado. O aviso vem do servidor
                  (`lib/mercadoDivergencia`) — aqui só não pode ficar escondido. */}
              {o.avisoMercado && (
                <p
                  className={`mt-1 text-[9px] leading-snug ${
                    o.divergenciaMercado === "contra" ? "text-danger font-semibold" : "text-mut"
                  }`}
                >
                  {o.avisoMercado}
                </p>
              )}
              {o.acertosRecentes && (
                <div className="mt-1">
                  <SeloAcertos acertosRecentes={o.acertosRecentes} serie={o.serieRecente} />
                </div>
              )}
              <p className="mt-1 text-[10px] font-semibold text-mut tabular-nums">
                <PorqueValor probModelo={o.probModelo} odd={o.odd} evPct={o.evPct} />
              </p>
              {/* A conta aberta: odd, probabilidade implícita, nossa
                  probabilidade e EV, com a fórmula de cada linha. É a versão
                  local do "mostramos a conta" — o concorrente publica o %
                  sem dizer de onde veio. */}
              <ConfiraAConta
                odd={o.odd}
                probModelo={o.probModelo}
                oddJusta={o.oddJusta}
                margemMercado={o.margemMercado}
                fonteOdd={o.fonteOdd}
              />
            </li>
          ))}
        </ul>
      )}

      {bloqueadas > 0 && (
        <div className="mt-1.5 space-y-2">
          {/* Teaser borrado: mostra que existe conteúdo, sem entregar o pick. */}
          <div className="rounded-xl border border-line bg-panel2/50 px-2.5 py-2 blur-[3px] select-none" aria-hidden>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2/5 rounded bg-line" />
              <span className="ml-auto h-2.5 w-10 rounded bg-line" />
            </div>
            <div className="mt-1.5 flex gap-1.5">
              <span className="h-2 w-14 rounded-full bg-line" />
              <span className="h-2 w-10 rounded-full bg-line" />
            </div>
          </div>
          <p className="flex items-center justify-center gap-1 text-[10px] font-bold text-mut">
            <Lock size={11} />
            {user
              ? `Mais ${bloqueadas} análise(s) acima da quota de hoje`
              : `As ${OPORTUNIDADES_GRATIS} melhores do dia estão abertas · mais ${bloqueadas} com conta grátis`}
          </p>
          <PaywallCard reason={user ? "quota" : "login"} compacto />
        </div>
      )}

      <p className="text-[8px] text-mut leading-snug">
        Valor = probabilidade do modelo − probabilidade implícita da odd (1/odd). Odd justa = odd da casa sem a
        comissão do mercado (de-vig). TRUST = nota 0–10 de confiança (probabilidade 45% + EV 35% + amostra 20%).
        Faixas: 🛡️ Favorito (odd ≥ 1.25 e prob &gt; 55%) · ⚖️ Valor (odd 1.75–2.90) · 💣 Bomba (odd &gt; 2.90 e prob
        &gt; 25%). EV positivo não é garantia de acerto.
      </p>
    </section>
  );
}
