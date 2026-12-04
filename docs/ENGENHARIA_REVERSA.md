# Engenharia Reversa — radare2 + Frida (Termux)

Ambiente validado neste dispositivo. Este documento é a instrução de uso **para o agente**.

## Estado do ambiente (verificado)

| Ferramenta | Versão | Origem |
|---|---|---|
| `r2` (radare2) | 6.2.6 (`abi:174`, linux-arm_64) | `pkg install radare2` |
| `frida` CLI | 17.2.14 | `pkg install frida` (**root-repo**, build NDK) |
| `frida-python` | 17.2.14 | `pkg install frida-python` |
| `frida-ps/-trace/-ls-devices/-discover` | 17.2.14 | vem no pacote `frida` |
| `r2pm` | incluso no radare2 | — |
| `r2mcp` (MCP server) | 1.9.0 | `r2pm -Uci r2mcp` |

Reprodução completa:

```bash
pkg install radare2 -y
pkg install root-repo -y          # habilita o repositório que tem frida pré-compilado
pkg install frida frida-python -y  # NÃO usar: pip install frida
```

> **Por que não `pip install frida`:** o PyPI não publica wheel para a tag de plataforma do
> Termux, e o build a partir do fonte exige Vala/Glib patchados (falha com `make` exit 2 em
> Bionic). O pacote `root-repo` é a via oficial e já vem compilado com o NDK.
> Se algum dia for preciso pip, a rota conhecida é o fork
> `AbhiTheModder/frida-python-android` com `FRIDA_CORE_DEVKIT` apontando para o devkit do release.

**frida-server NÃO está instalado** (proposital). Ver seção Frida.

## radare2 — análise estática de APK

Regras de ouro no Termux (4–8 GB RAM, CPU móvel):

1. Sempre `-q` (quiet) e comandos encadeados em `-c`.
2. Sempre `-A`/`aaa` consciente: em APK de 60 MB+ o `aaa` pode levar minutos. Prefira `aa`
   ou nenhuma análise quando só se quer strings.
3. Toda saída grande passa por filtro `~` (grep interno do r2) ou `| head`. `izz` num APK
   moderno devolve megabytes de JS bundle em linhas de 4 KB — **nunca** imprimir cru.
4. `timeout` explícito em qualquer comando sobre binário grande.

### Receita 1 — triagem rápida (sempre começar aqui)

```bash
APK=caminho/app.apk
r2 -q -c 'iI' "$APK"            # arquitetura, bits, canário, NX, PIE
r2 -q -c 'il' "$APK"            # bibliotecas linkadas
r2 -q -c 'izq' "$APK" | head -40 # strings só da seção de dados
r2 -q -c 'izzq~https?://' "$APK" | head -40   # URLs (q = quiet, sem cabeçalho/offset bonito)
```

### Receita 2 — segredos e endpoints (o caso mais comum)

```bash
# chaves, tokens, endpoints de API, SDKs de anúncio/analytics
r2 -q -c 'izzq~api.' "$APK" | head -30
r2 -q -c 'izzq~Bearer' "$APK" | head -10
r2 -q -c 'izzq~firebase' "$APK" | head -20
# ou, mais rápido e sem carregar o r2 inteiro:
unzip -p "$APK" 'classes*.dex' | strings -n 8 | grep -E 'https?://|api[_-]?key|secret' | sort -u | head -40
```

### Receita 3 — bibliotecas nativas (.so)

```bash
unzip -l "$APK" | grep -E 'lib/.*\.so'
r2 -q -c 'afl' lib/x86_64/libnative.so        # lista de funções
r2 -q -c 'aa; afl~JNI' lib/arm64-v8a/libx.so  # símbolos JNI exportados
r2 -q -c 'axt @@ sym.imp.strcmp' bin.so       # quem chama strcmp (após aa)
r2 -q -c 'pdf @ sym.Java_com_x_Y' bin.so      # disassembly da função
```

### Receita 4 — DEX / bytecode Java

```bash
r2 -q -a dalvik -c 'ic' classes.dex          # classes
r2 -q -a dalvik -c 'ic~Login; pdf @ <addr>' classes.dex
```

