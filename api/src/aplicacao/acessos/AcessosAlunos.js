import { regra } from '../../middleware/erros.js';
import { CasoDeUsoAcessos, CONTA_JA_ACTIVA, jaEntrou } from './CasoDeUsoAcessos.js';

/** Ficha do aluno ou painel do director de turma: «Código de acesso do aluno». */
export class GerarCodigoAluno extends CasoDeUsoAcessos {
  async executar(u, alunoId) {
    const a = await this.alunoDosAcessos(u, alunoId);
    if (u.perfil === 'professor' && jaEntrou(a)) throw regra(`O aluno ${CONTA_JA_ACTIVA}`);
    const cred = await this.credencial();
    return this.repositorio.emTransaccao(async (uow) => {
      const escola = await uow.escola(u.escolaId);
      return { ...(await this.novoCodigoAluno(uow, u, a, cred)), escola: { nome: escola.nome } };
    });
  }
}

/**
 * Credenciais dos alunos da turma que ainda não entraram no portal (folhas para distribuir na aula).
 * Quem já tinha uma folha e não a usou recebe uma nova, que substitui a anterior.
 */
export class GerarCodigosAlunosTurma extends CasoDeUsoAcessos {
  async executar(u, turmaId) {
    const t = await this.turmaDosAcessos(u, turmaId);
    const alunos = await this.repositorio.consultas.alunosDaTurmaComConta(turmaId, t.designacao);
    // Contas desactivadas ficam de fora (o director reactiva-as primeiro)
    const porGerar = alunos.filter((a) => !jaEntrou(a) && (!a.utilizador_id || a.conta_estado === 'activo'));
    const creds = await Promise.all(porGerar.map(() => this.credencial()));
    return this.repositorio.emTransaccao(async (uow) => {
      const escola = await uow.escola(u.escolaId);
      const folhas = [];
      for (const [i, a] of porGerar.entries()) folhas.push(await this.novoCodigoAluno(uow, u, a, creds[i]));
      return { turma: t.designacao, escola: { nome: escola.nome }, folhas, jaActivos: alunos.filter(jaEntrou).length };
    });
  }
}
