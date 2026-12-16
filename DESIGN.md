# DESIGN — Sistema de Gestão Escolar

> **Fonte única de referência para o design visual e a experiência do utilizador.**
> Baseia-se em [PRD.md](PRD.md) e descreve o sistema **tal como está implementado** em `web/src/` (Bootstrap 5.3 + `web/src/estilos.css`), mais as regras a seguir em ecrãs novos.
> Legenda: 🔶 decisão que precisa de aprovação do autor

---

## 1. Direcção visual e princípios

**Uma ferramenta de trabalho de secretaria e sala de aula, não um produto de marketing.** Sóbria, legível, rápida em telemóveis modestos e ligações fracas.

| Princípio | Na prática |
|---|---|
| **Tarefa primeiro** | Cada ecrã responde a uma tarefa (lançar notas, matricular, receber um pagamento). O botão principal é óbvio; o resto é secundário. |
| **Dados densos mas legíveis** | Tabelas compactas (`table-sm`), números alinhados à direita, negativas a vermelho e negrito. |
| **Português de Angola** | Vírgula decimal, datas dd/mm/aaaa, Kwanzas com 2 casas, termos da escola (MAC, NPP, NPT, MT, MFD, CF, pauta, director de turma). |
| **O servidor decide** | O ecrã nunca mostra uma média "oficial" calculada no browser; previsões aparecem como tal. |
| **Leve** | Bootstrap sem tema extra, sem fontes externas, sem ícones em imagem, ecrãs carregados a pedido. |
| **Acessível por omissão** | Rótulos em todos os campos, foco visível, contraste AA, navegação por teclado. |

**Evitar:** gradientes, ilustrações, cartões "hero", animações decorativas, ícones sem texto, dashboards cheios de gráficos sem pergunta concreta, cores novas fora da paleta.

---

## 2. Cores

Paleta do **Bootstrap 5.3** com o verde como cor primária (definido em `estilos.css`). Tema claro e escuro automáticos (`prefers-color-scheme`, aplicado em `index.html` via `data-bs-theme`).

| Função | Variável / classe | Claro | Escuro | Uso |
|---|---|---|---|---|
| Primária | `--bs-primary`, `.btn-primary`, `.bg-success` (barra) | `#198754` | `#198754` | Acção principal, barra de navegação |
| Primária (hover/activo) | — | `#157347` / `#146c43` | — | Estados dos botões |
| Ligações | `--bs-link-color` | `#157347` | `#75b798` | Ligações no texto |
| Fundo da página | `--bs-tertiary-bg` | cinza muito claro | cinza escuro | `body` |
| Superfície | `.card` + `.shadow-sm` | branco | `--bs-body-bg` | Agrupar conteúdo |
| Texto secundário | `.text-body-secondary` | — | — | Ajudas, legendas, estados vazios |
| Perigo / negativa | `--bs-danger`, `.negativa` | vermelho Bootstrap | — | Erros, notas negativas, anular |
| Aviso | `.text-bg-warning` | amarelo | — | Etiqueta "chave" (disciplina nuclear), avisos |
| Foco | `:focus-visible` | `#ffc107` (3 px) | igual | Navegação por teclado |

Regras:
- O verde `#198754` tem contraste 4,5:1 sobre branco: **não usar tons mais claros para texto**.
- O vermelho é reservado a **erro, negativa e acções destrutivas** (anular). Não usar para decoração.
- O estado nunca é transmitido **só** pela cor: uma negativa é vermelha **e** a negrito; uma etiqueta tem texto.

---

## 3. Tipografia

- **Fonte do sistema** (pilha do Bootstrap): sem descargas, boa leitura em Android e Windows.
- Hierarquia fixa:

| Elemento | Classe | Uso |
|---|---|---|
| Título do ecrã | `<h1 class="h4">` | Um por ecrã |
| Título de secção ou cartão | `<h2 class="h6">` ou `.card-header` | Agrupar |
| Texto corrente | base (16 px) | Formulários, listas |
| Texto auxiliar | `.small` + `.text-body-secondary` | Ajudas, metadados, rodapé |
| Números em tabelas | `.text-end` | Notas, valores, totais |

- Números de notas com **1 casa decimal** (MT) ou inteiros (nota final); dinheiro com 2 casas e separador de milhares (`util/formatar.js`).

---

## 4. Espaçamento e organização dos layouts

