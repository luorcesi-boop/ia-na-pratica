# Consultor Inteligente de Decisão

Aplicação web responsiva, em português do Brasil, que transforma o método
"Analisar uma decisão de negócio" em uma experiência guiada: um formulário
estruturado e um resultado organizado em seis cartões — não uma caixa de chat.

A análise é gerada por um modelo de IA através da **API da Groq**
(`openai/gpt-oss-120b`), chamada exclusivamente pelo servidor.

## Configuração

A chave da Groq é lida da variável de ambiente `GROQ_API_KEY` e existe apenas no
servidor — ela nunca é enviada ao navegador nem gravada em log.

```bash
cp .env.example .env
# edite .env e preencha GROQ_API_KEY=gsk_...
```

Alternativamente, exporte a variável direto no ambiente:

```bash
export GROQ_API_KEY="gsk_..."
```

Sem essa variável a aplicação abre normalmente, mas cada análise responde:
*"A chave da API não está configurada no servidor. Defina a variável de ambiente
GROQ_API_KEY e reinicie a aplicação."*

## Como executar

Node.js 18 ou superior. Não há dependências para instalar.

```bash
npm start
# acesse http://localhost:3000
```

A porta pode ser alterada com `PORT=8080 npm start`.

## Estrutura

```
server.js           servidor HTTP: arquivos estáticos + POST /api/analisar (única
                    parte que fala com a Groq e a única que enxerga a chave)
index.html          telas, formulário e os seis cartões de resultado
assets/styles.css   estilos (verde-escuro #306927 sobre fundo claro, mobile-first)
assets/app.js       navegação, validação, chamada ao backend, estados e histórico
.env.example        modelo de configuração (o .env real é ignorado pelo Git)
```

## Telas

1. **Tela inicial** — o que o app faz e para quem (três linhas), a seção
   "O que este consultor NÃO faz" e o botão *Iniciar análise*.
2. **Tela de análise** — formulário com Contexto da situação, Objetivo da
   decisão, Dados disponíveis, Restrições e Moeda de referência
   (Nenhuma / USD / EUR).
3. **Resultado** — logo abaixo do formulário, em cartões nesta ordem:
   Diagnóstico; Dados faltantes e suposições; Alternativas; Recomendação;
   Riscos; Próximos passos. Abaixo deles, o campo **Pergunta de acompanhamento**.
4. **Histórico da sessão** — painel lateral com as últimas análises e
   acompanhamentos (título + data/hora); clicar reabre a análise.

## Integração com a Groq

`POST /api/analisar` recebe os campos do formulário, monta o prompt da habilidade
e chama `https://api.groq.com/openai/v1/chat/completions` com:

- modelo `openai/gpt-oss-120b`;
- `temperature: 0.4`;
- `response_format: { "type": "json_object" }`;
- `Authorization: Bearer $GROQ_API_KEY`.

O modelo devolve um JSON com exatamente seis chaves — `diagnostico`,
`dados_faltantes_suposicoes`, `alternativas`, `recomendacao`, `riscos`,
`proximos_passos` — validadas pelo servidor antes de chegarem ao navegador. Cada
valor alimenta um dos seis cartões já existentes, renderizado como texto (nada
do que a IA devolve é interpretado como HTML).

### Mensagens de erro

| Situação | Mensagem exibida |
| --- | --- |
| 401 / 403 | A chave da API é inválida ou não foi configurada. |
| 404 | O modelo de IA não está disponível no momento. |
| 429 | O limite de uso da IA foi atingido. Tente novamente em alguns segundos. |
| Falha de rede ou tempo esgotado | Não foi possível conectar ao serviço de IA. Verifique sua conexão e tente novamente. |
| 5xx da Groq | O serviço de IA está indisponível no momento. Tente novamente em alguns instantes. |
| JSON inesperado ou truncado | A resposta da IA veio em um formato inesperado. Tente novamente. |
| `GROQ_API_KEY` ausente | A chave da API não está configurada no servidor. Defina a variável de ambiente GROQ_API_KEY e reinicie a aplicação. |

O estado de carregamento permanece na tela durante toda a espera pela IA, e os
dados digitados são preservados quando ocorre um erro.

## Guardrails

Estão no prompt mestre em `server.js` (`PROMPT_SISTEMA`) e são repetidos ao
usuário na seção "O que este consultor NÃO faz" da tela inicial:

1. **Não inventar dados ausentes** — o que faltar é listado como dado faltante e
   declarado como suposição, nunca como fato.
2. **Não dar aconselhamento jurídico, médico ou financeiro individualizado** —
   nesses casos o modelo explica o limite e sugere um profissional da área.
3. **Recusar pedidos fora do escopo de decisões de negócio** (receita de bolo,
   dever de casa, diagnóstico de saúde) com educação, explicando o que o
   consultor faz.
4. **Encerrar a recomendação com "Validação humana necessária"** quando a decisão
   envolver demissão, contrato, crédito, investimento ou dado pessoal.
5. **Não pedir nem repetir dados pessoais sensíveis** — se aparecerem no texto, o
   modelo orienta a removê-los e segue com descrições genéricas.

Nos casos dos guardrails 2 e 3 o modelo responde `{"recusa": "..."}` em vez das
seis seções. O servidor reconhece esse formato e a interface mostra o texto no
cartão de aviso, com o título "Fora do escopo deste consultor" — uma recusa não
entra no histórico, porque nenhuma análise foi produzida.

## Histórico curto e perguntas de acompanhamento

Cada análise guarda as entradas do formulário e a resposta no histórico da
sessão, no painel lateral. Abaixo do resultado, o campo **Pergunta de
acompanhamento** (ex.: "e se o prazo fosse 30 dias?") refaz a análise sobre o
mesmo caso, atualizando os mesmos seis cartões e criando uma nova entrada no
histórico — a versão anterior continua acessível pelo painel.

Ao enviar um acompanhamento, o navegador envia ao modelo **apenas os últimos 3
turnos** (pergunta + resposta) da mesma conversa, junto com o prompt mestre e o
caso original. O servidor também trunca em 3 o que receber, e descarta turnos
malformados.

Sobre privacidade do histórico:

- Ele vive em `sessionStorage`, isto é, apenas nesta aba do navegador: fechar a
  aba o apaga, e outra aba ou outra pessoa nunca o enxerga.
- O servidor é sem estado — não grava análises, perguntas nem entradas. O
  contexto de uma pergunta chega no próprio pedido e é descartado com ele.
- Não há identificação de usuário, portanto não há como um histórico alcançar
  outra pessoa.

## Método aplicado (habilidade)

**Analisar uma decisão de negócio** — ajudar um gestor a estruturar uma decisão
comparando alternativas com base apenas nos dados fornecidos:

1. Reformular o problema de decisão em uma frase.
2. Identificar dados ausentes e declarar suposições.
3. Propor 2 ou 3 alternativas viáveis.
4. Avaliar cada alternativa contra objetivo e restrições, com prós e contras.
5. Indicar uma alternativa e justificar.
6. Listar próximos passos e o que deve ser validado por uma pessoa.

Regras instruídas ao modelo: os cinco guardrails acima, mais o uso da moeda de
referência informada e a resposta sempre em português do Brasil.

**Limites:** não substitui análise financeira formal, parecer jurídico ou compliance.

## Segurança

- `GROQ_API_KEY` é lida apenas no processo do servidor.
- A chave não aparece no código, nos arquivos servidos ao navegador nem nos logs
  (as falhas registram só o nome do erro ou o código HTTP).
- `.env` está no `.gitignore`; `server.js` e qualquer arquivo `.env*` não são
  servidos como estáticos.
