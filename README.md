# NEXUS FINANCE

Gerenciador financeiro pessoal para organizar valores emprestados, pessoas, juros configurados, pagamentos parciais, recebimentos e despesas.

## Stack
- React + TypeScript + Vite
- Supabase Auth + PostgreSQL com Row Level Security
- PWA responsiva (preparação inicial)

## Configuração
1. Copie `.env.example` para `.env.local`.
2. Preencha a URL do projeto Supabase e a chave publishable.
3. Execute `npm install` e `npm run dev`.

Nunca coloque chaves `service_role` ou secret no navegador. A chave publishable é usada junto com autenticação e políticas RLS.

## Estado
Primeira estrutura do frontend. Recursos financeiros dependem de autenticação e usam as tabelas já criadas no projeto Supabase NEXUS-FINANCE. Firebase não substitui o banco financeiro; integrações de notificações podem ser adicionadas posteriormente.
## Recursos do painel
- Pessoas, valores emprestados, recebimentos e despesas com **cadastro, edição e exclusão**.
- **Detalhes de cada registro**: saldo, juros, atraso, parcelas e lista de recebimentos (com exclusão).
- Recebimento com **data, observação** e botão "Quitar tudo".
- **Filtros** (pendentes, atrasados, quitados), **alertas de vencimento** no sino e aviso de atraso na visão geral.
- **Relatórios** por mês: recebido, despesas, resultado, saldo por pessoa, despesas por categoria e **exportação CSV** (abre no Excel).
- **PWA**: pode ser instalado na tela inicial do celular (`public/manifest.webmanifest` e `public/sw.js`). O service worker guarda só os arquivos do app, nunca os dados do Supabase.

## Testes
`npm test` roda os testes de cálculo (`tests/`).

## Finanças (dinheiro do dia a dia)

Aba **Finanças**, separada dos empréstimos: quanto entra, quanto sai e quanto sobra.

- **Resumo do mês**: entrou, saiu, sobrou (com variação contra o mês anterior), gráfico dos últimos 6 meses, de onde veio e para onde foi o dinheiro, e resultado **por empresa** (faturamento, custos, lucro) mais a linha "Pessoal".
- **Entradas**: salário, vendas, serviços, comissão, aluguel, investimentos, reembolso — cada uma pode ser "Pessoal" ou de uma empresa.
- **Saídas**: as despesas de sempre, agora com o campo "De quem é o gasto" (pessoal ou empresa).
- **Empresas**: cadastro de empresas, MEI ou trabalho por conta, com faturamento, custos e lucro do período.
- O dinheiro que volta de empréstimos **não** entra como ganho; fica na aba de empréstimos.
- Banco: `supabase/migrations/20261215140000_finance_module.sql` (tabelas `businesses` e `incomes`, coluna `expenses.business_id`, RLS em tudo). Despesas antigas ficam como "Pessoal". Sem a migração, o app continua funcionando e a aba avisa.
- Cálculos em `src/lib/finance.ts` (testes em `tests/finance.test.ts`).

## Assessor NEXUS (voz e texto)

Botão **Falar** (canto inferior direito): a pessoa fala ou digita do seu jeito, o assessor entende, pergunta o que faltar e mostra um cartão editável. Só grava ao tocar em **Confirmar**.

**Funciona de graça e sem internet.** Quem entende os pedidos é o "cérebro" local em `src/lib/brain.ts` (regras em português, sem IA paga):

- Finanças: "recebi meu salário de 3.500", "a loja faturou 5 mil", "vendi 30 bolos por 450", "gastei 80 de embalagem pra Doce Sabor", "cadastra minha empresa chamada ..."; perguntas "quanto sobrou este mês?", "quanto eu ganhei em novembro?", "quanto a loja faturou/lucrou?". "Recebi 500" sem contexto: pergunta se foi entrada ou pagamento de empréstimo.
- Registrar: empréstimo ("emprestei 500 pro Lucas, anota aí" — cadastra a pessoa se for nova; juros, parcelas, vencimento, multa por dia, "ele vai devolver 1200"), "fulano me deve 300", recebimento ("a Maria me pagou 200 no Pix", "o João quitou"), despesa ("gastei 45 no almoço ontem", com categoria automática) e contato ("cadastra a Fernanda, telefone ...").
- Perguntar: quanto alguém deve ou já pagou, quem deve, quem deve mais, quem está atrasado, o que vence, quanto tem a receber, quanto gastou / recebeu / emprestou no mês, com o que mais gastou, resumo do mês.
- Abrir telas e relatórios ("abre as despesas", "relatório de novembro").
- Conversa: cumprimentos, ajuda, pergunta o que faltou ("Qual foi o valor?") e sempre sugere comandos quando não entende.
- Entende números por extenso ("dois mil e quinhentos", "5 mil"), datas ("ontem", "dia 10", "sexta", "10/01"), nomes sem acento, apelidos e pequenos erros.
- Guarda os últimos pedidos como atalhos (no próprio aparelho).
- Fala → texto usa o reconhecimento de voz do navegador (Chrome/Edge/Android; no iPhone pode variar). Sem suporte, dá para digitar.

Testes: `tests/brain.test.ts`.

### IA paga opcional

`supabase/functions/assistente` (Claude API) só é consultada quando o cérebro local não entende, e só se o app for gerado com `VITE_ASSISTANT_AI=on`. Para ativar: rodar `supabase/migrations/20261215120000_assistant_usage.sql`, publicar a função `assistente` e criar o segredo `ANTHROPIC_API_KEY` (opcionais: `ASSISTANT_MODEL`, `ASSISTANT_DAILY_LIMIT`).
