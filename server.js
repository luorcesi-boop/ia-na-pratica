/* =========================================================
   Consultor Inteligente de Decisão — servidor
   Serve os arquivos estáticos e expõe POST /api/analisar,
   único ponto que fala com a API da Groq.
   A GROQ_API_KEY existe somente aqui, nunca chega ao navegador.
   ========================================================= */
"use strict";

var http = require("http");
var fs = require("fs");
var path = require("path");
var url = require("url");

/* Carrega um .env local, quando existir, para facilitar o uso em desenvolvimento.
   Em produção, defina as variáveis diretamente no ambiente. */
try {
  if (typeof process.loadEnvFile === "function" && fs.existsSync(path.join(__dirname, ".env"))) {
    process.loadEnvFile(path.join(__dirname, ".env"));
  }
} catch (e) {
  console.warn("Não foi possível ler o arquivo .env; usando apenas as variáveis do ambiente.");
}

var PORTA = Number(process.env.PORT) || 3000;
var RAIZ = __dirname;

var GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
var MODELO = "openai/gpt-oss-120b";
var TEMPERATURA = 0.4;
var TEMPO_LIMITE = 90000; // ms

var SECOES = [
  "diagnostico",
  "dados_faltantes_suposicoes",
  "alternativas",
  "recomendacao",
  "riscos",
  "proximos_passos"
];

var LIMITES = {
  contexto: 8000,
  objetivo: 1000,
  dados: 8000,
  restricoes: 1000
};

var MOEDAS = ["Nenhuma", "USD", "EUR"];

/* ---------------------------------------------------------
   Mensagens amigáveis (as mesmas exibidas na interface)
   --------------------------------------------------------- */
var MSG = {
  semChave: "A chave da API não está configurada no servidor. Defina a variável de ambiente " +
            "GROQ_API_KEY e reinicie a aplicação.",
  naoAutorizado: "A chave da API é inválida ou não foi configurada.",
  semModelo: "O modelo de IA não está disponível no momento.",
  limite: "O limite de uso da IA foi atingido. Tente novamente em alguns segundos.",
  rede: "Não foi possível conectar ao serviço de IA. Verifique sua conexão e tente novamente.",
  indisponivel: "O serviço de IA está indisponível no momento. Tente novamente em alguns instantes.",
  recusado: "O serviço de IA recusou a solicitação. Revise os dados enviados e tente novamente.",
  formato: "A resposta da IA veio em um formato inesperado. Tente novamente.",
  incompleta: "A resposta da IA foi interrompida antes do fim. Tente novamente.",
  entradaInvalida: "Preencha contexto, objetivo e dados disponíveis antes de analisar.",
  entradaLonga: "Algum campo excedeu o tamanho máximo aceito. Reduza o texto e tente novamente."
};

/* ---------------------------------------------------------
   Prompt: a habilidade "Analisar uma decisão de negócio"
   --------------------------------------------------------- */
var PROMPT_SISTEMA = [
  "Você é um consultor de decisões de negócio. Sua habilidade é: Analisar uma decisão de negócio.",
  "",
  "Objetivo: ajudar um gestor a estruturar uma decisão comparando alternativas com base apenas nos dados fornecidos.",
  "",
  "Siga exatamente estes passos:",
  "1. Reformule o problema de decisão em uma frase.",
  "2. Identifique os dados ausentes e declare as suposições assumidas.",
  "3. Proponha 2 ou 3 alternativas viáveis.",
  "4. Avalie cada alternativa contra o objetivo e as restrições, apresentando prós e contras.",
  "5. Indique uma alternativa e justifique a escolha.",
  "6. Liste os próximos passos e o que deve ser validado por uma pessoa.",
  "",
  "Regras obrigatórias:",
  "- Não invente dados. Trabalhe apenas com o que o usuário informou; o que faltar vira suposição declarada, nunca conclusão.",
  "- Declare claramente todas as suposições.",
  "- Não dê aconselhamento jurídico, médico ou financeiro individualizado.",
  "- Sinalize explicitamente quando a decisão exigir aprovação humana.",
  "- Use a moeda de referência informada quando houver valores em moeda estrangeira; se for \"Nenhuma\", não converta valores.",
  "- Responda sempre em português do Brasil.",
  "- Você não substitui análise financeira formal, parecer jurídico ou compliance.",
  "",
  "Formato da resposta: responda apenas com um objeto JSON válido, sem texto fora do JSON e sem blocos de código,",
  "contendo exatamente estas seis chaves, todas com valor do tipo string:",
  '{"diagnostico":"...","dados_faltantes_suposicoes":"...","alternativas":"...","recomendacao":"...","riscos":"...","proximos_passos":"..."}',
  "",
  "Conteúdo de cada chave:",
  "- diagnostico: o passo 1, começando pela reformulação do problema em uma frase.",
  "- dados_faltantes_suposicoes: o passo 2, separando os dados que faltam das suposições assumidas.",
  "- alternativas: os passos 3 e 4, com cada alternativa nomeada e seus prós e contras frente ao objetivo e às restrições.",
  "- recomendacao: o passo 5, com a alternativa indicada e a justificativa.",
  "- riscos: os riscos da recomendação e os limites desta análise.",
  "- proximos_passos: o passo 6, incluindo o que precisa ser validado por uma pessoa.",
  "",
  "Escreva cada valor como texto corrido legível: parágrafos separados por linha em branco e,",
  "quando fizer sentido, itens de lista iniciados por \"- \". Não use tabelas nem títulos em markdown."
].join("\n");

