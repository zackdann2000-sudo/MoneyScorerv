"use client";
import { useEffect, useState } from "react";
import { Crest } from "@/components/ui";
import { NOME_FONTE, type GrupoPerfil, type LadoMetrica, type PerfilConfronto, type ResolucaoMetrica } from "@/lib/perfilConfronto";

/**
 * PERFIL DO CONFRONTO — Raio-X Tático multi-API.
 *
 * Médias dos últimos 10 jogos de cada time, agrupadas em Ataque / Defesa /
 * Disciplina, com barra comparativa em cada métrica.
 *
 * REGRA DE OURO (a razão deste componente existir do jeito que existe):
 * métrica que nenhuma das 5 APIs entregou não vira `0`. A linha aparece com
 * "Indisponível" e a barra fica neutra — zero é um número, ausência não é, e
 * uma média 0,0 de desarmes seria uma mentira sobre o time.
 *
 * Quem decide disponibilidade é o servidor (`lib/perfilConfronto.ts`); aqui só
 * se desenha o que veio.
 */

type Team = { id?: string; name: string; short?: string; logo?: string };

type Resposta = {
  match?: { home: Team; away: Team };
  perfil?: PerfilConfronto;
  fontes?: { casa: { fonte: string; jogos: number; origem: string }; fora: { fonte: string; jogos: number; origem: string } };
  error?: string;
};

const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

/** Barra dupla: proporção casa × fora. Sem os dois lados, fica neutra. */
function Barra({ casa, fora }: { casa: ResolucaoMetrica; fora: ResolucaoMetrica }) {
  const total = casa.media + fora.media;
  const pCasa = total > 0 ? (casa.media / total) * 100 : 50;
  return (
    <div className="flex gap-1 mt-1 h-1.5">
      <div className="flex-1 rounded-full overflow-hidden bg-panel2">
        <div className="h-full rounded-full transition-all" style={{ width: `${pCasa}%`, background: "var(--acc)" }} />
      </div>
      <div className="flex-1 rounded-full overflow-hidden bg-panel2">
        <div
          className="h-full rounded-full transition-all ml-auto"
          style={{ width: `${100 - pCasa}%`, background: "#4a5a66" }}
        />
      </div>
    </div>
  );
}

/** Uma linha do painel: valor casa · rótulo · valor fora. */
function LinhaMetrica({ m }: { m: LadoMetrica }) {
  const indisponivel = !m.comparavel;
  const casaLead = !indisponivel && m.casa!.media > m.fora!.media;
  const foraLead = !indisponivel && m.fora!.media > m.casa!.media;
  /* "melhor" diz para que lado o número joga: em faltas/impedimentos, menos é mais. */
  const destaque = (lead: boolean) => (lead ? (m.melhor === "maior" ? "text-acc" : "text-danger") : "text-ink/70");

  return (
    <div className="py-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className={`font-display font-bold text-sm tabular-nums w-12 text-left ${indisponivel ? "text-mut/50" : destaque(casaLead)}`}>
          {indisponivel ? "—" : fmt(m.casa!.media)}
        </span>
        <span className="text-[10px] font-bold text-mut uppercase tracking-wide text-center flex-1 truncate">
          {m.label}
          {m.derivada && <span className="text-mut/60 normal-case font-medium"> (via adversário)</span>}
        </span>
        <span className={`font-display font-bold text-sm tabular-nums w-12 text-right ${indisponivel ? "text-mut/50" : destaque(foraLead)}`}>
          {indisponivel ? "—" : fmt(m.fora!.media)}
        </span>
      </div>
      {indisponivel ? (
        <p className="text-[9px] text-mut/60 text-center uppercase tracking-wide">
          Indisponível · nenhuma das 5 APIs publica para estes times
        </p>
      ) : (
        <Barra casa={m.casa!} fora={m.fora!} />
      )}
    </div>
  );
}

function GrupoBloco({ g }: { g: GrupoPerfil }) {
  return (
    <div className="bg-panel border border-line rounded-2xl p-3">
      <div className="flex items-center justify-between mb-1">
        <p className="text-[10px] font-extrabold text-ink uppercase tracking-widest">{g.label}</p>
        {g.indisponivel && <span className="text-[9px] font-bold text-mut uppercase">Indisponível</span>}
      </div>
      {g.indisponivel ? (
        <p className="text-[11px] text-mut py-3 text-center">
          Nenhuma métrica de {g.label.toLowerCase()} nos últimos jogos destes times nas fontes consultadas.
          <span className="block text-[10px] text-mut/70 mt-1">Nada é estimado no lugar do dado.</span>
        </p>
      ) : (
        <div className="divide-y divide-line/40">
          {g.metricas.map((m) => (
            <LinhaMetrica key={m.id} m={m} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function PerfilConfronto({ matchId, league, home, away }: { matchId: string; league: string; home: Team; away: Team }) {
  const [d, setD] = useState<Resposta | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let on = true;
    fetch(`/api/matches/${matchId}/perfil-confronto?league=${league}`)
      .then((r) => r.json())
      .then((j: Resposta) => {
        if (!on) return;
        if (j.error) setErro(j.error);
        else setD(j);
      })
      .catch(() => on && setErro("Não foi possível carregar o perfil do confronto agora."));
    return () => {
      on = false;
    };
  }, [matchId, league]);

  if (erro) {
    return (
      <div className="bg-panel border border-line rounded-2xl p-4">
        <p className="text-[10px] font-extrabold text-mut uppercase tracking-widest mb-1">Perfil do confronto</p>
        <p className="text-[11px] text-mut">{erro}</p>
      </div>
    );
  }

  if (!d?.perfil) {
    return (
      <div className="bg-panel border border-line rounded-2xl p-4">
        <p className="text-[10px] font-extrabold text-mut uppercase tracking-widest mb-2">Perfil do confronto · Raio-X tático</p>
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="skeleton h-6 rounded-lg" />
          ))}
        </div>
        <p className="text-[10px] text-mut text-center mt-2">Somando os últimos 10 jogos dos dois times…</p>
      </div>
    );
  }

  const p = d.perfil;
  const casa = d.match?.home ?? home;
  const fora = d.match?.away ?? away;
  const fontes = p.fontes.map((f) => NOME_FONTE[f]);

  return (
    <div className="space-y-2">
      <div className="bg-panel border border-line rounded-2xl p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-bold text-acc min-w-0">
            <Crest src={casa.logo} size={18} />
            <span className="truncate">{casa.short || casa.name}</span>
          </span>
          <span className="text-[9px] font-extrabold text-mut uppercase tracking-widest text-center shrink-0">
            Raio-X tático
            <span className="block text-[9px] font-bold text-mut/70 normal-case tracking-normal">
              média dos últimos {p.janela} jogos
            </span>
          </span>
          <span className="flex items-center gap-1.5 text-[11px] font-bold text-ink min-w-0 justify-end">
            <span className="truncate">{fora.short || fora.name}</span>
            <Crest src={fora.logo} size={18} />
          </span>
        </div>
        <p className="text-[9px] text-mut text-center mt-2">
          {fontes.length ? `Fonte: ${fontes.join(" · ")}` : "Sem fonte com métricas de jogo"}
          {p.amostra > 0 && ` · amostra de até ${p.amostra} jogos`}
        </p>
      </div>

      {p.grupos.map((g) => (
        <GrupoBloco key={g.id} g={g} />
      ))}

      <p className="text-[9px] text-mut/70 text-center">
        Métrica ausente = “Indisponível”. Nenhum valor é estimado ou completado com zero.
      </p>
    </div>
  );
}