### Comandos de referência

| Comando | Função |
|---|---|
| `afl` | lista funções analisadas |
| `afl~str` | filtra funções por nome |
| `izz` / `izzq` | strings de todo o binário (com / sem cabeçalho) |
| `iz` / `izq` | strings da seção de dados |
| `pdf @ sym.x` | disassembly da função |
| `axt @ addr` | referências (quem chama) |
| `afx @ sym.x` | grafo/refs de uma função |
| `/R strcmp` | procura referências a um símbolo |
| `iI`, `il`, `ii` | info do binário, libs, imports |

## Frida — instrumentação dinâmica

Realidade sem root neste device:

- Sem `frida-server` (exige root) o Frida **não anexa em outros apps**.
- O que funciona sem root:
  - `frida-ls-devices`, `frida-ps -Uai` (lista local, sem anexar);
  - instrumentar **processos do próprio Termux** (ex.: um binário nosso rodando local);
  - **frida-gadget embutido no APK** (repack: `apktool d`, injetar `libgadget.so` +
    `android:extractNativeLibs`, reassinar) — modo sem root, porém offline/laboratorial;
  - `frida` CLI falando com um `frida-server` em outro device na rede (`-H host:port`).

**Nunca** instalar `frida-server` neste aparelho: requer root e pode travar/incompatibilizar o boot.

Fluxo com root disponível (documentado, não executado aqui):

```bash
# no device com root
frida-server -l 0.0.0.0 &            # NÃO instalar aqui
# na sessão
frida-ps -Uai                        # apps instalados
frida-trace -U -f com.pkg -i "open*" # trace de imports
frida -U -f com.pkg -l hook.js --no-pause
```

Esqueleto de hook (para laboratório / gadget):

```javascript
Java.perform(function () {
  var C = Java.use('com.target.net.Api');
  C.buildHeaders.implementation = function () {
    var r = this.buildHeaders();
    console.log('[hook] ' + r);
    return r;
  };
});
```

Verificação sem anexar em app de terceiro (seguro, offline):

```bash
frida-ls-devices
frida-ps -Uai | head -20
python -c "import frida; print(frida.__version__)"
```

## Integração MCP (radare2)

`r2mcp` **compilou com sucesso** no Termux (`r2pm -Uci r2mcp`, servidor v1.9.0, sandbox
`socket`, radare2 core inicializado). Está registrado em `~/.free-pi/agent/mcp.json`:

```json
"radare2": { "command": "r2pm", "args": ["-r", "r2mcp"] }
```

Ferramentas expostas: `open_file` (obrigatório primeiro, caminho absoluto), análise, seek,
disassembly, strings, etc. Handshake validado com `initialize` + `tools/list`.

Uso recomendado: **MCP para exploração interativa** (abrir → seek → disasm em passos), **bash
via `r2 -q -c` para receitas determinísticas e reprodutíveis** (as receitas acima). Se o MCP
estiver indisponível na sessão, `r2` via bash cobre 100% dos casos.

## Regras para o agente (não negociáveis)

1. Contexto cirúrgico: um alvo por vez, `timeout` em tudo, saída sempre filtrada.
2. Nenhum loop de rede, nenhum `next build`, nada de `pip install` compilando fonte.
3. Alvos ficam em `replica/<app>/extracted/` (APK base + config splits). Não escrever
   dentro de `extracted/`; derivados vão para `replica/<app>/analysis/`.
4. Antes de reportar um achado estático, confirmar com uma segunda via
   (`izzq` + `unzip|strings`) — falso positivo em JS bundle minificado é comum.
5. Nunca executar `frida-server`, nunca repackar APK sem pedir confirmação explícita.
6. Dizer o que foi checado e o que não foi.

## Verificado / não verificado

- Verificado: versões, `r2` em APK real de 64 MB (`iI`, `izz`), `frida --version`,
  `frida-python` importável, `r2mcp` respondendo JSON-RPC, config MCP válida.
- Não verificado: hook Frida em app de terceiro (exige root ou gadget), `pdf`/`axt` em
  `.so` do alvo atual (nenhum `.so` extraído até agora).
