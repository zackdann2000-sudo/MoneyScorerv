/**
 * GERAÇÃO DO RELATÓRIO EM DUAS CAMADAS — aba "IA Analista".
 *
 *   Camada 1 (QUANT)  -> JSON de seis blocos   (`PROMPT_QUANT`)
 *   Camada 2 (EDITOR) -> peça de 250–400 palavras (`PROMPT_EDITOR`)
 *
 * Por que duas chamadas em vez de uma: a conta e a redação erram de formas
 * diferentes. Separadas, o JSON do quant fica auditável (salvo em
 * `hub_ai_report`) e o editor perde o direito de inventar número — ele só
 * traduz o que recebeu. Uma chamada só esconde erro de conta atrás de prosa boa.
 *
 * Contrato de falha (importante):
 *  - sem chave de LLM configurada, `analistaConfigurado()` = false e nada é
 *    chamado — a tela cai no relatório determinístico de `lib/hub/aiReport`;
 *  - se qualquer etapa falhar (rede, JSON inválido, timeout), a linha de
 *    auditoria é salva com status "erro" e a função devolve `null`. Nunca lança:
 *    a página do jogo não pode quebrar porque o provedor de LLM caiu.
 *
 * Configuração (qualquer endpoint compatível com OpenAI `/chat/completions`):
 *   ANALYST_LLM_KEY       chave do provedor (obrigatória para ligar a feature)
 *   ANALYST_LLM_BASE_URL  padrão: https://openrouter.ai/api/v1
 *   ANALYST_LLM_MODEL     padrão: google/gemini-2.5-flash
 */
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { hubAiReport } from "@/db/hub-schema";
import { mensagemEditor, mensagemQuant, PROMPT_EDITOR, PROMPT_QUANT } from "@/lib/prompts/analystPrompts";
import {
  lerTextoEditor,
  normalizarQuant,
  quantTemConteudo,
  type AnalistaInput,
  type QuantAnalysis,
  type TextoEditor,
} from "./analystTypes";

const BASE_URL_PADRAO = "https://openrouter.ai/api/v1";
const MODELO_PADRAO = "google/gemini-2.5-flash";
/** Teto por chamada: se o provedor demorar mais, é falha, não espera eterna. */
const TIMEOUT_MS = 45_000;

const chave = () => (process.env.ANALYST_LLM_KEY || process.env.OPENROUTER_API_KEY || "").trim();
const baseUrl = () => (process.env.ANALYST_LLM_BASE_URL || BASE_URL_PADRAO).trim().replace(/\/+$/, "");
const modelo = () => (process.env.ANALYST_LLM_MODEL || MODELO_PADRAO).trim();

/** `true` quando existe chave: a feature está ligada de verdade. */
export function analistaConfigurado(): boolean {
  return chave().length > 0;
}

/** O que sai pronto para a tela depois das duas camadas. */
export type RelatorioAnalista = {
  /** JSON do quant, já normalizado (é o bloco retrátil da UI). */
  quant: QuantAnalysis;
  /** Texto do editor, quebrado nos seis marcadores. */
  texto: TextoEditor;
  /** Modelo que atendeu (fica na tela e na auditoria). */
  modelo: string;
  geradoEm: string;
};

/* ============================ chamada HTTP ============================ */

async function chamarLLM(promptSistema: string, promptUsuario: string, json: boolean): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(`${baseUrl()}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${chave()}`,
      },
      body: JSON.stringify({
        model: modelo(),
        temperature: json ? 0.2 : 0.4,
        messages: [
          { role: "system", content: promptSistema },
          { role: "user", content: promptUsuario },
        ],
        ...(json ? { response_format: { type: "json_object" } } : {}),
      }),
    });

    if (!r.ok) {
      const corpo = (await r.text().catch(() => "")).slice(0, 300);
      throw new Error(`LLM ${r.status}: ${corpo || r.statusText}`);
    }

    const dados = (await r.json()) as { choices?: Array<{ message?: { content?: unknown } }> };
    const conteudo = dados?.choices?.[0]?.message?.content;
    const texto = typeof conteudo === "string" ? conteudo : "";
    if (!texto.trim()) throw new Error("LLM devolveu resposta vazia");
    return texto;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Extrai o objeto JSON da resposta. LLM às vezes embrulha em ```json ou
 * escreve uma frase antes — o corte de `{` a `}` resolve os dois casos sem
 * virar parser tolerante de verdade.
 */
export function extrairJSON(bruto: string): unknown {
  const limpo = (bruto ?? "").replace(/```(?:json)?/gi, "").trim();
  const inicio = limpo.indexOf("{");
  const fim = limpo.lastIndexOf("}");
  if (inicio === -1 || fim <= inicio) throw new Error("Resposta do quant não contém JSON");
  return JSON.parse(limpo.slice(inicio, fim + 1));
}

/* ============================ persistência ============================ */

type LinhaAuditoria = {
  fixtureId: number | null;
  status: "ok" | "erro";
  modelo: string;
  input: AnalistaInput | null;
  quant: QuantAnalysis | null;
  quantRaw: string | null;
  texto: string | null;
  textoBruto: string | null;
  confianca: number | null;
  veredito: string | null;
  latenciaMs: number;
  error: string | null;
};

/**
 * Grava a trilha de auditoria. Falha de banco aqui NÃO derruba a geração: a
 * pessoa continua vendo o texto, só não fica o registro. Devolve o id salvo ou
 * `null`.
 */
