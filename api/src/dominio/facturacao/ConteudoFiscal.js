/** Muda se mudar o que entra no texto ou a forma de o escrever: os resumos antigos deixariam de bater certo. */
const FORMATO = 4; // 1: antes da versão do programa; 2: antes da factura de origem; 3: antes dos adiantamentos (nenhum foi gravado fora dos testes)

const COLUNAS = Object.freeze(['id', 'escola_id', 'serie_id', 'sequencia', 'numero', 'tipo', 'data', 'emitido_em', 'estabelecimento_id', 'ambiente',
  'contingencia', 'formacao', 'emissor_nif', 'emissor_nome', 'emissor_morada', 'cliente_nome', 'cliente_morada', 'cliente_nif', 'liquido', 'imposto',
  'total', 'pagamento_id', 'corrige_documento_id', 'referencia_documento_id', 'natureza', 'motivo', 'emitido_por', 'versao_programa',
  'origem', 'origem_serie', 'origem_numero', 'origem_data', 'origem_autorizacao', 'adiantamento_documento_id', 'mes']);
const COLUNAS_LINHA = Object.freeze(['escola_id', 'documento_id', 'ordem', 'codigo', 'descricao', 'tipo_operacao', 'quantidade', 'unidade', 'preco_base',
  'preco_unitario', 'desconto', 'taxa', 'codigo_isencao', 'mencao', 'liquido', 'imposto', 'data_servico', 'cobranca_id', 'ordem_original']);

/** Só texto ou null: um número ou uma data dependiam de quem os lê, e o mesmo documento podia dar dois resumos. */
function escolher(linha, colunas) {
  return colunas.map((c) => {
    const v = linha[c];
    if (v !== null && typeof v !== 'string') throw new TypeError(`A coluna ${c} tem de vir da base de dados em texto.`);
    return [c, v];
  });
}

/**
 * O que não pode mudar num documento fiscal, escrito sempre da mesma maneira para dele se tirar o resumo: todas as colunas
 * do documento e das linhas, menos o estado (que avança), a assinatura (que vem depois de fechado e se confere por si) e os
 * próprios resumos, mais o resumo do documento anterior da série. É esse que os encadeia. Uma coluna nova na base de dados obriga a decidir se entra aqui (há um teste que o confirma).
 */
export class ConteudoFiscal {
  static get COLUNAS() { return COLUNAS; }
  static get COLUNAS_LINHA() { return COLUNAS_LINHA; }

  /**
   * @param {Record<string, any> & { linhas: Record<string, any>[] }} documento as colunas em texto, com as linhas por ordem
   * @param {string|null} anterior o resumo do documento anterior da série; null no primeiro
   * @returns {string}
   */
  static texto(documento, anterior) {
    return JSON.stringify([FORMATO, anterior, escolher(documento, COLUNAS), documento.linhas.map((l) => escolher(l, COLUNAS_LINHA))]);
  }
}
