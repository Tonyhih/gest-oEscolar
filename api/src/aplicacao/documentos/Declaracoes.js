import { regra } from '../../middleware/erros.js';
import { Declaracao, DocumentoEmitido, TIPOS_DECLARACAO } from '../../dominio/documentos/index.js';
import { CasoDeUsoDocumentos } from './CasoDeUsoDocumentos.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/**
 * Declarações numeradas (RF55, RF56): de frequência (no ano lectivo activo), com as notas publicadas, de conclusão
 * de classe (comprovativo provisório até ao certificado) e de transferência (notas e faltas até à data). Modelo 2
 * (catálogo dos documentos escolares): a classe, a turma e o curso no texto; as guardadas antes saem como foram.
 */
export class EmitirDeclaracao extends CasoDeUsoDocumentos {
  async executar(u, alunoId, { tipo, finalidade, anoLectivo, escolaDestino, dataSaida }) {
    const aluno = await this.obterAluno(u, alunoId);
    const m = await this.consultas.matriculaDoAno(alunoId, tipo === 'frequencia' ? null : anoLectivo);

    let academico;
    if (tipo === 'frequencia') {
      if (!m || m.estado !== 'activa' || !m.activo) throw regra('O aluno não tem matrícula activa no ano lectivo activo.');
      academico = await this.portal.resumoMatricula(this.ligacao, u, aluno, m);
    } else if (tipo === 'notas') {
      if (!m) throw regra('O aluno não tem matrícula nesse ano lectivo.');
      academico = await this.portal.resumoMatricula(this.ligacao, u, aluno, m);
      if (academico.tipo !== 'notas') throw regra('Nesta classe não há notas numéricas; emita uma declaração de frequência.');
      if (!academico.trimestresPublicados.length) throw regra('Ainda não há notas publicadas nesse ano lectivo.');
    } else {
      if (!m) throw regra('O aluno não tem matrícula nesse ano lectivo.');
      academico = await this.portal.resumoMatricula(this.ligacao, u, aluno, m);
    }
    // Conclusão e transferência: as regras e as contas são do domínio
    const conclusao = tipo === 'conclusao' ? Declaracao.conclusao(academico) : null;
    const transferencia = tipo === 'transferencia'
      ? { ...Declaracao.transferencia(academico, m), escolaDestino, dataSaida: dataSaida ?? this.cabecalho.hoje() } : null;
    const turma = await this.consultas.classeECursoParaDeclaracao(m.turma_id);

    const escola = await this.dadosEscola(u);
    const dataEmissao = this.cabecalho.hoje();
    const ano = DocumentoEmitido.anoDe(dataEmissao);
    const tipoDocumento = TIPOS_DECLARACAO[tipo];
    const verificacao = this.verificacaoNova();
    const id = await this.repositorio.emTransaccao(async (uow, eventos) => {
      await uow.bloquearNumeracao(u.escolaId); // numeração sem repetições
      const numero = await uow.proximoNumero(u.escolaId, tipoDocumento, ano);
      const dados = {
        tipo, escola, aluno, finalidade: finalidade ?? null, dataEmissao, numeroTexto: DocumentoEmitido.numeroTexto(numero, ano),
        matricula: {
          ...academico.matricula, classe: turma?.classe ?? null,
          curso: turma?.curso_nome ? { nome: turma.curso_nome, ramo: turma.curso_ramo } : null,
        },
        modelo: 2, conclusao, transferencia, ...verificacao,
        trimestresPublicados: academico.trimestresPublicados ?? [],
        disciplinas: academico.disciplinas ?? [], situacao: academico.situacao ?? null, classeDeExame: academico.classeDeExame ?? false,
      };
      const documento = await uow.inserirDocumento({
        escolaId: u.escolaId, tipo: tipoDocumento, numero, ano, alunoId, rascunho: false, dados, emitidoPor: u.id,
        codigoVerificacao: verificacao.codigoVerificacao,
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
