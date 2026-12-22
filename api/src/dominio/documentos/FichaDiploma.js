// Diplomas (DE 479/18; DP 227/25, art. 4.º h); DP 167/23, art. 55.º): são assinados pelo Ministro da Educação, por
// isso a escola não os imprime. O PJschool prepara, para o pedido ao Ministério, a lista dos finalistas de uma turma
// e uma ficha com os dados de cada um (os campos dos modelos DIPL_II_CICLO_GERAL, DIPL_TECNICO_MEDIO e DIPL_FPB).
// Sem SQL nem HTTP.

/** Nível do Quadro Nacional de Qualificações (DP 227/25, art. 12.º); o geral não tem. */
export const NIVEL_QNQ = Object.freeze({ ii_ciclo_tecnico: '5 (Técnico Médio)', i_ciclo_tecnico: '2 (Técnico Básico)' });

/** Os dados pessoais que o diploma leva (os do certificado). */
const CAMPOS = ['nomePai', 'nomeMae', 'naturalidade', 'municipioNaturalidade', 'provinciaNaturalidade', 'documentoNumero',
  'documentoEmissaoLocal', 'documentoEmissaoData'];

export class FichaDiploma {
  /**
   * O ciclo do diploma de uma turma de fim de curso, ou null: 12.ª do geral; 12.ª ou 13.ª do técnico médio;
   * 9.ª do técnico básico (Formação Profissional Básica).
   * @param {{ classe: string, ramo: string|null }} turma  o ramo da classe ou do curso
   */
  static cicloDaTurma({ classe, ramo }) {
    const tecnico = ramo === 'tecnico_profissional';
    if (classe === '9' && tecnico) return 'i_ciclo_tecnico';
    if ((classe === '12' || classe === '13') && tecnico) return 'ii_ciclo_tecnico';
    if (classe === '12') return 'ii_ciclo_geral';
    return null;
  }

  /**
   * A linha de um finalista: os dados do diploma, o certificado emitido (se houver) e o que falta para o pedido.
   * @param {object} previa       a prévia do certificado do ciclo (Certificado.previa)
   * @param {{ numeroTexto: string, livroRegisto: string|null, folhaRegisto: string|null }|null} certificado
   */
  static linha(previa, certificado) {
    const a = previa.aluno;
    const emFalta = [...previa.emFalta, ...previa.dadosEmFalta];
    return {
      aluno: {
        nome: a.nome, numeroProcesso: a.numeroProcesso, ...Object.fromEntries(CAMPOS.map((k) => [k, a[k] ?? null])),
        documentoEmissaoEntidade: a.documentoEmissaoEntidade || 'Arquivo de Identificação',
      },
      curso: previa.curso?.nome ?? null,
      nivelQnq: NIVEL_QNQ[previa.ciclo] ?? null,
      anoConclusao: previa.anoConclusao,
      mediaFinal: previa.completo ? previa.mediaGeral : null,
      certificado: certificado ?? null,
      emFalta: certificado ? emFalta : [...emFalta, 'certificado emitido'],
      pronto: emFalta.length === 0 && Boolean(certificado),
    };
  }
}
