// Listas em cartões no telemóvel (estilos/cartoes.css): cada linha da tabela passa a cartão e cada célula mostra o
// nome da sua coluna. Os nomes vêm do cabeçalho da própria tabela, para não se repetirem em cada <td>.
// Uso: <div v-rotulos class="table-responsive tabela-cartoes"><table>…  (v-rotulos="1" se o título do cartão for a
// 2.ª coluna, por exemplo quando a 1.ª é o n.º da linha ou a caixa de escolha).
import '@/estilos/cartoes.css';

const texto = (th) => (th?.textContent ?? '').replace(/\s+/g, ' ').trim();
/** Só escreve o que mudou: a directiva corre a cada actualização da página. */
const por = (el, nome, valor) => { if (el.getAttribute(nome) !== valor) el.setAttribute(nome, valor); };

/**
 * Escreve em cada célula o nome da coluna (data-rotulo), marca a célula do título (data-titulo) e mantém os papéis
 * de tabela para os leitores de ecrã, que o display: block dos cartões lhes tira.
 * @param {HTMLElement} caixa elemento com a tabela
 * @param {number} [titulo] índice da coluna que dá o título ao cartão
 */
export function rotular(caixa, titulo = 0) {
  const tabela = caixa.tagName === 'TABLE' ? caixa : caixa.querySelector('table');
  if (!tabela?.tHead?.rows.length) return;
  const cabecalhos = [...tabela.tHead.rows[tabela.tHead.rows.length - 1].cells];
  const rotulos = cabecalhos.map(texto);
  // Uma coluna de botões não leva nome, mesmo que o cabeçalho tenha um só para os leitores de ecrã
  const escondido = cabecalhos.map((th) => Boolean(th.querySelector('.visually-hidden')));
  por(tabela, 'role', 'table');
  for (const grupo of tabela.tBodies) {
    por(grupo, 'role', 'rowgroup');
    for (const linha of grupo.rows) {
      por(linha, 'role', 'row');
      for (const celula of linha.cells) {
        por(celula, 'role', 'cell');
        // Uma célula que ocupa várias colunas (um aviso, o nome de um grupo) não tem nome de coluna
        if (celula.colSpan > 1) { celula.removeAttribute('data-rotulo'); continue; }
        const soBotoes = escondido[celula.cellIndex] && celula.querySelector('.btn');
        por(celula, 'data-rotulo', soBotoes ? '' : rotulos[celula.cellIndex] ?? '');
        if (celula.cellIndex === titulo) por(celula, 'data-titulo', '');
      }
    }
  }
}

export const vRotulos = {
  mounted: (el, { value }) => rotular(el, value),
  updated: (el, { value }) => rotular(el, value),
};
