#!/usr/bin/env node
/**
 * WARM DO HISTÓRICO POR TIME (`team_history_cache`).
 *
 *   npx tsx scripts/warm-historico.ts                    # todos os vencidos (>12h)
 *   npx tsx scripts/warm-historico.ts --limite=30        # só os 30 mais velhos
 *   npx tsx scripts/warm-historico.ts --lote=5 --pausa=400
 *   npx tsx scripts/warm-historico.ts --horas=6          # teto de frescor diferente
 *
 * Por que existe: o Radar de Mercados (e Padrão Consistente, Tips Radar etc.)
 * consomem `team_history_cache`; com o cache vencido cada request refaz 11
 * chamadas ESPN por time no caminho quente. Este script paga esse custo UMA vez,
 * fora da request, em lotes controlados.
 *
 * Regras de segurança (Termux/Android):
 *   • LOTES SEQUENCIAIS (`--lote`, padrão 10): dentro do lote os times rodam um
 *     após o outro, com `--pausa` ms (padrão 300) entre eles — rajadas fazem o
 *     Akamai da ESPN devolver 403 para o IP inteiro.
 *   • Entre lotes, pausa maior (2× a pausa) para respirar.
 *   • Falha de um time NÃO para o warm: conta em `falhas` e segue.
 *   • Usa `carregarHistorico(..., { forcar: true })` — mesma escrita, mesma
 *     normalização e fallback de rede do caminho de produção.
 *   • Sem limite de tempo rígido: roda até acabar a lista ou o `--limite`.
 */

import "dotenv/config";
import { and, asc, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { teamHistoryCache } from "@/db/schema";
import { carregarHistorico } from "@/lib/tendenciasFonte";

/* ----------------------------- argumentos ----------------------------- */

const arg = (nome: string, padrao: number): number => {
  const bruto = process.argv.find((a) => a.startsWith(`--${nome}=`));
  const n = bruto ? Number(bruto.split("=")[1]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : padrao;
};

const LOTE = Math.min(20, Math.max(1, arg("lote", 10)));
const PAUSA_MS = Math.min(2000, Math.max(100, arg("pausa", 300)));
const HORAS = arg("horas", 12);
const LIMITE = arg("limite", 0); // 0 = sem limite

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ----------------------------- seleção ----------------------------- */

type Alvo = { league: string; teamId: string; teamName: string; idadeH: number };

async function selecionarAlvos(): Promise<Alvo[]> {
  const corte = new Date(Date.now() - HORAS * 60 * 60 * 1000);
  const rows = await db
    .select({
      league: teamHistoryCache.league,
      teamId: teamHistoryCache.teamId,
      teamName: teamHistoryCache.teamName,
      fetchedAt: sql<string>`fetched_at`,
    })
    .from(teamHistoryCache)
    .where(and(lt(teamHistoryCache.fetchedAt, corte)))
    .orderBy(asc(teamHistoryCache.fetchedAt)) // mais velho primeiro
    .limit(LIMITE > 0 ? LIMITE : 1000);
  return rows.map((r) => ({
    league: r.league,
    teamId: r.teamId,
    teamName: r.teamName || r.teamId,
    idadeH: Math.round((Date.now() - new Date(r.fetchedAt).getTime()) / 3_600_000),
  }));
}

/* ----------------------------- warm ----------------------------- */

async function main() {
  const inicio = Date.now();
  const alvos = await selecionarAlvos();
  console.log(
    `Warm do histórico: ${alvos.length} time(s) vencido(s) (> ${HORAS}h) · lote=${LOTE} · pausa=${PAUSA_MS}ms`,
  );
  if (!alvos.length) {
    console.log("Nada a fazer — cache todo fresco.");
    return;
  }

  let ok = 0, falhas = 0, jogos = 0;
  const falhasNomes: string[] = [];

  for (let i = 0; i < alvos.length; i += LOTE) {
    const fatia = alvos.slice(i, i + LOTE);
    for (const alvo of fatia) {
      try {
        const r = await carregarHistorico(alvo.league, alvo.teamId, 10, {
          forcar: true,
          teamName: alvo.teamName,
        });
        if (r.origem === "rede" || r.origem === "cache") {
          ok++;
          jogos += r.jogos.length;
          console.log(
            `  ✓ [${i + fatia.indexOf(alvo) + 1}/${alvos.length}] ${alvo.teamName} (${alvo.league}) — ${r.jogos.length} jogos via ${r.origem}`,
          );
        } else {
          falhas++;
          falhasNomes.push(`${alvo.teamName} (${alvo.league})`);
          console.log(`  ✗ ${alvo.teamName} (${alvo.league}) — origem ${r.origem}`);
        }
      } catch (e) {
        falhas++;
        falhasNomes.push(`${alvo.teamName} (${alvo.league})`);
        console.log(`  ✗ ${alvo.teamName} (${alvo.league}) — erro: ${String(e).slice(0, 120)}`);
      }
      await dormir(PAUSA_MS);
    }
    if (i + LOTE < alvos.length) {
      console.log(`  … lote ${Math.floor(i / LOTE) + 1} de ${Math.ceil(alvos.length / LOTE)} concluído, respirando ${PAUSA_MS * 2}ms`);
      await dormir(PAUSA_MS * 2);
    }
  }

  const minutos = ((Date.now() - inicio) / 60_000).toFixed(1);
  console.log(
    `\nFim em ${minutos} min — ok: ${ok} · falhas: ${falhas} · jogos gravados: ${jogos}`,
  );
  if (falhasNomes.length) console.log(`Falharam: ${falhasNomes.slice(0, 10).join(", ")}${falhasNomes.length > 10 ? "…" : ""}`);
}

main()
  .catch((e) => {
    console.error("Warm abortado:", String(e).slice(0, 300));
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$client.end().catch(() => {});
  });
