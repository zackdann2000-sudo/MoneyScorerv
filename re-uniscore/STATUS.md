# Status: UniScore

Atualizado: 2026-12-02 · Sessão: s01 · Fase: **3 concluída (recon de superfície pública)**;
fases 4–5 (conteúdo das abas) **bloqueadas sem browser**.

## Resumo

- **Coberto:** 18 fontes públicas, 17 telas/rotas, 27 features, 12 entidades inferidas do payload real,
  10 regras de análise (R-001..R-010) com citação literal, 12 perguntas abertas.
- **Descoberta principal:** o diferencial deles é **superfície** (11 esportes, 26 idiomas, 1.434 pSEO,
  app+push, 224 estatísticas, 5 formatos de odd) e o nosso é **prova** (probabilidade explicada, EV, CLV,
  Brier, track record). O indicador mais copiável deles é o **MFP (força por confronto, janela de 5)**.
- **Não coberto:** os **números** da aba Previsão IA, odds reais e qualquer acurácia. O produto é SPA e
  este ambiente **não tem browser**.
- **Nada foi alterado no nosso código.** O relatório de comparação pede aprovação antes de qualquer build.

## Próximas ações

1. **P0-1 entregue (2026-12-02):** Fator de Ajuste do Adversário implementado e ligado ao `vereditoEngine`
   (`src/lib/forcaAdversario.ts`, `forcaAdversarioDados.ts`, testes `forcaAdversario` e
   `vereditoAdversario`). Knob de intensidade adicionado (`INTENSIDADE_PADRAO = 1`, teto 2).
2. **P0-2 entregue (2026-12-02):** card dos 8 mercados (`src/components/match/MercadosEsperadosCard.tsx`
   + `src/lib/mercadosEsperados.ts`), montado na aba PRÉ LIVE ao lado do veredito, com o aviso de
   tempo regulamentar no rodapé. Build de produção (`next build --webpack`) verde.
3. **P1-3 "odds com estatística" — ABORTADO (2026-12-02)** por decisão do dono: sem histórico de
   odds por faixa, o número seria inventado — e a regra de ouro proíbe. Só volta se comprarmos uma
   **API de odds históricas**; registrado em `docs/HANDOVER.md` §4.1 item 8.
4. **Q-005 não verificado** por decisão do dono: seguimos sem browser.

## Precisa de humano

- ~~**Browser**~~ **Decidido em 2026-12-02: não vamos usar browser.** Q-005 fica não verificado.
- **Decisão jurídica**: `robots.txt` bloqueia bots de IA (`GPTBot`, `ClaudeBot`, `CCBot`…) e não publica
  termos de uso no path público (`/termos` deles responde no CMS). O estudo fica em **referência**.
- **Orçamento de dados** (opcional): Similarweb/Ahrefs para tráfego BR vs VN (Q-011).

## Bloqueado

- ~~Fases 4–5 (conteúdo das abas, odds, acurácia)~~ **aceito como não verificado** (Q-005).
- Chamadas a `api-n1.uniscore.com` / `api2.uniscore.cc` — fora de escopo por decisão (API não documentada).

## Última sessão

- 2026-12-02, s01: KB criada. 26 locales e dicionário de UI extraídos do payload público; payload de
  partida documentado campo a campo; CMS público inventariado (1.434 páginas, 946 notícias, 174 dicas);
  evidências salvas em `re-uniscore/evidence/` (cru em `.rea_uniscore/evidence/`). Zero escritas em
  produto de terceiro, zero alterações no nosso.
