/* =========================================================
   Consultor Inteligente de Decisão
   A análise é gerada pela API da Groq através do backend em
   /api/analisar. A chave da API vive apenas no servidor.
   ========================================================= */
(function () {
  "use strict";

  var CHAVE_HISTORICO = "consultor-decisao:historico:v3";
  var LIMITE_HISTORICO = 10;
  var MAX_TURNOS = 3; // turnos de contexto enviados em uma pergunta de acompanhamento
  var ENDPOINT = "/api/analisar";

  // Seções devolvidas pela IA, na ordem dos cartões da interface.
  var SECOES = [
    { chave: "diagnostico", bloco: "bloco-diagnostico" },
    { chave: "dados_faltantes_suposicoes", bloco: "bloco-suposicoes" },
    { chave: "alternativas", bloco: "bloco-alternativas" },
    { chave: "recomendacao", bloco: "bloco-recomendacao" },
    { chave: "riscos", bloco: "bloco-riscos" },
    { chave: "proximos_passos", bloco: "bloco-proximos" }
  ];

  // Mensagens amigáveis por situação de falha (espelham as do servidor).
  var MENSAGENS_ERRO = {
    401: "A chave da API é inválida ou não foi configurada.",
    404: "O modelo de IA não está disponível no momento.",
    429: "O limite de uso da IA foi atingido. Tente novamente em alguns segundos.",
    rede: "Não foi possível conectar ao serviço de IA. Verifique sua conexão e tente novamente.",
    generico: "Não conseguimos gerar a análise agora. Seus dados continuam preenchidos no formulário — tente novamente em alguns instantes."
  };

  /* ---------------------------------------------------------
     Utilidades de DOM
     --------------------------------------------------------- */
  function $(id) { return document.getElementById(id); }

  function criar(tag, classe, texto) {
    var el = document.createElement(tag);
    if (classe) { el.className = classe; }
    if (texto !== undefined && texto !== null) { el.textContent = texto; }
    return el;
  }

  function limpar(el) { while (el.firstChild) { el.removeChild(el.firstChild); } }

  /* Escreve um trecho de linha, transformando **destaque** em negrito. */
  function escreverLinha(alvo, texto) {
    var partes = String(texto).split("**");
    partes.forEach(function (parte, indice) {
      if (parte === "") { return; }
      alvo.appendChild(indice % 2 ? criar("strong", null, parte) : document.createTextNode(parte));
    });
  }

  /* Converte o texto de uma seção em parágrafos e listas.
     Tudo entra como texto: nada do que a IA devolve é interpretado como HTML. */
  function renderizarTexto(alvo, texto) {
    var linhas = String(texto).replace(/\r\n/g, "\n").split("\n");
    var lista = null;

    function fecharLista() { lista = null; }

    function abrirLista(tag) {
      if (!lista || lista.tagName.toLowerCase() !== tag) {
        lista = criar(tag);
        alvo.appendChild(lista);
      }
      return lista;
    }

    linhas.forEach(function (linha) {
      var conteudo = linha.trim();
      if (!conteudo) { fecharLista(); return; }

      var marcador = conteudo.match(/^[-*\u2022]\s+(.*)$/);
      var numerado = conteudo.match(/^\d+[.)]\s+(.*)$/);
      var titulo = conteudo.match(/^#{1,6}\s+(.*)$/);

      if (marcador || numerado) {
        var item = criar("li");
        escreverLinha(item, (marcador || numerado)[1]);
        abrirLista(marcador ? "ul" : "ol").appendChild(item);
        return;
      }

      fecharLista();
      var paragrafo = criar("p");
      if (titulo) {
        paragrafo.appendChild(criar("strong", null, titulo[1]));
      } else {
        escreverLinha(paragrafo, conteudo);
      }
      alvo.appendChild(paragrafo);
    });

    if (!alvo.firstChild) { alvo.appendChild(criar("p", null, String(texto))); }
  }

  /* ---------------------------------------------------------
     Elementos
     --------------------------------------------------------- */
  var telaInicial = $("tela-inicial");
  var telaAnalise = $("tela-analise");
  var btnIniciar = $("btn-iniciar");
  var btnVoltar = $("btn-voltar-inicio");

  var form = $("form-analise");
  var btnAnalisar = $("btn-analisar");
  var btnLimpar = $("btn-limpar");
  var btnTentarNovamente = $("btn-tentar-novamente");

  var areaResultado = $("resultado");
  var elCarregando = $("estado-carregando");
  var elErro = $("estado-erro");
  var elErroMensagem = $("erro-mensagem");
  var elSaida = $("saida");
  var elSaidaMeta = $("saida-meta");

  var formAcompanhamento = $("form-acompanhamento");
  var campoPergunta = $("pergunta");
  var btnPerguntar = $("btn-perguntar");
  var elErroTitulo = $("erro-titulo");
  var TITULO_ERRO_PADRAO = elErroTitulo.textContent;

  var listaHistorico = $("historico");
  var historicoVazio = $("historico-vazio");
  var btnLimparHistorico = $("btn-limpar-historico");

  var CAMPOS_OBRIGATORIOS = [
    { id: "contexto", rotulo: "Descreva o contexto da situação para que a análise tenha base." },
    { id: "objetivo", rotulo: "Informe o objetivo da decisão em uma frase." },
    { id: "dados", rotulo: "Liste os dados disponíveis. Sem eles, a análise seria inventada." }
  ];

  var historico = carregarHistorico();
  var idAtual = null;
  var pedidoEmAndamento = 0;
  var ultimaTentativa = null; // o que o botão "Tentar novamente" deve repetir

  /* ---------------------------------------------------------
     Navegação entre telas
     --------------------------------------------------------- */
  function mostrarTela(nome) {
    var inicial = nome === "inicial";
    telaInicial.hidden = !inicial;
    telaAnalise.hidden = inicial;
    btnVoltar.hidden = inicial;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  btnIniciar.addEventListener("click", function () {
    mostrarTela("analise");
    $("contexto").focus();
  });

  btnVoltar.addEventListener("click", function () { mostrarTela("inicial"); });

  /* ---------------------------------------------------------
     Validação
     --------------------------------------------------------- */
  function marcarErroCampo(id, mensagem) {
    var campo = $(id);
    var caixa = campo.closest(".campo");
    var elMsg = $("erro-" + id);
    if (mensagem) {
      caixa.classList.add("campo--invalido");
      campo.setAttribute("aria-invalid", "true");
      elMsg.textContent = mensagem;
      elMsg.hidden = false;
    } else {
      caixa.classList.remove("campo--invalido");
      campo.removeAttribute("aria-invalid");
      elMsg.textContent = "";
      elMsg.hidden = true;
    }
  }

  function validar() {
    var primeiroInvalido = null;
    CAMPOS_OBRIGATORIOS.forEach(function (campo) {
      var vazio = $(campo.id).value.trim() === "";
      marcarErroCampo(campo.id, vazio ? campo.rotulo : null);
      if (vazio && !primeiroInvalido) { primeiroInvalido = campo.id; }
    });
    if (primeiroInvalido) { $(primeiroInvalido).focus(); return false; }
    return true;
  }

  /* ---------------------------------------------------------
     Geração da análise (backend + Groq)
     --------------------------------------------------------- */
  function gerarAnalise(pedido) {
    return fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(pedido)
    }).then(function (resposta) {
      return resposta.json().catch(function () { return {}; }).then(function (corpo) {
        if (!resposta.ok) {
          // Preferimos a mensagem do servidor; o mapa por status é a garantia.
          throw new Error(corpo.erro || MENSAGENS_ERRO[resposta.status] || MENSAGENS_ERRO.generico);
        }
        if (corpo && corpo.recusa) { return { recusa: corpo.recusa }; }
        if (!corpo || !corpo.resposta) { throw new Error(MENSAGENS_ERRO.generico); }
        return { resposta: corpo.resposta };
      });
    }, function () {
      // A requisição nem chegou ao servidor.
      throw new Error(MENSAGENS_ERRO.rede);
    });
  }

  /* Últimos MAX_TURNOS turnos da mesma conversa, do mais antigo ao mais recente.
     Só entra o que está no histórico desta sessão do navegador. */
  function turnosDoContexto(conversaId) {
    return historico
      .filter(function (a) { return a.conversaId === conversaId; })
      .slice(0, MAX_TURNOS)
      .reverse()
      .map(function (a) { return { pergunta: a.pergunta || "", resposta: a.resposta }; });
  }

  function lerFormulario() {
    return {
      contexto: $("contexto").value.trim(),
      objetivo: $("objetivo").value.trim(),
      dados: $("dados").value.trim(),
      restricoes: $("restricoes").value.trim(),
      moeda: $("moeda").value
    };
  }

  function preencherFormulario(entradas) {
    $("contexto").value = entradas.contexto || "";
    $("objetivo").value = entradas.objetivo || "";
    $("dados").value = entradas.dados || "";
    $("restricoes").value = entradas.restricoes || "";
    $("moeda").value = entradas.moeda || "Nenhuma";
    CAMPOS_OBRIGATORIOS.forEach(function (c) { marcarErroCampo(c.id, null); });
  }

  /* ---------------------------------------------------------
     Estados da área de resultado
     --------------------------------------------------------- */
  function definirEstado(estado) {
    elCarregando.hidden = estado !== "carregando";
    elErro.hidden = estado !== "erro";
    elSaida.hidden = estado !== "pronto";
    areaResultado.setAttribute("aria-busy", estado === "carregando" ? "true" : "false");
    btnAnalisar.disabled = estado === "carregando";
    btnAnalisar.textContent = estado === "carregando" ? "Analisando…" : "Analisar";
    btnPerguntar.disabled = estado === "carregando";
    btnPerguntar.textContent = estado === "carregando" ? "Analisando…" : "Perguntar";
  }

  /* Cartão de erro: falha técnica (com nova tentativa) ou recusa educada. */
  function mostrarFalha(mensagem) {
    elErroTitulo.textContent = TITULO_ERRO_PADRAO;
    elErroMensagem.textContent = mensagem;
    btnTentarNovamente.hidden = false;
    definirEstado("erro");
    elErro.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function mostrarRecusa(mensagem) {
    elErroTitulo.textContent = "Fora do escopo deste consultor";
    elErroMensagem.textContent = mensagem;
    btnTentarNovamente.hidden = true; // repetir o mesmo pedido traria a mesma recusa
    definirEstado("erro");
    elErro.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  /* ---------------------------------------------------------
     Renderização dos cartões
     --------------------------------------------------------- */
  function renderizar(analise) {
    var resposta = analise.resposta || {};

    elSaidaMeta.textContent =
      (analise.pergunta ? "Acompanhamento: “" + analise.pergunta + "” · " : "") +
      "Gerado em " + formatarDataHora(analise.criadoEm) +
      " · Moeda de referência: " + (analise.entradas.moeda || "Nenhuma");

    SECOES.forEach(function (secao) {
      var alvo = $(secao.bloco);
      limpar(alvo);
      renderizarTexto(alvo, resposta[secao.chave] || "Seção não informada nesta resposta.");
    });
  }

  /* ---------------------------------------------------------
     Histórico da sessão
     --------------------------------------------------------- */
  function carregarHistorico() {
    try {
      var bruto = window.sessionStorage.getItem(CHAVE_HISTORICO);
      var lista = bruto ? JSON.parse(bruto) : [];
      return Array.isArray(lista) ? lista : [];
    } catch (e) {
      return []; // navegação privativa ou armazenamento bloqueado: histórico só em memória
    }
  }

  function salvarHistorico() {
    try {
      window.sessionStorage.setItem(CHAVE_HISTORICO, JSON.stringify(historico));
    } catch (e) { /* sem persistência; o histórico continua válido nesta página */ }
  }

  function formatarDataHora(iso) {
    var data = new Date(iso);
    if (isNaN(data.getTime())) { return "data indisponível"; }
    return data.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) +
           " às " + data.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  }

  function resumir(texto) {
    var base = String(texto || "Análise sem título").replace(/\s+/g, " ").trim();
    return base.length > 90 ? base.slice(0, 90).trim() + "…" : base;
  }

  function analisePorId(id) {
    return historico.filter(function (a) { return a.id === id; })[0] || null;
  }

  function renderizarHistorico() {
    limpar(listaHistorico);
    historicoVazio.hidden = historico.length > 0;
    btnLimparHistorico.hidden = historico.length === 0;

    historico.forEach(function (analise) {
      var li = document.createElement("li");
      var botao = criar("button", "historico__item");
      botao.type = "button";
      botao.appendChild(criar("span", "historico__titulo", analise.titulo));
      botao.appendChild(criar("span", "historico__data", formatarDataHora(analise.criadoEm)));
      if (analise.id === idAtual) { botao.setAttribute("aria-current", "true"); }
      botao.addEventListener("click", function () { reabrir(analise.id); });
      li.appendChild(botao);
      listaHistorico.appendChild(li);
    });
  }

  function registrarNoHistorico(analise) {
    historico.unshift(analise);
    if (historico.length > LIMITE_HISTORICO) { historico.length = LIMITE_HISTORICO; }
    idAtual = analise.id;
    salvarHistorico();
    renderizarHistorico();
  }

  function reabrir(id) {
    var analise = analisePorId(id);
    if (!analise) { return; }
    pedidoEmAndamento += 1; // cancela uma análise ainda em curso
    ultimaTentativa = null;
    idAtual = id;
    preencherFormulario(analise.entradas);
    campoPergunta.value = "";
    marcarErroCampo("pergunta", null);
    renderizar(analise);
    definirEstado("pronto");
    renderizarHistorico();
    elSaida.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  btnLimparHistorico.addEventListener("click", function () {
    historico = [];
    idAtual = null;
    salvarHistorico();
    renderizarHistorico();
  });

  /* ---------------------------------------------------------
     Fluxo principal
     --------------------------------------------------------- */
  function novoId(prefixo) {
    return prefixo + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
  }

  /* Executa uma análise ou uma pergunta de acompanhamento.
     `origem` traz as entradas do caso, a pergunta (quando houver) e a conversa
     à qual o resultado pertence. */
  function executar(origem) {
    var pedido = ++pedidoEmAndamento;
    ultimaTentativa = function () { executar(origem); };

    definirEstado("carregando");
    elCarregando.scrollIntoView({ behavior: "smooth", block: "center" });

    gerarAnalise({
      contexto: origem.entradas.contexto,
      objetivo: origem.entradas.objetivo,
      dados: origem.entradas.dados,
      restricoes: origem.entradas.restricoes,
      moeda: origem.entradas.moeda,
      pergunta: origem.pergunta || "",
      turnos: origem.pergunta ? turnosDoContexto(origem.conversaId) : []
    }).then(function (resultado) {
      if (pedido !== pedidoEmAndamento) { return; }

      if (resultado.recusa) {
        mostrarRecusa(resultado.recusa);
        return;
      }

      var analise = {
        id: novoId("an"),
        conversaId: origem.conversaId,
        criadoEm: new Date().toISOString(),
        titulo: origem.pergunta
          ? "Acompanhamento: " + resumir(origem.pergunta)
          : resumir(origem.entradas.objetivo || origem.entradas.contexto),
        entradas: origem.entradas,
        pergunta: origem.pergunta || "",
        resposta: resultado.resposta
      };

      renderizar(analise);
      definirEstado("pronto");
      registrarNoHistorico(analise);
      campoPergunta.value = "";
      marcarErroCampo("pergunta", null);
      elSaida.scrollIntoView({ behavior: "smooth", block: "start" });
    }).catch(function (erro) {
      if (pedido !== pedidoEmAndamento) { return; }
      mostrarFalha((erro && erro.message) || MENSAGENS_ERRO.generico);
    });
  }

  function analisar() {
    if (!validar()) { return; }
    var entradas = lerFormulario();
    executar({ entradas: entradas, pergunta: "", conversaId: novoId("cv") });
  }

  /* A pergunta de acompanhamento continua a conversa da análise exibida. */
  function perguntar() {
    var pergunta = campoPergunta.value.trim();
    var atual = analisePorId(idAtual);

    if (!pergunta) {
      marcarErroCampo("pergunta", "Escreva a pergunta de acompanhamento.");
      campoPergunta.focus();
      return;
    }
    if (!atual) {
      marcarErroCampo("pergunta", "Faça uma análise antes de perguntar.");
      return;
    }

    marcarErroCampo("pergunta", null);
    executar({ entradas: atual.entradas, pergunta: pergunta, conversaId: atual.conversaId });
  }

  form.addEventListener("submit", function (evento) {
    evento.preventDefault();
    analisar();
  });

  formAcompanhamento.addEventListener("submit", function (evento) {
    evento.preventDefault();
    perguntar();
  });

  btnTentarNovamente.addEventListener("click", function () {
    if (ultimaTentativa) { ultimaTentativa(); }
  });

  campoPergunta.addEventListener("input", function () {
    if (campoPergunta.value.trim() !== "") { marcarErroCampo("pergunta", null); }
  });

  btnLimpar.addEventListener("click", function () {
    pedidoEmAndamento += 1;
    form.reset();
    CAMPOS_OBRIGATORIOS.forEach(function (c) { marcarErroCampo(c.id, null); });
    idAtual = null;
    ultimaTentativa = null;
    campoPergunta.value = "";
    marcarErroCampo("pergunta", null);
    definirEstado("inicial");
    renderizarHistorico();
    $("contexto").focus();
  });

  CAMPOS_OBRIGATORIOS.forEach(function (campo) {
    $(campo.id).addEventListener("input", function () {
      if ($(campo.id).value.trim() !== "") { marcarErroCampo(campo.id, null); }
    });
  });

  definirEstado("inicial");
  renderizarHistorico();
})();
