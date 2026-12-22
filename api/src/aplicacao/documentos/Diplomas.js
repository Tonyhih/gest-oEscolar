import { regra } from '../../middleware/erros.js';
import { FichaDiploma } from '../../dominio/documentos/index.js';
import { CasoDeUsoDocumentos } from './CasoDeUsoDocumentos.js';
import { PreviaCertificado } from './Certificados.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/**
 * Lista dos finalistas de uma turma para o pedido dos diplomas ao Ministério (os diplomas são assinados pelo
 * Ministro; o PJschool não os imprime): para cada aluno, os dados do diploma, a média final, o certificado emitido
 * e o que falta. Em JSON ou em PDF (a lista e uma ficha por aluno).
 */
export class FinalistasDiploma extends CasoDeUsoDocumentos {
  async executar(u, turmaId, { formato = 'json' } = {}) {
    await this.turmas.obterTurmaAcessivel(this.ligacao, u, turmaId);
    const turma = await this.consultas.turmaDoTermo(turmaId);
    const ciclo = FichaDiploma.cicloDaTurma({ classe: turma.classe_codigo, ramo: turma.curso_ramo ?? turma.ramo_classe });
    if (!ciclo) throw regra('Esta turma não é de fim de curso com diploma (12.ª do geral, 12.ª ou 13.ª do técnico médio, 9.ª do técnico básico).');
    const previa = new PreviaCertificado(this);
    const finalistas = [];
    for (const a of await this.consultas.alunosDaTurma(turmaId)) {
      const p = await previa.executar(u, a.id, ciclo);
      const c = await this.consultas.certificadoEmitido(a.id, ciclo);
      finalistas.push(FichaDiploma.linha(p, c ? { numeroTexto: c.numero_texto, livroRegisto: c.livro_registo, folhaRegisto: c.folha_registo } : null));
    }
    const r = {
      ciclo, turma: turma.designacao_curta, anoLectivo: turma.ano, curso: turma.curso_nome ?? null, finalistas,
      prontos: finalistas.filter((f) => f.pronto).length,
    };
    if (formato !== 'pdf') return r;
    await this.repositorio.publicar(new DadosAlterados(u, {
      entidade: 'turma', entidadeId: turmaId, accao: 'lista_finalistas_diploma', depois: { ciclo, alunos: finalistas.length },
    }));
    return this.pdf.finalistasDiploma({ ...r, escola: await this.dadosEscola(u), hoje: this.cabecalho.hoje() });
  }
}