- Escala do Bootstrap (`1` = 4 px … `3` = 16 px). Valores usados: `gap-2`, `g-2`, `mb-2`/`mb-3`, `mt-2`/`mt-3`, `p-4` nos estados vazios.
- **Contentor:** `container-lg py-3 px-3` (largura máxima ~960 px em ecrãs grandes; texto não se estica).
- **Grelha:** formulários com `row g-2` e colunas `col-6 col-md-3` / `col-md-4`; em telemóvel os campos ficam a 2 por linha ou a toda a largura.
- **Cartões:** `card shadow-sm` com `card-header` (título + botão secundário à direita) e `card-body` ou `list-group-flush`.
- **Ecrãs com duas zonas** (ex.: Turma): `row` com `col-lg-7` (conteúdo principal) + `col-lg-5` (painéis laterais); empilham em < 992 px.

---

## 5. Componentes reutilizáveis

### Componentes Vue existentes (`web/src/components/`)

| Componente | Para quê | Regra |
|---|---|---|
| `EstadoPedido` | Estados de um pedido: a carregar (spinner + "A carregar…"), erro (alerta + "Tentar de novo"), vazio (caixa com texto) e conteúdo (slot) | **Obrigatório** em todos os ecrãs que carregam dados |
| `MensagemAccao` | Resultado de uma acção: erro da API com detalhes por campo, ou sucesso | **Obrigatório** em todos os formulários que gravam |
| `GrelhaHorario` | Grelha dias × tempos | Horário da turma, do professor e do portal |
| `AvisosPortal` | Lista de avisos com "marcar como lido" | Portal |
| `DocumentosAluno`, `FinancasAluno`, `HistoricoAluno` | Secções da ficha do aluno | Ficha do aluno |

### Composables (`web/src/composables/usePedido.js`)
- `usePedido(fn, { inicial, imediato })` → `{ dados, carregando, erro, executar }` para leituras.
- `useAccao()` → `{ ocupado, erro, sucesso, correr(fn, mensagem) }` para gravações.

### Padrões Bootstrap
| Padrão | Classes |
|---|---|
| Botão principal | `btn btn-primary` (um por formulário) |
| Botão secundário | `btn btn-outline-secondary` / `btn-outline-primary` |
| Botão destrutivo | `btn btn-outline-danger` + confirmação + motivo |
| Botões em cartões e tabelas | `btn-sm` |
| Etiquetas | `badge text-bg-*` (ex.: "chave", estado "activa", "ANULADO") |
| Listas de itens | `list-group list-group-flush` |
| Tabelas | `table table-sm` dentro de `table-responsive` |

🔶 **Regra para ecrãs novos:** antes de criar um componente, procurar um padrão igual noutro ecrã. Um componente novo só se justifica se for usado em **dois ou mais ecrãs**.

---

## 6. Navegação e formulários

### Navegação
- Barra verde (`navbar bg-success`, tema escuro) com o menu **conforme o perfil** (`App.vue`), o nome e o perfil do utilizador, "Palavra-passe" e "Sair". Recolhe em < 992 px.
- Ligação "Saltar para o conteúdo" antes da barra.
- Rotas com `hash history` (funciona no GitHub Pages sem 404 ao recarregar).
- A guarda de rotas só esconde ecrãs inúteis para o perfil; **não é segurança**.
- Rodapé com a política de privacidade (não aparece na impressão).

### Formulários
- Rótulo visível (`form-label`) em **todos** os campos, ligado por `for`/`id`; em grelhas, rótulo acessível por célula (ex.: "MAC de Graça Lukeny").
- Campos obrigatórios com `required`; validação de conveniência no browser, validação real na API (Zod).
- Erros da API mostrados por `MensagemAccao`, com o nome do campo.
- Notas: aceitar "12,5" e "12.5"; células fora da escala ficam a vermelho e o botão Gravar fica desactivado.
- Acções irreversíveis (anular matrícula, pagamento, falta vermelha; corrigir nota publicada) pedem **motivo** (mín. 3 caracteres) e mostram claramente o efeito.
- Palavras-passe provisórias aparecem **uma única vez**, com aviso para as anotar.

---

## 7. Estados de carregamento, ausência de dados e erro

| Estado | Apresentação | Texto |
|---|---|---|
| A carregar | Spinner pequeno + texto, `role="status"` | "A carregar…" |
| Erro de leitura | `alert-danger` + botão "Tentar de novo" | Mensagem da API |
| Vazio | Caixa com borda, centrada, texto secundário | Explica o que falta e, se possível, o próximo passo ("A classe ainda não tem plano curricular.") |
| A gravar | Botão desactivado (`:disabled="accao.ocupado"`) | — |
| Sucesso | `alert-success` curto, `role="status"` | "Atribuições gravadas." |
| Erro de gravação | `alert-danger` com lista de campos | Mensagem + detalhes |
| Sem rede | `ErroApi` com estado 0 e código `SEM_LIGACAO` | "Sem ligação ao servidor. Verifique a internet e tente de novo." |
| Arranque a frio | Igual a "a carregar" | 🔶 Ponderar texto extra após 5 s: "O servidor está a arrancar, pode demorar até um minuto." |

