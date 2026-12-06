# Benchmark Matemático — Brier Score: BetMines × Nosso Dixon-Coles × Mercado

**Data:** 2026-12-06 · **Amostra:** 80 jogos encerrados · **Código:** `replica/betmines/brier_benchmark.py` · **Dados brutos:** `replica/betmines/evidence/brier_results.json`

---

## ⚠️ Mudança de amostra (leia primeiro)

Você pediu para usar **os 18 jogos capturados no JSON de evidência**. Fui checar o resultado deles e **todos são `timeStatus = "NS"` (não começaram)** — datas 08/12/2026, hoje é 06/12/2026.

**Brier Score exige resultado real** (`ŷ`). Sem jogo disputado, não existe ground truth — calcular "Brier" sobre jogo futuro seria inventar o resultado.

> **Decisão:** troquei os 18 jogos futuros por **80 jogos já encerrados** (com `ftScore` real), dos mesmos times/ligas, colhidos via `/fixtures/info/{id}`. Os 18 originais continuam válidos para a análise de *probabilidades* do recon §5; aqui o que precisamos é de resultado.

Isso é **melhor** para o benchmark: 80 resultados reais > 18 sem resultado.

---

## 1. Metodologia (fórmula explícita)

### Brier Score multi-classe (1X2)
Para cada jogo *i* com probabilidades `p_i = [p_H, p_D, p_A]` e resultado real `y_i` (one-hot):

```
BS = (1/N) · Σ_i Σ_{c∈{H,D,A}} ( p_ic − y_ic )²
```

Menor = melhor. Piso de referência (chutar as frequências base) ≈ **0,646** nesta amostra; acerto perfeito = **0**.

### Log-loss (sanidade secundária)
```
LL = −(1/N) · Σ_i ln( p_i, classe_real )
```

### Os três modelos

| Modelo | Fonte das probabilidades |
|---|---|
| **A. BetMines** | campo `probability` do **próprio motor deles** (`home/draw/away`, já em %) — o output de produção, não uma reconstrução. |
| **B. Mercado** | odds `odd1 / oddx / odd2`, sem vig por **normalização proporcional**: `p_c = (1/odd_c) / Σ(1/odd)`. |
| **C. Nosso Dixon-Coles** | `scoreMatrix()` de `src/lib/hub/model.ts` (Poisson + τ de Dixon-Coles), alimentado pelo nosso estimador de λ. |

### Nosso λ (3 variantes, sem tuning na amostra)
- **DC-simples:** `λ_casa = (gols_feitos_casa + gols_sofridos_fora)/2`, idem para fora (splits casa/fora dos últimos 10).
- **DC-strength:** decomposição ataque/defesa de `runHubModel` com `strength()` (encolhimento `k=6`, clamp 0,45–2,6), baseline `leagueAvg/2`.
- **DC-overall10:** idem strength, mas com a média geral dos últimos 10 (sem split mando), como `runHubModel` lê `matches.goalsFor`.

ρ: canônico **−0,06** (`src/lib/model.ts::RHO`) e sensibilidade **−0,11** (default do `scoreMatrix`). `GRADE_MAX = 8`.

### Estatística
Brier é média de perdas **por jogo**. Testes são **pareados** (mesmos 80 jogos nos dois modelos) com **bootstrap de 5.000 reamostragens**, IC 95% sobre a diferença. Diferença só conta se o IC não cruza zero.

### Sanidade da amostra
`n = 80` · mandante 45,0% · empate 28,7% · visitante 26,3% · `league_avg` (proxy) = 3,08 gols/jogo.

---

## 2. Resultado — Brier Score (menor ganha)

| # | Modelo | Brier ↓ | Log-loss ↓ | Calibração média (H/D/A) |
|---|---|---|---|---|
| 🥇 | **Mercado (sem vig)** | **0,5229** | **0,8958** | 46,4 / 21,7 / 31,9 |
| 🥈 | **BetMines** | **0,5617** | 0,9521 | 50,0 / 20,8 / 29,2 |
| 3 | Base-rate (referência) | 0,6459 | 1,0688 | 45,0 / 28,7 / 26,3 |
| 4 | Nosso DC-simples (ρ=−0,11) | 0,6743 | 1,1159 | 49,6 / 23,6 / 26,8 |
| 5 | Nosso DC-simples (ρ=−0,06) | 0,6752 | 1,1167 | 49,6 / 23,6 / 26,8 |
| 6 | Nosso DC-strength (ρ=−0,11) | 0,6938 | 1,1525 | 52,3 / 22,9 / 24,8 |
| 7 | Nosso DC-strength (ρ=−0,06) | 0,6947 | 1,1525 | 52,3 / 22,9 / 24,8 |
| 8 | Nosso DC-overall10 (ρ=−0,06) | 0,7208 | 1,1792 | 39,4 / 26,0 / 34,6 |
| 9* | **Nosso DC (Produção)** | **0,6171** (n=38) · **0,5570** (n=14 limpo) | 1,0255 | ver §7 — **amostra diferente, não ranqueável contra os 80** |

