/* =========================================================
   Consultor Inteligente de Decisão
   A análise é gerada pela API da Groq através do backend em
   /api/analisar. A chave da API vive apenas no servidor.
   ========================================================= */
(function () {
  "use strict";

  var CHAVE_HISTORICO = "consultor-decisao:historico:v2";
  var LIMITE_HISTORICO = 10;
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

  function listaDe(itens, classe) {
    var ul = criar("ul", classe || null);
    itens.forEach(function (item) { ul.appendChild(criar("li", null, item)); });
    return ul;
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
  function gerarAnalise(entradas) {
    return fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(entradas)
    }).then(function (resposta) {
      return resposta.json().catch(function () { return {}; }).then(function (corpo) {
        if (!resposta.ok) {
          // Preferimos a mensagem do servidor; o mapa por status é a garantia.
          throw new Error(corpo.erro || MENSAGENS_ERRO[resposta.status] || MENSAGENS_ERRO.generico);
        }
        if (!corpo || !corpo.resposta) { throw new Error(MENSAGENS_ERRO.generico); }
        return corpo.resposta;
      });
    }, function () {
      // A requisição nem chegou ao servidor.
      throw new Error(MENSAGENS_ERRO.rede);
    });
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
  }

  /* ---------------------------------------------------------
     Renderização dos cartões
     --------------------------------------------------------- */
  function renderizar(analise) {
    var resposta = analise.resposta || {};

    elSaidaMeta.textContent =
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

  function tituloDaAnalise(entradas) {
    var base = entradas.objetivo || entradas.contexto || "Análise sem título";
    base = base.replace(/\s+/g, " ").trim();
    return base.length > 90 ? base.slice(0, 90).trim() + "…" : base;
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
    var analise = historico.filter(function (a) { return a.id === id; })[0];
    if (!analise) { return; }
    pedidoEmAndamento += 1; // cancela uma análise ainda em curso
    idAtual = id;
    preencherFormulario(analise.entradas);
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
  function analisar() {
    if (!validar()) { return; }

    var entradas = lerFormulario();
    var pedido = ++pedidoEmAndamento;

    definirEstado("carregando");

    gerarAnalise(entradas).then(function (resposta) {
      if (pedido !== pedidoEmAndamento) { return; }
      var analise = {
        id: "an-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7),
        criadoEm: new Date().toISOString(),
        titulo: tituloDaAnalise(entradas),
        entradas: entradas,
        resposta: resposta
      };
      renderizar(analise);
      definirEstado("pronto");
      registrarNoHistorico(analise);
      elSaida.scrollIntoView({ behavior: "smooth", block: "start" });
    }).catch(function (erro) {
      if (pedido !== pedidoEmAndamento) { return; }
      elErroMensagem.textContent = (erro && erro.message) || MENSAGENS_ERRO.generico;
      definirEstado("erro");
      elErro.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }

  form.addEventListener("submit", function (evento) {
    evento.preventDefault();
    analisar();
  });

  btnTentarNovamente.addEventListener("click", analisar);

  btnLimpar.addEventListener("click", function () {
    pedidoEmAndamento += 1;
    form.reset();
    CAMPOS_OBRIGATORIOS.forEach(function (c) { marcarErroCampo(c.id, null); });
    idAtual = null;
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
