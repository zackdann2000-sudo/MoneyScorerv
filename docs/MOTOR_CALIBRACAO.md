# Motor Daniel Tips — as quatro calibrações

Registro das decisões de calibração do motor estatístico, com os números reais
que as sustentam. Se um número aqui divergir do código, **o código está certo** e
este documento está velho — a régua é o `npm run test:unit` + `npx tsc --noEmit`.

| # | Calibração | Módulo | Estado |
|---|---|---|---|
| 1 | ρ ótimo do Dixon-Coles | `src/lib/rhoOtimo.ts` + `scripts/rho-otimo.ts` | estimador pronto; **ρ = −0,06 mantido** (amostra insuficiente) |
| 2 | Decaimento temporal do histórico | `src/lib/decay.ts` → `teamRates` | ativo, meia-vida **60 dias** |
| 3 | Blend modelo × mercado | `src/lib/blend.ts` → `avaliarOportunidades` | ativo na tela de Oportunidades |
| 4 | Calibração de props por xG | `src/lib/playerPropsEngine.ts` | ativo quando a fonte manda xG |

---

## 1. ρ (Dixon-Coles) — por que continua −0,06

O ρ corrige a dependência entre os gols dos dois times nas quatro células baixas
da grade (0-0, 1-0, 0-1, 1-1). ρ negativo infla 0-0 e 1-1; ρ positivo faz o
contrário.

`npm run rho:otimo` varre ρ de −0,20 a +0,20 (passo 0,01) sobre
`hub_fixture` × `hub_analysis`, mede o **Brier** contra o resultado real e só
propõe troca quando as duas condições abaixo valem:

1. **≥ 200 jogos** encerrados com λ projetado (Preview);
2. ganho sobre a literatura que passa no **IC 95% pareado** (mesmos jogos nos
   dois cenários — diferença por jogo, não média de dois grupos).

Resultado da última execução (2026-12-06):

```
Jogos encerrados com λ projetado: 165
ρ 0,12  Brier 0,66149   ← melhor da grade
ρ 0,00  Brier 0,66236   ← Poisson puro
ρ −0,06 Brier 0,66349   ← literatura (em uso)
→ amostra 165 < 200: NÃO confiável. Mantido −0,06.
```

**Leitura honesta:** o ponto ótimo aparece em **+0,12**, o que sugere que o sinal
do ρ pode estar invertido para o nosso futebol — a mesma suspeita que o
`scripts/rho-brier.ts` já testava com +0,06. Mas 165 jogos não sustentam a troca
(o ganho é de 0,002 de Brier, dentro do ruído para esse n). A decisão fica
**adiada até a amostra passar de 200**, e então com o número na mão — nunca por
palpite.

Até lá o motor roda com `RHO = -0.06` (literatura de futebol), valor declarado em
`src/lib/model.ts` e coberto por teste (`rhoOtimo.test.cjs`).

---

## 2. Decaimento temporal — meia-vida de 60 dias

`peso = 0,5 ^ (dias_atrás / 60)`

| Idade do jogo | Peso |
|---|---|
| hoje | 1,00 |
| 30 dias | 0,71 |
| 60 dias | 0,50 |
| 120 dias | 0,25 |
| 1 ano | ~0,02 (piso 1e-4) |

Onde entra: `teamRates` multiplica o peso do decaimento pelo peso de posição da
forma (1,5 nos 3 últimos / 1,0 / 0,5). Afeta `gfAvg`, `gaAvg`, os recortes
casa/fora, a média ponderada de gols, o xG e os cartões/escanteios — ou seja, o
λ e todas as forças de ataque/defesa.

**Garantia de não-regressão:** com todos os jogos na mesma data (ou sem data) os
pesos ficam idênticos e a função devolve a **média aritmética exata** de antes.
É o que permite ligar o decaimento sem republicar número diferente de jogos já
analisados. Testado em `decay.test.cjs` ("sem datas distintas, teamRates não muda
nenhum número").

Por que isso importa na prática: um time que trocou de técnico há 6 semanas tem
o 5º jogo mais recente com peso 0,5 em vez de 1,0 — o motor reage mais rápido,
sem jogar fora a amostra antiga (o que quebraria o `shrink`).

---

## 3. Blend modelo × mercado

| Amostra (n = menor histórico dos dois times) | Modelo | Mercado |
|---|---|---|
| n < 10 | 40% | 60% |
| 10 ≤ n ≤ 20 | interpolação linear | |
| n > 20 | 70% | 30% |

- O prior do mercado é a probabilidade **justa** (de-vig por `oddJustaDe`), nunca
  `1/odd` cru.
- Amostra desconhecida (`null`) → **blend não se aplica**: o pick é decidido pelo
  modelo, exatamente como antes. É o que mantém todas as suítes antigas verdes.
- O blend é o número que decide (edge, EV, stake, Trust). `probModelo` continua
  publicado cru ao lado de `probBlend`, `probMercadoJusta` e `pesosBlend` para a
  tela poder abrir a conta.
- **Efeito colateral desejado:** com n < 10 o edge publicado encolhe ~40%. Pick de
  10 p.p. em 6 jogos de amostra é ruído, não informação — o blend impede que ele
  entre como se fosse convicção.

---

## 4. Props por xG

Ordem de preferência do λ de um prop (gols, finalizações, chutes ao alvo):

1. **xG individual do jogador** (60% xG + 40% média observada);
2. sem xG individual, **xG do time × share do jogador** (35% prior + 65% média);
3. sem nenhum dos dois: **média observada do jogador** — e o card diz que nenhum
   xG foi usado (`fonteLambda: "media_jogador"`).

Regras de segurança: xG negativo/NaN é ignorado; `share` fora de (0, 1] é
recusado (não é "corrigido" no chute); o λ calibrado é limitado a 2,5× a média
observada, para um xG absurdo da fonte não transformar reserva em artilheiro.
Cartões, assistências e defesas **não** passam por xG (o xG não os explica).

Estado dos dados hoje: a API-Football (`/fixtures/players`) e o ESPN **não
publicam xG por jogador**. Por isso o caminho 1 não dispara em produção — o motor
cai no 3 (média observada) e declara isso. O caminho 2 fica disponível para
quando a fonte passar `xgTimeJogo` + `shareJogador`. **Nenhum xG é inventado.**

---

## Como verificar

```bash
npm run test:unit          # 88 suítes (inclui decay / blend / rhoOtimo / propsXg)
npx tsc --noEmit           # tipos
npm run rho:otimo          # ρ contra o banco real (só SELECT)
```
