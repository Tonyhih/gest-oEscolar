// Documentos numerados guardados na tabela documentos: certificados e declarações (RF55, RF56). A
// numeração é por escola, tipo e ano civil (N.º x/ano); um rascunho de certificado não leva número.

/** Tipo de declaração pedido → tipo guardado. */
export const TIPOS_DECLARACAO = {
  frequencia: 'declaracao_frequencia', notas: 'declaracao_notas', conclusao: 'declaracao_conclusao', transferencia: 'declaracao_transferencia',
};
const NOME_DECLARACAO = Object.fromEntries(Object.entries(TIPOS_DECLARACAO).map(([k, v]) => [v, k]));

/** Regras de um documento emitido. Princípio: responsabilidade única (número, nome do ficheiro). */
export class DocumentoEmitido {
  /** Ano da numeração: o ano civil da data de emissão (AAAA-MM-DD). */
  static anoDe(dataEmissao) { return Number(dataEmissao.slice(0, 4)); }

  static numeroTexto(numero, ano) { return numero ? `${numero}/${ano}` : 'RASCUNHO'; }

  /** Nome do ficheiro ao reimprimir (o número com «-» em vez de «/»). */
  static nomeFicheiro(tipo, numeroTexto) {
    const numero = numeroTexto.replace('/', '-');
    if (tipo === 'certificado') return `certificado-${numero}.pdf`;
    return `declaracao-${NOME_DECLARACAO[tipo] ?? 'frequencia'}-${numero}.pdf`;
  }
}