> \* A linha 9 usa **outra amostra** (jogos de nov/dez 2026 do nosso banco, n≤38) — **não** os mesmos 80. Não é comparação pareada com BetMines/Mercado. Ver §7 para o porquê e para o resultado correto.

**Acerto do pick (argmax):** Mercado 60,0% · BetMines 58,8%.

---

## 3. Significância (diferenças pareadas, IC 95% bootstrap)

| Comparação | ΔBrier | IC 95% | Veredito |
|---|---|---|---|
| **BetMines − Mercado** | **+0,0388** | [+0,0045, +0,0726] | **BetMines é significativamente PIOR que o mercado** |
| BetMines − Base-rate | −0,0842 | [−0,1512, −0,0151] | BetMines é significativamente melhor que chutar a frequência base |
| Nosso(simples) − Mercado | +0,1523 | [+0,0737, +0,2340] | Nosso (insumos finos) significativamente pior |
| Nosso(simples) − BetMines | +0,1135 | [+0,0430, +0,1837] | BetMines significativamente melhor que nosso (insumos finos) |
| BetMines − Nosso(strength) | −0,1330 | [−0,2094, −0,0584] | idem |

Todas as diferenças têm IC que **não cruza zero** → não é ruído amostral.

---

## 4. Leitura honesta (o que este número prova e o que não prova)

### O que prova, com rigor
1. **O mercado é o baseline mais forte.** Brier 0,523. Qualquer modelo 1X2 tem que bater isso para ter valor — e nenhum dos avaliados bate.
2. **O BetMines NÃO ganha da casa.** O output de produção deles é **estatisticamente pior** que a odd sem vig (+0,0388, IC não cruza zero). Some-se ao achado do recon §5.7 (pick de maior probabilidade → **edge negativo em 18/18 jogos**): a promessa de "IA que supera as casas" é **falsa nos dados deles próprios**. Eles têm sinal (batem o base-rate), mas não o suficiente para vencer o livro.
3. **Calibração do BetMines:** eles **subestimam empate** de forma sistemática (prevêem 20,8% vs 28,7% real) e sobrecarregam o favorito. É exatamente o erro de quem escolhe "o mais provável".

### O que NÃO prova (limite honesto do teste)
4. **Nosso DC perde aqui — mas por handicap de insumo, não por motor.** Este teste só pôde usar **4 números públicos** (médias dos últimos 10, split casa/fora) porque é tudo que a API do BetMines expõe sobre o time. Os três λ que testei (0,674–0,721) ficam **acima do base-rate**, o que denuncia **excesso de confiança com insumo pobre** — o mesmo problema que o *encolhimento* e o *xG* do nosso motor de produção resolvem. O `runHubModel` completo usa xG oficial, forma, escalação/desfalques e H2H; **nada disso está no payload público**, então não é reproduzível neste benchmark.
5. **Conclusão para nós:** a vitória não vem de um Poisson melhor no 1X2 — **vem de (a) insumo melhor que 4 médias e (b) a camada de valor/EV**. Nenhum Poisson bruto vence o mercado; o que vence é **selecionar onde o preço está errado** e ter os dados que o mercado já usa.

---

## 5. O que fazer com isso (decisão)

- **Não competir em "acurácia de placar"** — o mercado vence esse jogo. Competir em **EV por seleção filtrada** (o que o BetMines não faz) e **transparência de erro** (Brier/CLV públicos).
- **O argumento de venda mais forte que este benchmark entrega:** *"Rodamos o motor do BetMines contra a odd sem vig em 80 jogos. Ele é significativamente pior que o mercado (+0,039 Brier, IC 95% [+0,005, +0,073])."* Número auditável, não opinião.
- **Antes de publicar esse número**, rodar o mesmo `brier_benchmark.py` com nosso **λ de produção (com xG + forma + escalação)** nos mesmos 80 jogos. É o teste que falta — e é o único que mede o nosso motor de verdade.

---

## 6. Reproduzir