function montarPromptUsuario(entradas) {
  return [
    "Analise a decisão descrita abaixo.",
    "",
    "## Contexto da situação",
    entradas.contexto,
    "",
    "## Objetivo da decisão",
    entradas.objetivo,
    "",
    "## Dados disponíveis",
    entradas.dados,
    "",
    "## Restrições",
    entradas.restricoes || "Nenhuma restrição informada.",
    "",
    "## Moeda de referência",
    entradas.moeda === "Nenhuma"
      ? "Nenhuma. Não há valores em moeda estrangeira a considerar."
      : entradas.moeda + ". Use esta moeda como referência para valores em moeda estrangeira.",
    "",
    "Responda em JSON, com as seis chaves definidas."
  ].join("\n");
}

/* ---------------------------------------------------------
   Chamada à Groq
   --------------------------------------------------------- */
function ErroApp(status, mensagem) {
  var e = new Error(mensagem);
  e.status = status;
  e.mensagem = mensagem;
  return e;
}

function extrairJson(texto) {
  var limpo = String(texto || "").trim();

  // Remove cercas de bloco de código, caso o modelo as inclua.
  var cerca = limpo.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (cerca) { limpo = cerca[1].trim(); }

  try {
    return JSON.parse(limpo);
  } catch (e) {
    var inicio = limpo.indexOf("{");
    var fim = limpo.lastIndexOf("}");
    if (inicio !== -1 && fim > inicio) {
      try { return JSON.parse(limpo.slice(inicio, fim + 1)); } catch (e2) { /* segue para o erro */ }
    }
    throw ErroApp(502, MSG.formato);
  }
}

function normalizarResposta(bruto) {
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) {
    throw ErroApp(502, MSG.formato);
  }
  var resposta = {};
  for (var i = 0; i < SECOES.length; i += 1) {
    var chave = SECOES[i];
    var valor = bruto[chave];
    if (Array.isArray(valor)) { valor = valor.join("\n"); }
    if (valor === null || valor === undefined) { valor = ""; }
    if (typeof valor !== "string") { valor = JSON.stringify(valor, null, 2); }
    valor = valor.trim();
    if (!valor) { throw ErroApp(502, MSG.formato); }
    resposta[chave] = valor;
  }
  return resposta;
}

async function analisarComGroq(entradas) {
  var chave = process.env.GROQ_API_KEY;
  if (!chave || !chave.trim()) {
    throw ErroApp(500, MSG.semChave);
  }

  var corpo = {
    model: MODELO,
    temperature: TEMPERATURA,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: PROMPT_SISTEMA },
      { role: "user", content: montarPromptUsuario(entradas) }
    ]
  };

  var resposta;
  try {
    resposta = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + chave.trim(),
        "Content-Type": "application/json"
      },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(TEMPO_LIMITE)
    });
  } catch (e) {
    // Falha de rede, DNS ou tempo esgotado: nada da chave é registrado.
    console.error("[groq] falha de conexão:", e && e.name ? e.name : "erro desconhecido");
    throw ErroApp(503, MSG.rede);
  }

  if (!resposta.ok) {
    console.error("[groq] resposta HTTP", resposta.status);
    if (resposta.status === 401 || resposta.status === 403) { throw ErroApp(401, MSG.naoAutorizado); }
    if (resposta.status === 404) { throw ErroApp(404, MSG.semModelo); }
    if (resposta.status === 429) { throw ErroApp(429, MSG.limite); }
    if (resposta.status >= 500) { throw ErroApp(502, MSG.indisponivel); }
    throw ErroApp(502, MSG.recusado);
  }

  var dados;
  try {
    dados = await resposta.json();
  } catch (e) {
    throw ErroApp(502, MSG.formato);
  }

  var escolha = dados && dados.choices && dados.choices[0];
  if (!escolha || !escolha.message) { throw ErroApp(502, MSG.formato); }
  if (escolha.finish_reason === "length") { throw ErroApp(502, MSG.incompleta); }

  return normalizarResposta(extrairJson(escolha.message.content));
}

