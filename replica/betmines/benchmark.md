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
python3 replica/betmines/brier_benchmark.py 80
# saída: replica/betmines/evidence/brier_results.json
```

Sem dependências além da stdlib (urllib, math, json). Faz só `GET` público, com cache em `.rea_betmines/api/_cache.json`.

---

## 7. Ressalva final sobre os dados do BetMines

Não confirmei se o campo `probability` de um jogo encerrado é o **snapshot pré-jogo** ou uma reavaliação posterior — o payload não marca `modelEndend` corretamente (`matchEndend` vinha `false` até em jogos de 2024). Assumi **snapshot pré-jogo** (o mais generoso com eles, já que o modelo não vê o resultado). Se for reavaliação pós-jogo, o Brier do BetMines seria **ainda pior** — a conclusão de que eles não batem o mercado não muda de direção.