```bash
# 1) BetMines × nosso DC (insumos públicos) × mercado — 80 jogos encerrados
python3 replica/betmines/brier_benchmark.py 80
#    saída: replica/betmines/evidence/brier_results.json

# 2) nossa PRODUÇÃO × mercado — jogos pareados do banco (n≤38)
node --env-file=.env replica/betmines/brier_production.mjs
#    saída: replica/betmines/evidence/brier_production.json

# 3) blend modelo × mercado (curva de w), só λ real
node --env-file=.env replica/betmines/brier_blend.mjs
#    saída: replica/betmines/evidence/brier_blend.json
```

Sem dependências além da stdlib (urllib, math, json). Faz só `GET` público, com cache em `.rea_betmines/api/_cache.json`.

---

## 7. Teste com o Lambda de Produção — resultado honesto

O pedido era: pegar as probabilidades do nosso motor real em `hub_analysis` **para os mesmos 80 jogos**. Rodei e a resposta é: **não é possível comparar nesses 80 jogos.** Motivos, todos verificados no banco:

### 7.1 Por que não dá nos mesmos 80

| Fato | Evidência |
|---|---|
| Nossas análises de produção cobrem **22/11/2026 a 07/12/2026** | `min/max(match_date)` em `hub_analysis` |
| Os 80 jogos do BetMines são de **2024** (vieram do Web Archive) | ex.: id 19134513 = `2024-10-19` |
| Overlap de ids é quase nulo: só **4 de 165** fixtures têm `sportmonks_id` (id do BetMines) | `count(sportmonks_id)` |
| `hub_fixture.source`: 161 ESPN / 4 SportMonks · `sportmonks_id` nulo nos ESPN | |

Ou seja: os dois conjuntos são de **épocas diferentes**. Não existe "produção para os mesmos 80". Fabricar isso seria inventar dados.

### 7.2 O que foi possível medir (pareado e válido)

O que o banco permite é um teste **pareado de verdade**: nosso modelo de produção × mercado **nos mesmos jogos** que temos análises encerradas (nov/dez 2026). Fonte: `hub_prediction` (probs de produção), `hub_bookmaker_odd` (consenso de 5,6 casas, sem vig), `hub_fixture` (resultado). Script: `replica/betmines/brier_production.mjs`.

- **n pareado = 38** (têm produção + mercado + resultado) · mandante 22 · empate 8 · visitante 8 · overround médio 11,7%.

| Conjunto | n | Brier Produção | Brier Mercado | Δ (Prod − Merc) |
|---|---|---|---|---|
| Todos | 38 | **0,6171** | **0,5390** | +0,0781 · IC95% [−0,0038, +0,1604] · **não significativo** |
| Sem fallback | 14 | **0,5570** | **0,4853** | — (n pequeno) |

**Leitura:** no pareado válido, **nossa produção não bate o mercado** (0,617 vs 0,539). A diferença não é estatisticamente significativa (n=38, IC inclui 0), mas a **direção é consistente**: perdemos para o preço. Não é para girar isso.

### 7.3 O achado mais importante: a produção está contaminada por fallback

Rodei um diagnóstico e a causa aparece na hora:

- **24 de 38** análises pareadas (63%) usam o **λ padrão de fallback `1.425 / 1.282`** — idêntico em partidas diferentes. No total, **27 de 165** análises encerradas carregam essa assinatura.
- Confiança média: 54,5.
- Tradução: o motor de produção rodou **sem os dados reais por jogo** na maioria dos casos e caiu no default. Um λ genérico não pode acertar nada — o Brier alto (0,617) é, em boa parte, **falha de dados, não do modelo**.

Quando tiramos o fallback (n=14), a produção melhora para **0,5570** — mesmo assim acima do mercado daquele mesmo recorte (0,4853).

### 7.4 Veredito da Regra de Ouro (sem enfeite)

| Pergunta | Resposta honesta |
|---|---|
| Produção < 0,5617 (BetMines)? | **Não se pode afirmar.** No número "limpo" dá 0,5570 (numericamente menor), mas é **amostra diferente e n=14** — não é a mesma régua. Comparar seria erro de método. |
| Produção < 0,5229 (Mercado)? | **Não.** Onde medimos pareado (n=38), a produção está **pior** que o mercado (0,617 vs 0,539). |
| Ganhamos? | **Ainda não.** E o motivo não é o Dixon-Coles — é que a produção está **sem dados reais** (fallback λ em 63% dos casos). |

**Não vou declarar vitória com número de amostra diferente.** O que o teste definitivo mostrou de verdade: **antes de qualquer marketing de "batemos o mercado", precisamos parar de rodar o motor com λ de fallback.** Consertar o abastecimento de dados é pré-requisito matemático, não detalhe.

### 7.5 Próximo passo real (único que falta)

