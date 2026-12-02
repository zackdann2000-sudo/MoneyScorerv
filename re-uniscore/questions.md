# Perguntas abertas (o que falta fechar)

Cada `Q` tem o **probe** que fecha e o **impacto** se ficar aberto. Nenhum `Q` foi respondido por
chute — o que está respondido tem `[obs]`/`[doc]`.

| ID | Pergunta | Probe | Impacto |
|---|---|---|---|
| Q-001 | Qual é o objeto real de "Previsão IA"? (probabilidades por mercado, confiança, textura) | Abrir 3 partidas (1 futura, 1 ao vivo, 1 encerrada) numa sessão de browser e ler a aba | Alto — é o núcleo do produto |
| Q-002 | `has_prediction=true` sai em jogo encerrado ou só futuro? | Comparar o flag em partida `finished` vs `scheduled` no payload | Médio — revela se é pré-jogo ou contínuo |
| Q-003 | Como eles derivam o MFP exatamente? (escala, pesos, janela) | Ler 20 partidas e reconstruir o rank com as últimas 5 + posição do adversário | Alto — é o indicador mais "copiável" |
| Q-004 | Escanteios e artilheiro: modelo próprio ou dados de provedor? | Ver se as linhas mudam com a escalação/odds e se há textura de "modelo" | Médio |
| Q-005 | 1X2 vem de odds (removida a margem) ou de modelo próprio? | **NÃO VERIFICADO por decisão do dono (2026-12-02): seguir sem browser.** Mesmo que seja modelo próprio, o nosso Poisson + Pinnacle é superior. O P0-1 (MFP) foi implementado sem depender desta resposta. | **Alto** — decide se eles têm modelo ou só vig |
| Q-006 | Momentum: janela, normalização, decaimento | Ler o gráfico em 2 momentos do mesmo jogo | Baixo-médio (cosmético) |
| Q-007 | Radar de equilíbrio: escala dos 6 eixos e fórmula | Comparar 2 times com stats conhecidas | Médio |
| Q-008 | "Melhor jogador": é rating do provedor ou score próprio? | Comparar com rating público do provedor | Baixo |
| Q-009 | Previsão de classificação: método (pontos esperados? Monte Carlo?) | Ver se muda rodada a rodada com o mesmo elenco de jogos | Médio |
| Q-010 | Existe página pública de acurácia/histórico? | Procurar rota de "track record"/"resultados das previsões" no menu e no CMS | **Alto** — nosso maior diferencial hoje |
| Q-011 | Tráfego e intenção (BR vs VN) | Similarweb/Ahrefs quando houver orçamento | Médio (GTM) |
| Q-012 | Eles têm plano pago/trial escondido? | Conta gratuita + olhar limites de favoritos | Médio (nosso paywall é o oposto) |

## Bloqueio de ambiente

Não há browser neste ambiente (sem Chromium/Playwright). O produto é SPA: **as abas não existem no HTML**.
Para Q-001..Q-009 é preciso uma sessão de browser **do próprio usuário** (o dono do GreenScore), com
o agente apenas observando — nunca senha compartilhada, nunca conta de terceiro.

## Decisão registrada (2026-12-02)

- **Browser assistido: descartado.** Q-005 fica **não verificado**; o usuário autorizou seguir em frente
  com P0-1 (MFP) e P0-2 (card dos 8 mercados). Q-001..Q-004, Q-006..Q-009 seguem abertos apenas como
  curiosidade de referência, não bloqueiam nada.
- **Não mexer** em anúncio, SEO ou login social — o modelo de negócio deles não é o nosso.