export async function salvarRelatorioAnalista(linha: LinhaAuditoria): Promise<number | null> {
  try {
    const [salvo] = await db
      .insert(hubAiReport)
      .values({
        fixtureId: linha.fixtureId,
        status: linha.status,
        modelo: linha.modelo || null,
        input: linha.input ? ({ ...linha.input } as unknown as Record<string, unknown>) : null,
        quant: linha.quant ? ({ ...linha.quant } as unknown as Record<string, unknown>) : null,
        quantRaw: linha.quantRaw,
        texto: linha.texto,
        textoBruto: linha.textoBruto,
        confianca: linha.confianca,
        veredito: linha.veredito,
        latenciaMs: linha.latenciaMs,
        error: linha.error,
      })
      .returning({ id: hubAiReport.id });
    return salvo?.id ?? null;
  } catch (e) {
    console.error("[analista] não foi possível salvar a auditoria:", (e as Error)?.message);
    return null;
  }
}

/**
 * Último relatório salvo de um jogo (leitura pura de banco, nenhum LLM).
 *
 * É o que a página do jogo consome: render não chama provedor. Sem linha, ou
 * sem conteúdo utilizável, devolve `null` e o card cai no texto determinístico.
 */
export async function lerRelatorioAnalista(fixtureId: number): Promise<RelatorioAnalista | null> {
  try {
    const [linha] = await db
      .select({
        quant: hubAiReport.quant,
        texto: hubAiReport.texto,
        modelo: hubAiReport.modelo,
        createdAt: hubAiReport.createdAt,
      })
      .from(hubAiReport)
      .where(and(eq(hubAiReport.fixtureId, fixtureId), eq(hubAiReport.status, "ok")))
      .orderBy(desc(hubAiReport.createdAt))
      .limit(1);

    if (!linha?.texto) return null;
    const quant = normalizarQuant(linha.quant);
    if (!quantTemConteudo(quant)) return null;

    return {
      quant,
      texto: lerTextoEditor(linha.texto),
      modelo: linha.modelo ?? modelo(),
      geradoEm: (linha.createdAt instanceof Date ? linha.createdAt : new Date()).toISOString(),
    };
  } catch {
    /* Tabela ainda não migrada ou banco fora: a tela não pode quebrar por isso. */
    return null;
  }
}

/* ============================ as duas camadas ============================ */

export type OpcoesGeracao = {
  fixtureId?: number | null;
  /** `false` desliga a gravação (teste de prompt). Padrão: grava. */
  salvar?: boolean;
};

/**
 * Roda as duas camadas e devolve o relatório pronto (ou `null`).
 *
 * Chamada 1: PROMPT_QUANT + JSON de dados  -> JSON de seis blocos
 * Chamada 2: PROMPT_EDITOR + JSON da camada 1 -> texto final
 *
 * Nenhuma das duas inventa número: qualquer lacuna que o quant declare chega ao
 * editor e ao bloco retrátil, e o freio de mão (confiança < 60 → sem_aposta) é
 * reaplicado em código por `normalizarQuant`.
 */
export async function gerarAnaliseAnalista(
  entrada: AnalistaInput,
  opcoes: OpcoesGeracao = {},
): Promise<RelatorioAnalista | null> {
  const inicio = Date.now();
  const fixtureId = opcoes.fixtureId ?? null;
  const modeloUsado = modelo();

  if (!analistaConfigurado()) {
    console.warn("[analista] ANALYST_LLM_KEY ausente — geração desligada, cai no relatório determinístico.");
    return null;
  }

  try {
    /* ---- Camada 1: o quant ---- */
    const quantRaw = await chamarLLM(PROMPT_QUANT, mensagemQuant(JSON.stringify(entrada)), true);
    const quant = normalizarQuant(extrairJSON(quantRaw));

    /* ---- Camada 2: o editor ---- */
    const textoBruto = await chamarLLM(PROMPT_EDITOR, mensagemEditor(JSON.stringify(quant)), false);
    const texto = lerTextoEditor(textoBruto);

    const relatorio: RelatorioAnalista = {
      quant,
      texto,
      modelo: modeloUsado,
      geradoEm: new Date(inicio).toISOString(),
    };

    if (opcoes.salvar !== false) {
      await salvarRelatorioAnalista({
        fixtureId,
        status: "ok",
        modelo: modeloUsado,
        input: entrada,
        quant,
        quantRaw,
        texto: [texto.titulo, texto.lead, texto.contexto, texto.leitura, texto.recomendacao, texto.risco].filter(Boolean).join("\n\n"),
        textoBruto,
        confianca: quant.confianca.score,
        veredito: quant.veredito.acao,
        latenciaMs: Date.now() - inicio,
        error: null,
      });
    }

    return relatorio;
  } catch (e) {
    const erro = (e as Error)?.message || "falha desconhecida";
    console.error("[analista] geração falhou:", erro);
    if (opcoes.salvar !== false) {
      await salvarRelatorioAnalista({
        fixtureId,
        status: "erro",
        modelo: modeloUsado,
        input: entrada,
        quant: null,
        quantRaw: null,
        texto: null,
        textoBruto: null,
        confianca: null,
        veredito: null,
        latenciaMs: Date.now() - inicio,
        error: erro.slice(0, 500),
      });
    }
    return null;
  }
}

/** Modelo que está configurado — a UI mostra para saber o que respondeu. */
export const modeloAnalista = modelo;