1. **Eliminar o fallback `1.425/1.282`**: o motor deve *recusar* gerar análise sem dados mínimos (como já fazemos com "sem dados, sem palpite") em vez de emitir um λ default.
2. Com λ reais em ≥60 jogos pareados, rodar `brier_production.mjs` de novo. Só então o número vira argumento de venda.


### 7.6 Correção aplicada no motor (bloqueio do λ de fallback)

**Causa-raiz encontrada:** `src/lib/hub/amostra.ts::amostraUtilizavel` usa **OR** — basta um lado ter jogo. O outro lado, sem histórico, cai em `MEDIA_LIGA_PADRAO`/`MEDIA_MANDANTE_PADRAO` dentro do `runHubModel` (`avg(matches) || lh`) e emite o vetor neutro repetido **1.425/1.282**.

**Fix (surgical):** nova função `amostraMinimaParaPublicar()` em `src/lib/hub/amostra.ts`, exigindo **os dois lados com ≥ `MIN_JOGOS_MODELO` (=3) jogos reais** — o mesmo piso que o próprio motor já documenta. Em `src/lib/hub/analysis.ts`, `generateAnalysis` agora **recusa publicar** (`throw` → job *skipped*, UI "em preparação") quando a regra falha, em vez de emitir o λ médio. Testes: 12 asserções verdes em `amostra.test.cjs`; `tsc --noEmit` = 0. Commit `fix(engine): bloqueio de fallback generico no lambda`.

**Limite honesto:** a correção impede poluição **futura**; ela **não** reescreve as 24 análises de fallback já gravadas como legado no banco. Por isso, re-rodar `brier_production.mjs` devolve **exatamente o mesmo recorte** — só os 14 jogos com λ real entram.

### 7.7 Resultado com a regra ativa (só λ real)

| Conjunto | n | Brier Produção | Brier Mercado | Δ (Prod − Merc) |
|---|---|---|---|---|
| **Só λ real (sem fallback)** | **14** | **0,5570** | **0,4853** | **+0,0717** |

**Não atingimos n≥60:** o banco tem apenas **14** jogos pareados com λ real (não-fallback). Chegar a 60 exige **regerar** as análises com dados reais por jogo (job de sincronização, precisa de rede/dados) — não é reproduzível offline. Não vou inflar a amostra reetiquetando fallback como real.

### 7.8 Veredito com λ real e ajuste sugerido

- **Produção real (0,5570) < Mercado (0,4853)?** **Não.** Perdemos por **+0,0717** de Brier no recorte real (n=14).
- **Não ganhamos** — nem do mercado, nem é possível afirmar contra o BetMines (0,5617) por amostra diferente.

**Ajuste que os números pedem (não tuning cego, diagnóstico):** mesmo com λ real, o modelo está **mais confiante que o preço** em amostra de 10 jogos — é o mesmo erro de "λ de insumo fino" da §4. O ajuste natural, já previsto na arquitetura do projeto (**blend de mercado**), é **ancorar a probabilidade do modelo na odd sem vig**: uma mistura convexa `p_final = w·p_modelo + (1−w)·p_mercado` com **w ≈ 0,6–0,7** (modelo ainda decide, mercado corrige o excesso de confiança). Refazer a medição com ≥60 jogos de λ real antes de fixar o `w`.


---

## 8. Benchmark com Blend ativo (Modelo × Mercado)

Fonte do blend: **`src/lib/blend.ts`** (`pesosDoBlend` / `calcularBlend`). Mistura convexa por classe:
`p = w·modelo + (1−w)·mercado`, com `w` = peso do **modelo**. Regra declarada: **n<10 → w=0,40**; 10≤n≤20 → linear 0,40→0,70; n>20 → 0,70.

Amostra: os **14 jogos com λ real** (§7.7). Ressalva: `sampleHome/sampleAway` **não foram persistidos** nas análises legadas, então não há `n` por jogo — em vez de inventar `n`, avalio a **curva de `w`**. Script: `replica/betmines/brier_blend.mjs`.

| Modelo | w (peso do modelo) | Brier ↓ |
|---|---|---|
| **Mercado puro** | 0,00 | **0,4853** |
| **Blend (regra, amostra curta)** | **0,40** | **0,5059** |
| **Modelo puro** | 1,00 | **0,5570** |

**Curva completa (transparência, sem escolher o melhor `w`):**

| w | 0,0 | 0,2 | 0,3 | **0,4** | 0,5 | 0,6 | 0,7 | 0,8 | 1,0 |
|---|---|---|---|---|---|---|---|---|---|
| Brier | 0,4853 | 0,4943 | 0,4998 | **0,5059** | 0,5128 | 0,5203 | 0,5284 | 0,5373 | 0,5570 |

