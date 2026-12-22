import { regra } from '../../middleware/erros.js';
import { DocumentoEmitido, TIPOS_DECLARACAO } from '../../dominio/documentos/index.js';
import { CasoDeUsoDocumentos } from './CasoDeUsoDocumentos.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/** Declarações numeradas (RF55, RF56): de frequência (no ano lectivo activo) e com as notas publicadas. */
export class EmitirDeclaracao extends CasoDeUsoDocumentos {
  async executar(u, alunoId, { tipo, finalidade, anoLectivo }) {
    const aluno = await this.obterAluno(u, alunoId);
    const m = await this.consultas.matriculaDoAno(alunoId, tipo === 'frequencia' ? null : anoLectivo);

    let academico;
    if (tipo === 'frequencia') {
      if (!m || m.estado !== 'activa' || !m.activo) throw regra('O aluno não tem matrícula activa no ano lectivo activo.');
      academico = await this.portal.resumoMatricula(this.ligacao, u, aluno, m);
    } else {
      if (!m) throw regra('O aluno não tem matrícula nesse ano lectivo.');
      academico = await this.portal.resumoMatricula(this.ligacao, u, aluno, m);
      if (academico.tipo !== 'notas') throw regra('Nesta classe não há notas numéricas; emita uma declaração de frequência.');
      if (!academico.trimestresPublicados.length) throw regra('Ainda não há notas publicadas nesse ano lectivo.');
    }

    const escola = await this.dadosEscola(u);
    const dataEmissao = this.cabecalho.hoje();
    const ano = DocumentoEmitido.anoDe(dataEmissao);
    const tipoDocumento = TIPOS_DECLARACAO[tipo];
    const id = await this.repositorio.emTransaccao(async (uow, eventos) => {
      await uow.bloquearNumeracao(u.escolaId); // numeração sem repetições
      const numero = await uow.proximoNumero(u.escolaId, tipoDocumento, ano);
      const dados = {
        tipo, escola, aluno, finalidade: finalidade ?? null, dataEmissao, numeroTexto: DocumentoEmitido.numeroTexto(numero, ano),
        matricula: { ...academico.matricula, curso: null },
        trimestresPublicados: academico.trimestresPublicados ?? [],
        disciplinas: academico.disciplinas ?? [], situacao: academico.situacao ?? null, classeDeExame: academico.classeDeExame ?? false,
      };
      const documento = await uow.inserirDocumento({
        escolaId: u.escolaId, tipo: tipoDocumento, numero, ano, alunoId, rascunho: false, dados, emitidoPor: u.id,
      });
      eventos.registar(new DadosAlterados(u, {
        entidade: 'aluno', entidadeId: alunoId, accao: `emitir_${tipoDocumento}`,
        depois: { documento, numero: dados.numeroTexto, finalidade: dados.finalidade },
      }));
      return documento;
    });
    return this.documento(u, id);
  }
}