/* ---------------------------------------------------------
   Entradas do formulário
   --------------------------------------------------------- */
function validarEntradas(corpo) {
  if (!corpo || typeof corpo !== "object") { throw ErroApp(400, MSG.entradaInvalida); }

  function texto(campo) {
    var valor = typeof corpo[campo] === "string" ? corpo[campo].trim() : "";
    if (valor.length > LIMITES[campo]) { throw ErroApp(413, MSG.entradaLonga); }
    return valor;
  }

  var entradas = {
    contexto: texto("contexto"),
    objetivo: texto("objetivo"),
    dados: texto("dados"),
    restricoes: texto("restricoes"),
    moeda: MOEDAS.indexOf(corpo.moeda) !== -1 ? corpo.moeda : "Nenhuma"
  };

  if (!entradas.contexto || !entradas.objetivo || !entradas.dados) {
    throw ErroApp(400, MSG.entradaInvalida);
  }
  return entradas;
}

/* ---------------------------------------------------------
   HTTP
   --------------------------------------------------------- */
var TIPOS = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".md": "text/plain; charset=utf-8"
};

function enviarJson(res, status, dados) {
  var corpo = JSON.stringify(dados);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(corpo),
    "Cache-Control": "no-store"
  });
  res.end(corpo);
}

function lerCorpo(req) {
  return new Promise(function (resolve, reject) {
    var partes = [];
    var total = 0;
    req.on("data", function (parte) {
      total += parte.length;
      if (total > 1024 * 1024) {
        reject(ErroApp(413, MSG.entradaLonga));
        req.destroy();
        return;
      }
      partes.push(parte);
    });
    req.on("end", function () {
      try {
        resolve(partes.length ? JSON.parse(Buffer.concat(partes).toString("utf8")) : {});
      } catch (e) {
        reject(ErroApp(400, MSG.entradaInvalida));
      }
    });
    req.on("error", function () { reject(ErroApp(400, MSG.entradaInvalida)); });
  });
}

function servirEstatico(req, res, caminho) {
  var relativo = caminho === "/" ? "/index.html" : caminho;
  var destino = path.join(RAIZ, path.normalize(relativo).replace(/^(\.\.[/\\])+/, ""));

  if (destino.indexOf(RAIZ + path.sep) !== 0 && destino !== path.join(RAIZ, "index.html")) {
    res.writeHead(403).end("Acesso negado");
    return;
  }
  if (path.basename(destino) === "server.js" || path.basename(destino).indexOf(".env") === 0) {
    res.writeHead(404).end("Não encontrado");
    return;
  }

  fs.readFile(destino, function (erro, conteudo) {
    if (erro) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Não encontrado");
      return;
    }
    res.writeHead(200, {
      "Content-Type": TIPOS[path.extname(destino).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache"
    });
    res.end(conteudo);
  });
}

var servidor = http.createServer(function (req, res) {
  var caminho = url.parse(req.url).pathname;

  if (caminho === "/api/analisar") {
    if (req.method !== "POST") {
      enviarJson(res, 405, { erro: "Método não permitido." });
      return;
    }
    lerCorpo(req)
      .then(validarEntradas)
      .then(analisarComGroq)
      .then(function (resposta) { enviarJson(res, 200, { resposta: resposta }); })
      .catch(function (erro) {
        var status = erro && erro.status ? erro.status : 500;
        var mensagem = erro && erro.mensagem ? erro.mensagem : MSG.indisponivel;
        if (!erro || !erro.status) { console.error("[api] erro inesperado:", erro && erro.message); }
        enviarJson(res, status, { erro: mensagem });
      });
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405).end("Método não permitido");
    return;
  }
  servirEstatico(req, res, caminho);
});

servidor.listen(PORTA, function () {
  console.log("Consultor Inteligente de Decisão em http://localhost:" + PORTA);
  if (!process.env.GROQ_API_KEY) {
    console.warn("Atenção: GROQ_API_KEY não está definida. As análises falharão até que ela seja configurada.");
  }
});
