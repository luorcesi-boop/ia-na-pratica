# Consultor Inteligente de Decisão

Aplicação web responsiva, em português do Brasil, que transforma o método
"Analisar uma decisão de negócio" em uma experiência guiada: um formulário
estruturado e um resultado organizado em cartões — não uma caixa de chat.

> **Versão de validação de fluxo.** Não há backend nem provedor de IA conectado.
> O resultado vem de uma resposta simulada fixa (mock), sempre rotulada como
> "Exemplo simulado", para validar a experiência antes de ligar o modelo.

## Como executar

Não há build nem dependências. Basta abrir `index.html` no navegador, ou servir
a pasta:

```bash
npx http-server -p 8080 .
# depois acesse http://localhost:8080
```

## Estrutura

```
index.html          telas, formulário e cartões de resultado
assets/styles.css   estilos (verde-escuro #306927 sobre fundo claro, mobile-first)
assets/app.js       navegação, validação, mock, estados e histórico da sessão
```

## Telas

1. **Tela inicial** — o que o app faz e para quem (três linhas), a seção
   "O que este consultor NÃO faz" e o botão *Iniciar análise*.
2. **Tela de análise** — formulário com Contexto da situação, Objetivo da
   decisão, Dados disponíveis, Restrições e Moeda de referência
   (Nenhuma / USD / EUR).
3. **Resultado** — logo abaixo do formulário, em cartões nesta ordem:
   Diagnóstico; Dados faltantes e suposições; Alternativas; Recomendação;
   Riscos; Próximos passos.
4. **Histórico da sessão** — painel lateral com as últimas análises
   (título + data/hora); clicar reabre a análise com os campos preenchidos.

## Comportamento

- Estado de carregamento enquanto o resultado é gerado.
- Mensagem de erro amigável com botão *Tentar novamente*; os dados digitados
  são preservados.
- Campos obrigatórios (contexto, objetivo, dados) validados com mensagem por campo.
- Histórico guardado em `sessionStorage` (até 10 análises), com queda para
  memória quando o armazenamento está bloqueado.

Para exercitar o estado de erro, execute no console do navegador:

```js
consultorDecisao.simularErro = true;
```

## Método aplicado (habilidade)

**Analisar uma decisão de negócio** — ajudar um gestor a estruturar uma decisão
comparando alternativas com base apenas nos dados fornecidos:

1. Reformular o problema de decisão em uma frase.
2. Identificar dados ausentes e declarar suposições.
3. Propor 2 ou 3 alternativas viáveis.
4. Avaliar cada alternativa contra objetivo e restrições, com prós e contras.
5. Indicar uma alternativa e justificar.
6. Listar próximos passos e o que deve ser validado por uma pessoa.

Regras seguidas pelo texto exibido: não inventar dados, declarar suposições, não
dar aconselhamento jurídico, médico ou financeiro individualizado, sinalizar
quando a decisão exigir aprovação humana e responder sempre em português.

**Limites:** não substitui análise financeira formal, parecer jurídico ou compliance.

## Próximo passo: conectar o modelo

Todo o mock está isolado em `assets/app.js`:

- `RESPOSTA_EXEMPLO` — o conteúdo fixo exibido hoje.
- `gerarAnalise()` — a função a ser substituída pela chamada real; ela recebe as
  entradas do formulário e devolve uma `Promise` com um objeto no mesmo formato.

Mantendo esse formato de retorno, a renderização, os estados e o histórico
continuam funcionando sem alteração. Ao conectar o modelo, remova também o selo
"Exemplo simulado" e o aviso de exemplo em `index.html`.
