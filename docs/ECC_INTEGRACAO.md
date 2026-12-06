# Integração ECC (Everything Claude Code) — instalação manual seletiva

Data: 2026-06 (sessão de integração)
Fonte: `https://github.com/affaan-m/ECC` (clone raso, `--depth 1`, removido após a cópia)
Método: cópia manual de Skills + Rules. **Nenhum** plugin global, hook, extensão,
`npm install -g` ou build.

## O que foi decidido

O repositório tem 328 skills na raiz (`skills/`), mas o próprio ECC publica um perfil
curado para agentes Pi em `pi/core/` (`pi/core/CURATION.md`): 138 skills portáteis,
sem rede, sem chaves de API, sem dependência de hooks do Claude Code. Usamos **esse**
conjunto — é exatamente o critério pedido ("skills gerais que não dependem de binários
externos"). As 190 skills excluídas pelo ECC caem em: SaaS de terceiros (exa, context7,
fal, x-api), mecânica exclusiva do Claude Code (hooks, loops, cost tracking, memória
`~/.claude`), conteúdo de marketing/social, domínios nichados (saúde, supply chain,
crypto/DeFi) e segurança ofensiva.

Rejeitado pelo mesmo motivo: `agents/` (roster multiagente do Claude Code), `hooks/`,
`plugins/`, `commands/`, `config/`, `mcp-configs/`.

## Onde ficou instalado

| Item | Caminho | Qtd |
|---|---|---|
| Skills ECC | `~/.free-pi/agent/skills/` | 110 (120 no total com as 10 já existentes) |
| Rules common | `~/.free-pi/agent/rules/ecc/common/` | 10 arquivos (`agents`, `code-review`, `coding-style`, `development-workflow`, `git-workflow`, `hooks`, `patterns`, `performance`, `security`, `testing`) |
| Rules TypeScript | `~/.free-pi/agent/rules/ecc/typescript/` | 5 arquivos (`coding-style`, `hooks`, `patterns`, `security`, `testing`) |
| Backup da fonte | — | pasta temporária `~/ecc-temp` removida |

### Atenção: `~/.free-pi/skills/` NÃO é lido

O caminho sugerido no plano original (`~/.free-pi/skills/`) não entra no system prompt.
O diretório de skills do usuário que o free-pi varre é `~/.free-pi/agent/skills/`
(mais `~/.agents/skills/` e `.agents/skills/` do projeto). Foi por isso que a cópia
foi feita em `agent/skills`.

## Rules não são carregadas automaticamente

As rules do ECC são contexto sempre-presente no Claude Code, mas o free-pi não lê
`rules/` por conta própria — e 890 linhas por turno seriam caras. Elas ficam como
referência sob demanda: o `AGENTS.md` do projeto tem um ponteiro dizendo **quando**
ler cada arquivo.

## Custo de contexto

Cada skill instalada adiciona `name` + `description` + caminho ao system prompt de
toda sessão (as instruções completas só são lidas quando a skill é ativada).
Medido: inicialmente ~39,8 KB ≈ ~10k tokens com as 138 skills; após a poda (abaixo),
~34,8 KB ≈ **~8,7k tokens** permanentes.

## Poda de linguagens (rodada 1)

Removidas 28 skills das famílias de linguagem que o projeto não usa (148 → 120):

- **PHP** — `laravel-patterns`, `laravel-security`, `laravel-tdd`, `laravel-verification`
- **Ruby** — `rails-patterns`, `rails-security`
- **Go** — `golang-patterns`, `golang-testing`
- **C#/.NET** — `csharp-testing`, `dotnet-patterns`
- **Dart/Flutter** — `dart-flutter-patterns`, `flutter-dart-code-review`
- **Kotlin/Android** — `kotlin-patterns`, `kotlin-coroutines-flows`, `kotlin-exposed-patterns`,
  `kotlin-ktor-patterns`, `kotlin-testing`, `android-clean-architecture`
- **Swift/iOS** — `swiftui-patterns`, `swift-actor-persistence`, `swift-concurrency-6-2`,
  `swift-protocol-di-testing`
- **Perl** — `perl-patterns`, `perl-security`, `perl-testing`
- **F#** — `fsharp-testing`
- **Godot** — `godot-patterns`, `godot-testing`

Mantido: TypeScript/JS, React/Next/Vite, Node/Bun, SQL (postgres, mysql, prisma,
redis, clickhouse), testes, segurança, revisão, arquitetura, planejamento e docs.

### Segunda poda sugerida (NÃO executada)

Sobraram 25 skills fora do stack estrito: Python/Django/FastAPI/PyTorch/ML (11),
Java/Spring/Quarkus/JPA/MyBatis (9), Rust (2), Angular/Vue/Nuxt (3). Cerca de
~1,8k tokens. Ficaram porque não estavam na lista explícita de remoção; se quiser
cortar, é um `rm -rf` das pastas correspondentes em `~/.free-pi/agent/skills/`.

## Verificação feita

- 120 diretórios em `~/.free-pi/agent/skills/`, todos com `SKILL.md` (110 do ECC +
  10 pré-existentes).
- Validador de frontmatter rodado sobre as 148 originais: `name` válido (a-z0-9,
  hífens, ≤64), `description` presente e ≤1024 caracteres, **nenhum nome duplicado**.
  A poda removeu pastas inteiras, sem editar frontmatter.
- Única anomalia: `apk-reverse` não declara `name` (pré-existente, não veio do ECC;
  o Pi deriva o nome do diretório, então continua carregando).
- Colisões de nome reais com `~/.agents/skills/`: `design-taste-frontend`,
  `hyperframes`, `hyperframes-cli`, `hyperframes-registry`, `remotion-to-hyperframes`.
  Neste caso os dois lados têm o **mesmo conteúdo** (duplicata pré-existente, não
  causada por esta integração); o Pi mantém a primeira descoberta e emite aviso.
- `npx tsc --noEmit` no projeto: exit 0, nenhum erro.
- **Não verificado**: boot de uma sessão interativa free-pi com 120 skills (o CLI não
  tem modo headless; `--mode rpc` não existe no free-pi). A primeira sessão real vai
  confirmar se aparece algum aviso de skill.

## Manutenção

Atualizar depois = repetir só os dois `cp -R` a partir de um clone raso novo (isso
**restaura** as skills podadas), re-rodar a poda e o validador de frontmatter.
Nada aqui se autoninstala ou se autoatualiza.

As skills e rules ficam em `~/.free-pi/`, **fora** do repositório do projeto: só a
documentação e o ponteiro no `AGENTS.md` são versionados.

## Estado: modo manutenção definitivo

A integração ECC está **encerrada**. Não há atualização automática, hook, plugin ou
processo em background ligado a ela. Regras para sessões futuras:

- Não re-clonar/atualizar o ECC sem pedido explícito; um `cp -R` novo **restaura** as
  28 skills podadas e as 190 não portáveis.
- Skills: `~/.free-pi/agent/skills/` (120). Rules: `~/.free-pi/agent/rules/ecc/` (leitura
  sob demanda, ponteiro no `AGENTS.md`). Nada fora dessas duas pastas.
- Não instalar plugins/hooks do ECC, não rodar `install.sh` do repositório.
- Se uma skill do ECC conflitar com a prática do projeto, a prática do projeto vence —
  apague a skill em vez de adaptar o projeto.