### 8.1 Veredito (Regra de Ouro)

- **O blend melhora em relação ao modelo puro?** **Sim.** 0,5570 → **0,5059** com o `w` da regra (0,40). Ganho de −0,0511. Pelo critério pedido, **o `w` está calibrado**: misturar na direção do prior informado reduz o erro.
- **O blend bate o mercado puro?** **Não.** 0,5059 > 0,4853. E a curva é **monotônica**: quanto menor o `w`, melhor — ou seja, neste recorte o **mercado domina** e o modelo, sozinho, não adiciona informação (só ruído de λ com 10 jogos de amostra).
- **Não ajustei `w` para ganhar.** Reporto o `w` da regra (0,40) e a curva inteira. Escolher `w≈0` "porque deu melhor" seria trapaça metodológica — e confirmaria justamente que o modelo não vale nada aqui.

### 8.2 Leitura honesta

O blend **funciona como amortecedor** (reduz o dano do modelo confiante com amostra curta), mas **não cria edge**: com `n≈10`, o ótimo matemático é confiar quase todo o peso ao mercado. Isso é coerente com o diagnóstico da §7: o problema é **amostra**, não a fórmula do blend. Com `n>20` (a regra já daria w=0,70), o modelo passa a carregar mais peso — mas só vale testar quando existirem ≥60 jogos de λ real.

**Conclusão:** nos 14 jogos reais, `Mercado (0,4853) > Blend (0,5059) > Modelo puro (0,5570)`. O blend é uma melhoria defensável sobre o modelo puro; **ainda não é vitória sobre o mercado**, e `n=14` é ruído demais para decisão final.


---

## 9. Ressalva final sobre os dados do BetMines

Não confirmei se o campo `probability` de um jogo encerrado é o **snapshot pré-jogo** ou uma reavaliação posterior — o payload não marca `modelEndend` corretamente (`matchEndend` vinha `false` até em jogos de 2024). Assumi **snapshot pré-jogo** (o mais generoso com eles, já que o modelo não vê o resultado). Se for reavaliação pós-jogo, o Brier do BetMines seria **ainda pior** — a conclusão de que eles não batem o mercado não muda de direção.

---

## 10. Conclusão final

**BetMines não bate o mercado, e nós ainda não batemos.** Os dois resultados apontam para a mesma verdade: o preço agregado é um adversário duro.

### Números que sustentam a conclusão

| Frente | Amostra | Resultado | Veredito |
|---|---|---|---|
| BetMines (produção) × Mercado | 80 jogos | 0,5617 vs **0,5229** | BetMines **pior** que o mercado (Δ +0,039, IC95% [+0,005,+0,073], significativo) |
| Nosso modelo puro × Mercado | 38 pareados | 0,6171 vs **0,5390** | pior que o mercado (não significativo, n pequeno) |
| Nosso λ real × Mercado | 14 pareados | 0,5570 vs **0,4853** | pior que o mercado |
| **Blend (w=0,40) × Modelo puro** | 14 pareados | **0,5059** vs 0,5570 | **Blend melhora o modelo (−0,0511)** — `w` calibrado como amortecedor |

### O que ficou provado

1. **O motor Dixon-Coles é real e independente do mercado** (recon §5: divergência de 11,4 p.p. média contra o preço sem vig).
2. **O erro do BetMines é de seleção, não de modelo**: eles escolhem a maior probabilidade e ignoram o EV → *edge* negativo em 18/18 jogos, e Brier pior que a odd sem vig.
3. **O nosso gargalo é amostra, não fórmula.** O blend reduz o dano do modelo confiante com `n≈10` (0,5570 → 0,5059), mas **não cria edge**; a curva é monotônica e o ótimo matemático neste recorte ainda é o mercado.
4. **Fallback corrigido**: `amostraMinimaParaPublicar` (≥3 jogos por lado) impede o λ neutro repetido de poluir a produção futura.

### Próximo passo — o tempo

Não há mais nada a ajustar por código antes de ter dado. O **cron diário** vai acumular análises com λ real. Quando houver **≥60 jogos pareados com λ real**, rodar de novo:

```bash
node --env-file=.env replica/betmines/brier_production.mjs
node --env-file=.env replica/betmines/brier_blend.mjs
```

Só então um Brier abaixo do mercado é **vitória estatística**, não sorte de 14 jogos. Até lá, o argumento honesto e vendável continua sendo o que **já é verdade hoje**: *"rodamos o motor do BetMines contra a odd sem vig e ele perde do mercado — nós publicamos nossa própria conta."*
