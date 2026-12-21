// Cabeçalho comum dos documentos (escola, ano lectivo, turma, director de turma, data), Fase 3. Partilhado pelos
// documentos, o conselho, a direcção de turma, as finanças e outros: cada um chama-o sobre a ligação ou o cliente
// que já tem (as funções de sempre, `dadosEscola` e `contexto`, mantêm a assinatura).
import { Cabecalho } from '../../dominio/documentos/index.js';
import { ConsultasCabecalho } from '../../repositorios/RepositorioCabecalho.js';
import { camel } from '../../util/sql.js';

export const hoje = () => new Date().toISOString().slice(0, 10);

/**
 * Monta o cabeçalho. Dependências pelo construtor: consultas (ConsultasCabecalho), camel e hoje.
 * Responsabilidade única; inversão de dependências: sem SQL nem Express.
 */
export class CabecalhoDocumentos {
  constructor({ consultas, camel: converter, hoje: dia }) {
    Object.assign(this, { consultas, camel: converter, hoje: dia });
  }

  async escola(escolaId) { return Cabecalho.escola(this.camel(await this.consultas.escola(escolaId))); }

  async contexto(u, turma) {
    const [escola, anoLectivo, directorTurma] = await Promise.all([
      this.escola(u.escolaId),
      this.consultas.designacaoDoAno(turma.ano_lectivo_id),
      this.consultas.nomeDoProfessor(turma.director_turma_id),
    ]);
    return { escola, anoLectivo, directorTurma, hoje: this.hoje(), turma: Cabecalho.turma(turma), turno: Cabecalho.turno(turma) };
  }
}

const sobre = (bd) => new CabecalhoDocumentos({ consultas: ConsultasCabecalho.de(bd), camel, hoje });

/** Dados da escola para os cabeçalhos, com o nome do director activo. */
export const dadosEscola = (bd, escolaId) => sobre(bd).escola(escolaId);

/** O cabeçalho de um documento de turma. */
export const contexto = (bd, u, turma) => sobre(bd).contexto(u, turma);
