// A ligação à base de dados do pedido em curso, para quem não a recebe como argumento (o gerador de
// PDFs devolve-a ao pool antes de esperar pelo trabalhador). AsyncLocalStorage segue o pedido pelas
// promessas e pelos await, sem a passar de função em função.
import { AsyncLocalStorage } from 'node:async_hooks';

const armazem = new AsyncLocalStorage();

/** Corre fn (o resto do pedido) com esta ligação como a do pedido em curso. */
export const comLigacaoDoPedido = (ligacao, fn) => armazem.run(ligacao, fn);

/** A ligação do pedido em curso, ou undefined fora de um pedido (scripts, testes). */
export const ligacaoDoPedido = () => armazem.getStore();