---

## 8. Interacções, responsivo e acessibilidade

### Interacções e animações
- Só as transições nativas do Bootstrap (recolher o menu). **Sem animações decorativas.**
- Feedback imediato: botões desactivados durante a gravação; mensagens de sucesso curtas.
- Edição "em modo": cartões com botão **Editar** → formulário com **Gravar** / **Cancelar** (padrão do cartão "Professores por disciplina").

### Comportamento responsivo
| Largura | Comportamento |
|---|---|
| ≥ 1400 px | Menu completo com nome do utilizador |
| 992–1399 px | Menu completo; o nome passa para a dica do botão "Sair" |
| < 992 px | Menu recolhido; colunas empilhadas |
| < 576 px (alvo 360 px) | Grelha de notas compacta (`.grelha-notas`: letra 0,875 rem, campos de 3,1 rem) sem deslizar a página |

### Impressão
- Pautas em **A4 horizontal** (`@page`), sem menu nem elementos `.nao-imprimir`; cabeçalho da tabela fixo no ecrã (`.tabela-pauta`).
- Documentos oficiais (pautas, termos, certificados, recibos) são **PDF gerados pela API**, não impressões do ecrã.

### Acessibilidade (WCAG 2.2 AA)
- Contraste ≥ 4,5:1; foco visível amarelo de 3 px; navegação completa por teclado.
- `role="status"` / `role="alert"` nas mensagens; `aria-label` em botões só com ícone (evitar estes botões).
- `lang="pt-AO"` no documento.
- Tabelas com `<th>` e cabeçalhos claros.

---

## 9. Orientações de layout por ecrã

| Ecrã | Layout |
|---|---|
| **Entrar** | Cartão centrado e estreito; email, palavra-passe, botão primário; mensagem genérica de erro. |
| **Trocar palavra-passe** | Igual ao login; explica que é obrigatório no primeiro acesso. |
| **Início** | Atalhos (cartões ou lista) para as tarefas do perfil. |
| **Painel** (DE) | Linha de indicadores (alunos, turmas, professores, taxa de transição) + tabelas por classe e turno. Só números agregados. |
| **Configuração** (DE, CO) | Separadores: ano lectivo, classes, cursos e disciplinas, planos, tempos lectivos, dados da escola. Cada separador: lista + formulário de criação. |
| **Utilizadores** | Formulário "Novo utilizador" em cima; lista filtrável por perfil; acções por linha (repor palavra-passe, desactivar). |
| **Alunos / Ficha** | Pesquisa paginada; ficha com secções em cartões: dados, encarregados, matrículas, histórico, documentos, pagamentos, acesso ao portal. |
| **Matrículas** | Separadores: ficha de aluno novo, importação (colar → pré-visualização com erros → confirmar), lista do ano. |
| **Turmas** | Filtros (ano, classe, turno) + formulário de nova turma + lista. |
| **Turma** | Cabeçalho com designação e botões (Horário, Pautas, Faltas); coluna principal com alunos e disciplinas; coluna lateral com "Professores por disciplina" (editável por DE/CO) e 🔶 "Director de turma" (ver PRD D1). |
| **Notas** | Grelha alunos × (MAC, NPP, NPT, MT prevista); selector de trimestre; Gravar fixo; estado "publicado" visível. |
| **Faltas** | Data + lista de alunos com caixas; falta vermelha com ocorrência; resumo e justificação (DT). |
| **Horário** | `GrelhaHorario`; edição por célula (DE, CO); conflitos explicados com a turma em causa. |
| **Pautas** | Selector trimestral/final; tabela larga com cabeçalho fixo; negativas a vermelho; disciplinas-chave com `*`; botões PDF e CSV. |
| **Pagamentos** | Separadores: receber (procurar aluno → escolher cobranças → forma → recibo), dívidas, resumo do mês, preçário (DE). |
| **Estágios** | Lista por turma da 13.ª; formulário do estágio; notas do estágio e do TFC (CO). |
| **Auditoria** | Filtros (utilizador, entidade, datas) + tabela paginada com antes/depois. |
| **Portal** | Selector do educando; avisos no topo com contador; cartões: notas publicadas, situação, faltas, horário, propinas e recibos. |
| **Escolas** (AP) | Lista com totais; formulário de nova escola; criar director; activar/desactivar. |
