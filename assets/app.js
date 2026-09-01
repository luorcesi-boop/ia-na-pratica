/* =========================================================
   Consultor Inteligente de Decisão
   Versão de validação de fluxo: sem backend e sem provedor de IA.
   O resultado vem de um mock fixo, sempre rotulado como exemplo.
   ========================================================= */
(function () {
  "use strict";

  var CHAVE_HISTORICO = "consultor-decisao:historico";
  var LIMITE_HISTORICO = 10;
  var ATRASO_SIMULADO = 1100; // ms, apenas para exercitar o estado de carregamento

  /* ---------------------------------------------------------
     Resposta simulada (fixa). Segue a saída do método:
     Diagnóstico; Dados faltantes e suposições; Alternativas;
     Recomendação; Riscos; Próximos passos.
     --------------------------------------------------------- */
  var RESPOSTA_EXEMPLO = {
    diagnostico: {
      frase: "Decidir qual caminho adotar para atingir o objetivo declarado dentro das restrições informadas, " +
             "sabendo que parte dos dados necessários ainda não está disponível.",
      paragrafos: [
        "O problema tem uma escolha central (seguir como está, ajustar internamente ou contratar apoio externo) " +
        "e um prazo que limita quanto se pode experimentar antes de decidir.",
        "As restrições informadas atuam como filtro: qualquer alternativa que as viole está fora, mesmo que " +
        "pareça melhor no resultado final."
      ]
    },

    faltantes: [
      "Custo unitário atual e custo projetado de cada alternativa, na mesma base de comparação.",
      "Prazo real de implantação de cada opção, incluindo contratação, treinamento e ajuste.",
      "Capacidade ociosa da equipe atual e efeito de realocar pessoas para o novo esforço.",
      "Critério de sucesso quantitativo e o horizonte em que ele será medido.",
      "Custo de reverter a decisão caso o resultado fique abaixo do esperado."
    ],
    suposicoes: [
      "Supõe-se que os dados informados estão corretos e atualizados; nada foi complementado por fontes externas.",
      "Supõe-se que as restrições declaradas são rígidas e não negociáveis no prazo da decisão.",
      "Supõe-se que a equipe atual permanece disponível durante o período de implantação.",
      "Supõe-se que não há impedimento contratual ou regulatório conhecido para nenhuma das alternativas."
    ],

    alternativas: [
      {
        nome: "Alternativa A — Manter o cenário atual com ajustes pontuais",
        resumo: "Preserva a operação como está e corrige apenas os gargalos mais visíveis, sem novo investimento relevante.",
        avaliacao: "Atende bem às restrições de custo e prazo, mas avança pouco em relação ao objetivo declarado.",
        pros: [
          "Menor custo imediato e nenhuma dependência de terceiros.",
          "Implantação rápida, com a equipe que já conhece o processo.",
          "Fácil de reverter se o resultado não aparecer."
        ],
        contras: [
          "Tende a resolver sintomas, não a causa do problema.",
          "Se o volume crescer, o gargalo volta em pouco tempo.",
          "Ganho provável abaixo do objetivo declarado."
        ]
      },
      {
        nome: "Alternativa B — Reorganizar internamente com meta e prazo definidos",
        resumo: "Redesenha o processo e realoca a equipe existente, com metas medidas em ciclos curtos.",
        avaliacao: "Equilibra custo e efeito: exige esforço de gestão, mas mantém o controle dentro de casa.",
        pros: [
          "Ataca a causa do problema sem aumentar o custo fixo.",
          "Mantém o conhecimento e o controle dentro da empresa.",
          "Permite medir o resultado em ciclos curtos e corrigir a rota."
        ],
        contras: [
          "Consome tempo de gestão e atenção da liderança.",
          "Resultado depende da adesão da equipe à nova rotina.",
          "Ganho aparece de forma gradual, não imediata."
        ]
      },
      {
        nome: "Alternativa C — Contratar apoio externo ou ferramenta especializada",
        resumo: "Transfere parte da execução para um fornecedor ou ferramenta, acelerando o efeito esperado.",
        avaliacao: "É a opção mais rápida em efeito, porém a que mais pressiona o orçamento e cria dependência.",
        pros: [
          "Efeito mais rápido e menor esforço interno de execução.",
          "Traz prática já testada em outros contextos.",
          "Libera a equipe atual para as atividades de maior valor."
        ],
        contras: [
          "Maior custo recorrente e pressão direta sobre a restrição orçamentária.",
          "Cria dependência de terceiros e custo de saída.",
          "Exige avaliação contratual e de compliance antes de assinar."
        ]
      }
    ],

    recomendacao: {
      escolha: "Alternativa B — Reorganizar internamente com meta e prazo definidos",
      justificativa: [
        "É a única que ataca a causa do problema sem violar as restrições de custo informadas.",
        "Produz evidência em ciclos curtos: se em um ciclo a meta não avançar, a Alternativa C passa a ter base concreta para ser reconsiderada.",
        "Mantém a decisão reversível — o custo de voltar atrás é baixo comparado ao de um contrato externo."
      ],
      condicao: "A recomendação vale enquanto as suposições acima se sustentarem. Se o custo real da " +
                "Alternativa C ficar dentro da restrição orçamentária, a comparação precisa ser refeita."
    },

    riscos: [
      { titulo: "Dados incompletos", texto: "As lacunas listadas podem inverter a comparação quando forem preenchidas com números reais." },
      { titulo: "Execução interna", texto: "A reorganização depende de disciplina de acompanhamento; sem responsável nomeado, tende a se dissolver na rotina." },
      { titulo: "Prazo", texto: "O ganho é gradual. Se houver pressão por resultado imediato, a alternativa recomendada pode ser julgada como fracasso cedo demais." },
      { titulo: "Restrição subestimada", texto: "Se alguma restrição informada for mais flexível do que se supôs, uma alternativa descartada pode voltar a ser viável." },
      { titulo: "Escopo desta análise", texto: "Nenhum aspecto jurídico, fiscal, contábil ou de compliance foi avaliado aqui." }
    ],

    proximosPassos: [
      "Levantar os dados faltantes listados no item 2, com responsável e prazo para cada um.",
      "Definir o critério de sucesso em número e o horizonte de medição antes de iniciar.",
      "Nomear um responsável pela execução e um ciclo fixo de revisão.",
      "Pedir uma proposta formal referente à Alternativa C, para ter o custo real como parâmetro de comparação.",
      "Refazer a comparação assim que os dados faltantes estiverem disponíveis."
    ],
    validarComPessoa: [
      "Confirmação, por quem responde pelo orçamento, de que as restrições informadas estão corretas.",
      "Revisão jurídica e de compliance de qualquer contrato antes de assinatura.",
      "Aprovação formal da liderança responsável antes de comprometer recursos ou equipe."
    ]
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
     Geração da análise (mock)
     --------------------------------------------------------- */
  function gerarAnalise() {
    return new Promise(function (resolve, reject) {
      window.setTimeout(function () {
        // Ponto de troca pelo provedor de IA na próxima versão.
        if (api.simularErro) {
          reject(new Error("Falha simulada na geração da análise."));
          return;
        }
        resolve(RESPOSTA_EXEMPLO);
      }, ATRASO_SIMULADO);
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
    var r = analise.resposta;

    elSaidaMeta.textContent =
      "Gerado em " + formatarDataHora(analise.criadoEm) +
      " · Moeda de referência: " + (analise.entradas.moeda || "Nenhuma");

    // 1. Diagnóstico
    var alvo = $("bloco-diagnostico");
    limpar(alvo);
    var frase = criar("p");
    frase.appendChild(criar("strong", null, "Problema de decisão: "));
    frase.appendChild(document.createTextNode(r.diagnostico.frase));
    alvo.appendChild(frase);
    r.diagnostico.paragrafos.forEach(function (t) { alvo.appendChild(criar("p", null, t)); });

    // 2. Dados faltantes e suposições
    alvo = $("bloco-suposicoes");
    limpar(alvo);
    alvo.appendChild(criar("p", null, "Dados que faltam para uma comparação completa:"));
    alvo.appendChild(listaDe(r.faltantes));
    alvo.appendChild(criar("p", null, "Suposições assumidas para seguir mesmo assim:"));
    alvo.appendChild(listaDe(r.suposicoes));
    alvo.appendChild(criar("span", "marcador-humano",
      "Nenhum dado foi inventado. Cada suposição acima precisa ser confirmada por uma pessoa antes de virar base de decisão."));

    // 3. Alternativas
    alvo = $("bloco-alternativas");
    limpar(alvo);
    r.alternativas.forEach(function (alt) {
      var bloco = criar("div", "alternativa");
      if (alt.nome === r.recomendacao.escolha) {
        bloco.appendChild(criar("span", "alternativa__rotulo", "Recomendada"));
      }
      bloco.appendChild(criar("h4", null, alt.nome));
      bloco.appendChild(criar("p", null, alt.resumo));
      bloco.appendChild(criar("p", null, "Frente ao objetivo e às restrições: " + alt.avaliacao));

      var grade = criar("div", "pro-contra");
      var colunaPros = criar("div");
      colunaPros.appendChild(criar("h5", null, "Prós"));
      colunaPros.appendChild(listaDe(alt.pros));
      var colunaContras = criar("div");
      colunaContras.appendChild(criar("h5", null, "Contras"));
      colunaContras.appendChild(listaDe(alt.contras));
      grade.appendChild(colunaPros);
      grade.appendChild(colunaContras);
      bloco.appendChild(grade);

      alvo.appendChild(bloco);
    });

    // 4. Recomendação
    alvo = $("bloco-recomendacao");
    limpar(alvo);
    var escolha = criar("p");
    escolha.appendChild(criar("strong", null, r.recomendacao.escolha));
    alvo.appendChild(escolha);
    alvo.appendChild(criar("p", null, "Por quê:"));
    alvo.appendChild(listaDe(r.recomendacao.justificativa));
    alvo.appendChild(criar("p", null, r.recomendacao.condicao));
    alvo.appendChild(criar("span", "marcador-humano",
      "Esta decisão exige aprovação humana: a recomendação é um ponto de partida estruturado, não uma autorização."));

    // 5. Riscos
    alvo = $("bloco-riscos");
    limpar(alvo);
    var ulRiscos = criar("ul");
    r.riscos.forEach(function (risco) {
      var li = criar("li");
      li.appendChild(criar("strong", null, risco.titulo + ": "));
      li.appendChild(document.createTextNode(risco.texto));
      ulRiscos.appendChild(li);
    });
    alvo.appendChild(ulRiscos);

    // 6. Próximos passos
    alvo = $("bloco-proximos");
    limpar(alvo);
    var ol = criar("ol");
    r.proximosPassos.forEach(function (passo) { ol.appendChild(criar("li", null, passo)); });
    alvo.appendChild(ol);
    alvo.appendChild(criar("p", null, "O que deve ser validado por uma pessoa:"));
    alvo.appendChild(listaDe(r.validarComPessoa));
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

    gerarAnalise().then(function (resposta) {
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
    }).catch(function () {
      if (pedido !== pedidoEmAndamento) { return; }
      elErroMensagem.textContent =
        "Não conseguimos gerar a análise agora. Seus dados continuam preenchidos no formulário — " +
        "tente novamente em alguns instantes.";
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

  /* ---------------------------------------------------------
     Ponto de extensão para testar o estado de erro:
     no console, execute  consultorDecisao.simularErro = true
     --------------------------------------------------------- */
  var api = { simularErro: false };
  window.consultorDecisao = api;

  definirEstado("inicial");
  renderizarHistorico();
})();
