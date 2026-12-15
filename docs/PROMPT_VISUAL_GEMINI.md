Você é um designer de produto sênior especializado em apps financeiros para celular. Quero que você crie o VISUAL COMPLETO de um aplicativo chamado **NEXUS FINANCE**. O app já existe e funciona; preciso de um visual novo, mais bonito, mais simples e mais profissional, mantendo TODAS as funções, campos e regras descritos abaixo. Não invente funções novas nem remova nada.

---

## 1. O que é o app

NEXUS FINANCE (da Nexus Works Digital) é um app web instalável no celular (PWA) para pessoas comuns organizarem o próprio dinheiro em dois blocos:

1. **Empréstimos a pessoas**: quem pegou dinheiro emprestado com o usuário, quanto falta receber, juros, parcelas, atrasos e recebimentos.
2. **Finanças do dia a dia**: o que entra (salário, vendas, serviços…), o que sai (gastos) e quanto sobra, inclusive separado por empresa (empresa, MEI ou trabalho por conta).

Além disso, tem um **Assessor por voz** (botão "Falar"): a pessoa fala do jeito dela ("emprestei 500 pro Lucas, anota aí", "recebi meu salário de 3.500", "quanto sobrou este mês?") e o app entende, pergunta o que faltar, mostra um cartão para conferir e só salva quando ela toca em **Confirmar**.

**Público:** adultos brasileiros, muitos sem intimidade com tecnologia ou finanças: quem empresta dinheiro a conhecidos, pequenos comerciantes, MEI, autônomos. Usam principalmente o **celular Android**.

**Princípios de design (obrigatórios):**
- Simples acima de tudo: linguagem do dia a dia ("Entrou", "Saiu", "Sobrou", "Falta receber"), nada de jargão contábil.
- Uma ação principal clara por tela. Opções avançadas escondidas até a pessoa pedir.
- Números grandes e legíveis; dinheiro sempre em R$ no formato brasileiro (R$ 1.234,56); datas dd/mm/aaaa; meses por extenso ("Dezembro de 2026").
- Cores com significado consistente: **verde = entrou/recebido/positivo**, **laranja = saiu/gasto**, **vermelho = atrasado/negativo**, **azul/ciano = ações e destaque da marca**.
- Mobile-first (390 px), mas também precisa ficar ótimo no computador (1440 px).
- Acessível: contraste AA, áreas de toque ≥ 44 px, não depender só de cor (usar ícone/texto junto).
- Todo o texto em português do Brasil.

---

## 2. Identidade visual atual (ponto de partida — pode evoluir, mas mantenha o espírito)

