import { CodigoVerificacao } from '../../dominio/documentos/index.js';
import { naoEncontrado } from '../../middleware/erros.js';
import { ConsultasVerificacao } from '../../repositorios/RepositorioVerificacao.js';

/** Tipo guardado → nome na página de verificação. */
const NOMES = {
  certificado: 'Certificado', declaracao_frequencia: 'Declaração de frequência', declaracao_notas: 'Declaração com notas',
  declaracao_conclusao: 'Declaração de conclusão', declaracao_transferencia: 'Declaração de transferência',
};

/**
 * Página pública de verificação (decisão 7 de 22/12/2026): quem tem o código impresso no documento (ou lê o QR)
 * confirma que o PJschool o emitiu e vê o essencial para comparar com o papel. Sem sessão: a consulta é a função
 * verificar_documento (migração 046). Dependências pelo construtor: consultas (ConsultasVerificacao).
 */
export class VerificarDocumento {
  constructor({ consultas }) { this.consultas = consultas; }

  async executar(texto) {
    const codigo = CodigoVerificacao.normalizar(texto);
    const d = codigo ? await this.consultas.documento(codigo) : null;
    if (!d) throw naoEncontrado('Documento com esse código');
    return {
      codigo, documento: NOMES[d.tipo] ?? 'Documento', numero: d.numero_texto, emitidoEm: d.emitido_em,
      escola: d.escola, municipio: d.municipio, aluno: d.aluno, curso: d.curso ?? null,
      mediaFinal: d.media_final === null || d.media_final === undefined ? null : Number(d.media_final),
    };
  }
}

/** O caso de uso sobre a ligação do pedido (sem contexto de escola). */
export const verificarDocumento = (bd) => new VerificarDocumento({ consultas: ConsultasVerificacao.de(bd) });
