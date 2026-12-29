# 11 · Ligação à PJ Facturação (RF122)

A **PJ Facturação** é outro programa, com o seu servidor e a sua base. É ela que emite as facturas, as assina e as envia à
AGT. O PJschool só lhe pede uma factura por cada pagamento e mostra o que ela responde. **Nesta versão está desligada em
todas as escolas.**

## 1. O que muda com o interruptor desligado

Nada, para as escolas:

- um pagamento regista-se como antes, sem pedido nenhum e sem chamar ninguém: confirma-se só que o interruptor está desligado;
- a sessão, a ficha do aluno, o portal e os recibos ficam iguais, e o menu do director não ganha nenhum item;
- as rotas novas recusam.

Sem as variáveis `PJF_*` (secção 5) nem a administração da plataforma vê o interruptor.

## 2. Ligar uma escola

1. A administração da plataforma liga o interruptor: **Escolas › Editar › Facturação**.
2. O responsável da empresa pede um código na PJ Facturação, em **Programas ligados**. Dura 10 minutos e serve uma vez.
3. O director escreve-o em **Facturação**. O PJschool fica a saber a empresa e manda-lhe as rubricas.
4. Se a empresa tiver mais do que um estabelecimento, o director escolhe o desta escola.
5. O responsável escolhe, na PJ Facturação, o IVA de cada rubrica. As rubricas são por ano lectivo: um ano novo traz
   rubricas novas, e escolhe-se de novo.

O interruptor é da plataforma e a ligação é do director. As duas mudanças ficam na auditoria da escola.

## 3. Um pagamento

```
pagamento ─┬─ grava-se na base ──── (mesma transacção) ──── pedido guardado
           └─ responde ao balcão
                                    segundos depois, por trás:
                                    pedido ──► PJ Facturação ──► número da factura
```

- **O pagamento nunca espera pela PJ Facturação** nem falha por causa dela.
- **Nunca saem duas facturas.** O pedido tem sempre o mesmo código (`pagamento:<id>`) e o mesmo conteúdo, e a PJ Facturação
  responde ao mesmo código com a mesma factura.
- Sem resposta, repete-se: 5 segundos, 15, 1 minuto, 5, 15, e depois de meia em meia hora. O que depende de uma pessoa (o IVA
  de uma rubrica) repete-se de 10 minutos em diante, ou logo com **Tentar agora**.
- Se a PJ Facturação não responder, os outros pedidos da escola esperam com esse: não se bate à porta cem vezes.
- **Ao fim de 3 dias sem factura**, a página Pagamentos e o início avisam. A lei dá até ao 5.º dia útil.

O que vai: o valor de cada cobrança, o mês, a multa em linha à parte, o meio de pagamento, quem recebeu, e o nome e a
morada de quem paga (o encarregado principal ou, sem encarregado, o aluno). **Não vai o aluno, a turma nem nenhum NIF.**
Um depósito vai como «outro» meio, porque a PJ Facturação não tem um nome para ele.

## 4. Anular um pagamento

| Onde estava o pedido | O que acontece |
|---|---|
| Ainda não tinha saído | Retira-se. Não há factura |
| Já há factura, e a AGT validou-a | Pede-se a nota de crédito, com o motivo da anulação (até 46 caracteres) |
| Já há factura, e a AGT ainda não respondeu | A nota de crédito espera pela resposta |
| Saiu e ficou sem resposta | Espera-se 5 minutos e meio, que é o tempo que o pedido ainda pode levar a chegar, e pergunta-se se há factura |

Uma factura que apareça depois (a que substitui uma recusada) também se corrige.

## 5. No servidor

| Variável | O que é |
|---|---|
| `PJF_ENDERECO` | O endereço da PJ Facturação, com `https://` |
| `PJF_PROGRAMA` | O identificador do PJschool, que ela dá quando se regista o programa |
| `PJF_PRIVADA` | A chave do PJschool (Ed25519, PKCS8 em base64). É um segredo: só no servidor |
| `PJF_AVISOS_PUBLICA` | A chave pública da PJ Facturação, para conferir os avisos |

São as quatro ou nenhuma; com só algumas, a API não arranca e diz qual falta. **O `deploy/` ainda não as passa ao
contentor:** faz-se quando houver ordem para ligar.

Cada pedido vai assinado com a hora, e um aviso só se aceita assinado por ela há menos de 5 minutos. O aviso chega a
`POST /api/v1/facturacao/avisos`, não traz dados e só leva o PJschool a ir perguntar.

O trabalho por trás corre no processo da API (`aplicacao/facturacao/Despertador.js`). Trabalha quando um pagamento deixa um
pedido, quando chega um aviso, à hora de repetir, e de hora a hora. Sem escolas ligadas não toca na base, e por isso não
impede o Neon de adormecer; com alguma ligada, acorda-o uma vez por hora.

Uma vez por dia compara os documentos da véspera com os da PJ Facturação, vai buscar os que faltarem e mostra ao director os
que não baterem certo.

## 6. No código

| Camada | Ficheiros |
|---|---|
| Regras | `dominio/facturacao/`: o conteúdo do pedido, quando se repete, em que ponto está a factura |
| O pedido com o pagamento | `observadores/ObservadorFacturacao.js` e `aplicacao/facturacao/PedidosDoPagamento.js` |
| Enviar e receber | `aplicacao/facturacao/TrabalhadorDaFacturacao.js` e `Despertador.js` |
| Falar com ela | `infra/facturacao/`: a assinatura e o cliente |
| Páginas | `FacturacaoView.vue`, `FacturasDoPagamento.vue`, `AvisoFacturacao.vue` |
| Dados | migração 062: `facturacao_escolas`, `facturacao_pedidos`, `facturacao_documentos` |

O trabalho por trás não escreve na auditoria, porque não há uma pessoa a fazê-lo: o que aconteceu a cada pedido fica no próprio
pedido, e a PJ Facturação tem a auditoria dela.

## 7. Antes de ligar uma escola verdadeira

- A PJ Facturação publicada, certificada e com a ligação verdadeira à AGT.
- As variáveis da secção 5 no `deploy/` e no servidor.
- A página **Privacidade** a dizer que o nome e a morada de quem paga seguem para a PJ Facturação.
- A resposta do contabilista sobre o IVA de cada rubrica e das multas.