- Tema **escuro**, azul-marinho profundo, com toque premium/tecnológico.
- Fundo: #071426 · Painéis: #0C1E32 · Bordas: #1C354E · Campos: #08192B
- Destaque/marca: gradiente ciano → azul (#13A9D0 → #1677C4)
- Verde (entradas/recebido): #4FD8A4 · Laranja (saídas): #F08A4B · Vermelho (atraso): #FF9A9F
- Texto principal: #EAF2FC · Texto secundário: #8DA4BD
- Fontes: **Manrope** (títulos/números) e **DM Sans** (textos)
- Ícones: estilo linha (Lucide)
- Logo: quadrado arredondado com "N" em gradiente ciano, ao lado de "NEXUS" e "FINANCE" (este em ciano, espaçado)
- Cantos arredondados (12–16 px), sombras suaves, cartões com borda fina.
- Se quiser, proponha também um **tema claro** como opção (o banco já guarda tema e modo claro/escuro do usuário; temas previstos: ocean_blue, emerald, purple, ruby, graphite, champagne, arctic, silver).

---

## 3. Estrutura e navegação

**Computador:** menu lateral fixo à esquerda (logo no topo; itens: Visão geral, Pessoas, Valores emprestados, Finanças, Relatórios, Configurações; embaixo "Minha conta" com e-mail e botão Sair). Topo de cada tela: rótulo pequeno "PAINEL FINANCEIRO" + título da tela; à direita a data de hoje e o sino de **Vencimentos** com contador vermelho.

**Celular:** menu inferior fixo com 6 itens (Início, Pessoas, Valores, Finanças, Relatórios, Ajustes); topo com título, botão de calendário e sino com contador.

**Botão "Falar" (Assessor):** sempre visível, flutuante no canto inferior direito (no celular, acima do menu inferior, só o ícone de microfone; no computador, microfone + "Falar").

**Avisos (toasts):** mensagens curtas de sucesso/erro no canto ("Pessoa cadastrada com sucesso.", "Pagamento registrado.").

---

## 4. Telas

### 4.1 Login / Cadastro
- Logo grande, "NEXUS FINANCE", frase: "Seu dinheiro organizado. Seus registros sob controle."
- Botão branco **"Continuar com Google"** (principal).
- Divisor "ou com e-mail".
- Campos: E-mail (voce@email.com), Senha (mínimo de 6 caracteres).
- Botão "Entrar na minha conta"; link "Ainda não tem conta? Criar cadastro" (alterna para modo cadastro).
- Rodapé: "Acesso privado e dados protegidos por usuário."
- Estado de erro (ex.: configuração faltando, senha errada) em caixa de alerta.

### 4.2 Visão geral (Início)
- Saudação "Bem-vindo de volta 👋" + "Acompanhe seus valores, recebimentos e despesas em um só lugar." + botão "+ Novo registro" (novo empréstimo).
- **Faixa de alerta vermelha** quando há atrasos: "2 registros em atraso · R$ 350,00 vencidos" com link para ver.
- 4 cartões de números: **Saldo a receber** (pendente dos empréstimos, juros incluídos), **Total recebido** (pagamentos registrados), **Sobrou no mês** (entradas − saídas do mês, com "Entrou R$ X · saiu R$ Y"), **Pessoas cadastradas**.
- Tabela/lista "Últimos valores emprestados" (link "Ver todos").
- "Acesso rápido": Nova pessoa · Valor emprestado · Nova entrada · Nova saída.

### 4.3 Pessoas
- Título "Pessoas" / "Contatos relacionados aos seus registros", botão "+ Nova pessoa", busca "Buscar pessoa...".
- Grade de cartões: avatar com a inicial, nome, telefone (ou "Sem telefone"), "2 registro(s) · deve R$ 1.200,00"; ações editar/excluir.
- Formulário (modal): Nome completo, Telefone (opcional, (00) 00000-0000). Excluir pede confirmação.

### 4.4 Valores emprestados (Empréstimos)
- Título, subtítulo "Principal, juros configurados e saldo pendente", botão "+ Novo registro", busca "Buscar por pessoa ou descrição...".
- Filtros em pílulas: Todos · Pendentes · Atrasados · Quitados.
- **Computador:** tabela com colunas Pessoa · Descrição (com a condição embaixo, ex.: "Juros todo mês · 5% a.m. · Atraso: R$ 10,00 por dia após 3 dia(s) de tolerância" ou "Sem juros · 3x") · Próx. vencimento (ou "Vencido" em vermelho) · Emprestado · Juros/atraso · Recebido (verde) · Pendente · Status · botão "Receber".
- **Celular:** cada empréstimo é um **cartão**: nome + descrição + selo de status; condição; três números (Pendente, Recebido, Próx. venc.); botão "Receber" largo.
- Status (selos coloridos): Em aberto, Parcial, Atrasado 10d (vermelho), Quitado (verde).
- Tocar no empréstimo abre os **Detalhes**.

**Detalhes do empréstimo (modal):** título = descrição; nome da pessoa + selo de status ("Atrasado há 10 dia(s)"); grade com Emprestado, Recebido, Juros gerados, Atraso gerado, Data do empréstimo, Vencimento (ou "3 parcelas"); destaque grande **"Falta receber"** com a condição embaixo; lista de **parcelas** (número, valor, vencimento, situação); **histórico de recebimentos** (data, valor, observação, excluir); botões Receber · Editar · Excluir.

**Novo/editar empréstimo (modal "Registrar valor emprestado"):**
- Pessoa (lista), Descrição (Ex.: Empréstimo pessoal), Valor emprestado (R$), Data do empréstimo.
- **"Como vai ser o pagamento?"** — 4 opções em cartões selecionáveis com título + exemplo:
  1. **Sem juros** — "Vai abatendo do total conforme os pagamentos"
  2. **Juros todo mês** — "Paga os juros do mês; o valor emprestado só diminui se pagar a mais"
  3. **Valor fixo a mais** — "Ex.: emprestei R$ 1.000, recebo R$ 1.200"
  4. **Outro jeito** — "Juros sobre juros, por dia, sobre o valor original…" (abre 3 seletores: Tipo de juros [Simples / Juros sobre juros], Contagem do tempo [Meses completos / Por dia (proporcional)], Calcular os juros [Sobre o valor emprestado / Sobre o que ainda falta pagar])
- Campo da taxa ("Juros por mês (%)" ou "Quanto a mais (%)"), escondido em "Sem juros".
- Parcelas (opcional) — escondido em "Juros todo mês".
- Frase de prévia em destaque, ex.: "R$ 250,00 de juros por mês; os R$ 5.000,00 continuam até serem pagos" / "3x de R$ 400,00 sem juros" / "Total a receber R$ 1.200,00 · 2x de R$ 600,00".
- Interruptor **"Cobrar por atraso"** → escolha "R$ por dia" ou "% por dia", valor, e "Dias de tolerância" (dica: "Quem paga dentro da tolerância não paga atraso").
- Data de vencimento (rótulo muda: "Vencimento da 1ª parcela" / "Data para devolver o valor (opcional)").

**Registrar recebimento (modal):** saldo pendente em destaque; quadro com Condição, Valor emprestado em aberto, Juros em aberto, Atraso em aberto (vermelho), Vencido há X dias, Já recebido; nota "O pagamento quita primeiro o atraso, depois os juros e por último o valor emprestado."; campos Valor recebido (R$) com botão **"Quitar tudo"**, Data do recebimento, Observação (Ex.: Pix, dinheiro...).

### 4.5 Finanças (dinheiro do dia a dia, separado dos empréstimos)
- Cabeçalho: "Finanças" / "Seu dinheiro do dia a dia, separado dos empréstimos"; seletor de período (meses ou "Todo o período"); botões **"Entrada"** (verde) e **"Saída"** (laranja).
- Abas segmentadas: **Resumo · Entradas · Saídas · Empresas**.

**Resumo:**
- 3 cartões grandes: **Entrou** (verde, "+24,4% vs mês anterior", "3 entradas · Dezembro de 2026"), **Saiu** (laranja, variação), **Sobrou** (ou **Faltou** em vermelho quando negativo; "65% do que entrou" / "Você gastou mais do que ganhou").
- Gráfico **"Últimos 6 meses"**: barras lado a lado verde (entradas) e laranja (saídas) por mês, com o valor que sobrou embaixo ("4,3 mil") e o mês (JUL, AGO…); legenda.
- Dois blocos lado a lado: **"De onde veio o dinheiro"** (barras verdes por tipo de entrada, com % e valor) e **"Para onde foi o dinheiro"** (barras laranja por categoria de gasto).
- **"Por empresa"**: uma linha por empresa + "Pessoal": nome, "Faturou R$ X · Custos R$ Y", e à direita o lucro (verde) ou prejuízo (vermelho). Sem empresas: convite "Tem empresa, MEI ou trabalha por conta? Cadastre…" com botão "Cadastrar".

**Entradas / Saídas:** título, total do período, botão "+ Nova entrada/saída", busca "Buscar por descrição, categoria ou empresa...", lista de linhas: descrição, "categoria · empresa (ou Pessoal) · data", valor (+ verde / − laranja), editar/excluir.

**Empresas:** botão "+ Nova empresa"; grade de cartões: nome, selo do tipo (Empresa / MEI / Autônomo / Outro), três números (Faturou verde, Custos laranja, Lucro/Prejuízo), CNPJ se houver; editar/excluir (aviso: "As entradas e saídas dela continuam, mas passam a aparecer como Pessoal").

**Formulário de entrada:** Descrição (Ex.: Salário de dezembro, venda para cliente...), Valor, Data, Tipo de entrada [Salário, Vendas, Serviços, Comissão, Aluguel, Investimentos, Reembolso, Outros], De onde veio [Pessoal ou uma empresa], Observação.
**Formulário de saída:** Descrição (Ex.: Conta de energia), Valor, Data, Categoria [Geral, Moradia, Alimentação, Transporte, Saúde, Contas, Lazer, Outros], De quem é o gasto [Pessoal ou empresa].
**Formulário de empresa:** Nome, Tipo [Empresa, MEI, Autônomo / freelancer, Outro], CNPJ/documento (opcional), Observação.

### 4.6 Relatórios
- Título + "Resumo do período e exportação para planilha (CSV)" + seletor de período.
- Cartões: Emprestado, Recebido, Despesas, Resultado (recebido menos despesas), Vencimentos.
- **Saldo por pessoa** (lista com quanto cada pessoa deve).
- **Despesas por categoria** (barras).
- **Exportar para planilha**: botões "Todos os registros" (empréstimos), "Recebimentos do período" e "Despesas do período".

### 4.7 Configurações
- Linhas de informação: Conta conectada (e-mail, selo "Protegida"), Banco de dados ("Conectado").
- **Sugestão para novos empréstimos**: explicação ("Em cada empréstimo você escolhe… Aqui fica só o que vem pré-selecionado. Alterar não modifica empréstimos já cadastrados.") + o mesmo bloco "Como vai ser o pagamento?" do formulário de empréstimo + botão "Salvar sugestão".
- (Espaço para) Tema e modo claro/escuro.

### 4.8 Vencimentos (sino)
- Modal com a lista do que está **atrasado** (vermelho) e do que **vence nos próximos 7 dias**: "Maria Souza · R$ 200,00 — Reforma da loja · atrasado há 10 dia(s)", selo Atrasado / Em breve. Vazio: "Nada atrasado ou vencendo nos próximos 7 dias. Você está em dia!"

### 4.9 Assessor NEXUS (modal do botão "Falar")
- Topo: **botão de microfone grande e redondo** (ciano; vermelho pulsando enquanto ouve) + status ("Toque no microfone e fale" / "Estou ouvindo…" / "Entendendo o pedido…" / "Toque no microfone e responda") + o que foi ouvido entre aspas; botão pequeno de alto-falante (respostas em voz alta liga/desliga).
- **Cartão de confirmação editável** conforme o pedido, com título pequeno em caixa alta (NOVO EMPRÉSTIMO, RECEBIMENTO, ENTRADA DE DINHEIRO, DESPESA, NOVA PESSOA, NOVA EMPRESA) e os campos já preenchidos. Ex. de empréstimo: Pessoa ("Nova pessoa: Lucas Pereira" + aviso "será criada ao confirmar"), Descrição, Valor, Data, quadro com a condição ("Juros todo mês · 5% a.m.", prévia, atraso).
- Botões **Confirmar** (grande) e Cancelar.
- **Respostas** em balão (ex.: "4 pessoas te devem: João Silva, R$ 5.250,00; …" com link "Ver valores"; "Em dezembro de 2026 entrou R$ 10.200,00 e saiu R$ 3.540,30. Sobrou R$ 6.659,70.").
- **Perguntas do assessor** quando falta algo ("Qual foi o valor emprestado para Lucas?").
- **Sugestões clicáveis** em pílulas (ex.: "Recebi 500 de salário", "Recebi 500 de uma venda", "… de empréstimo").
- Sucesso: faixa verde "Pronto, anotado."
- Campo "Ou digite o pedido…" com botão enviar.
- Estado inicial: "Seus últimos pedidos" (pílulas) + "Você pode dizer:" com exemplos.
- Rodapé discreto: "Nada é salvo sem você tocar em Confirmar."

---

## 5. Estados que precisam de desenho
- Vazio em cada lista (frases amigáveis + ação para começar).
- Carregando (skeletons).
- Erro / aviso (caixa de alerta; ex.: "Para usar Finanças, execute a migração…").
- Confirmação de exclusão.
- Valores negativos (Faltou / Prejuízo) em vermelho com sinal "−".
- Microfone bloqueado / navegador sem voz ("Use o Chrome ou digite o pedido").

---

## 6. O que eu quero que você entregue
1. **Design system**: paleta (escuro, e opcionalmente claro), tipografia com tamanhos, espaçamentos, raios, sombras, botões (primário, secundário, verde, laranja, perigo, só ícone), campos, seletores, interruptor, pílulas/chips, selos de status, cartões, tabela, lista, modal, toast, menu lateral, menu inferior, botão flutuante de voz, gráfico de barras.
2. **Cada tela da seção 4 em duas versões: celular (390 px) e computador (1440 px)**, incluindo os modais e os estados da seção 5.
3. Para cada tela, o **código em HTML + CSS estático** (um arquivo por tela, sem frameworks, usando variáveis CSS para as cores/tamanhos do design system), com dados de exemplo realistas em português (nomes brasileiros, valores em R$, datas de dezembro de 2026).
4. Uma explicação curta das escolhas de design e de como elas deixam o app mais simples para quem não entende de finanças.

Regras: mantenha exatamente os nomes de campos, opções e textos principais descritos acima (podem ser melhorados, mas sem mudar o sentido); não adicione funções que não existem; priorize clareza e números grandes; o botão "Falar" precisa ser marcante, porque o assessor por voz é o diferencial do produto.
