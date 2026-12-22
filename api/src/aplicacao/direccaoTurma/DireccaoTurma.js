import { DireccaoTurma } from '../../dominio/direccaoTurma/index.js';
import { ehPedagogica } from '../../dominio/partilhado/perfis.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/**
 * Base dos casos de uso do director de turma (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioDireccaoTurma da ligação do pedido (consultas)
 *   turmas       { obterTurmaAcessivel(u, turmaId) }  a turma, se o utilizador a pode ver
 *   camel        converte as linhas para camelCase
 *   ligacao, cabecalho { contexto(bd, u, turma) }, pdf { listaReuniaoPais }  (a lista em PDF)
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho (ou publicam-no com
 * repositorio.publicar, sem transacção) e o observador grava-o.
 *
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL nem Express.
 */
export class CasoDeUsoDireccaoTurma {
  constructor({ repositorio, turmas, camel, ligacao, cabecalho, pdf }) {
    Object.assign(this, { repositorio, turmas, camel, ligacao, cabecalho, pdf });
  }

  get consultas() { return this.repositorio.consultas; }
}

/**
 * Painel do director de turma: num só pedido, o estado do trimestre (quem falta lançar), as faltas por justificar,
 * os alunos em risco e o aproveitamento por disciplina.
 */
export class PainelDirectorTurma extends CasoDeUsoDireccaoTurma {
  async executar(u, turmaId, { trimestre: pedido } = {}) {
    const c = this.consultas;
    const t = await this.turmas.obterTurmaAcessivel(u, turmaId);
    DireccaoTurma.exigirPainel(u, t);
    const avaliacao = DireccaoTurma.tipoAvaliacao(t);
    const classe = DireccaoTurma.regras(t);

    const trimestres = (await c.trimestres(t.ano_lectivo_id, t.id))
      .map((r) => ({ numero: r.numero, inicio: r.inicio, fim: r.fim, estado: DireccaoTurma.estadoDoTrimestre(r) }));
    const n = DireccaoTurma.trimestreEmFoco(trimestres, pedido);
    const estado = trimestres.find((x) => x.numero === n)?.estado ?? 'fechado';

    const alunos = this.camel(await c.alunosActivos(t.id));
    const disciplinas = avaliacao === 'numerica' ? this.camel(await c.disciplinasDoPlano(t, n)) : [];
    const lancamento = DireccaoTurma.lancamento(avaliacao, {
      alunos: alunos.length, disciplinas, estado,
      descritivasFeitas: avaliacao === 'descritiva' ? await c.descritivasFeitas(t.id, n) : 0,
    });

    const limite = await c.limiteFaltas(u.escolaId);
    const faltasAluno = this.camel(await c.faltasPorAluno(t.id, n));
    const faltas = DireccaoTurma.resumoFaltas(faltasAluno, limite);

    let mtsAluno = new Map();
    let aproveitamento = [];
    if (avaliacao === 'numerica') {
      const linhas = await c.mts(t.id);
      mtsAluno = DireccaoTurma.mtsPorAluno(linhas, disciplinas, n);
      aproveitamento = DireccaoTurma.aproveitamento(disciplinas, linhas, classe.notaMinimaAprovacao);
    }
    const emRisco = DireccaoTurma.emRisco(alunos, classe, mtsAluno, faltasAluno, limite);

    return {
      turma: {
        id: t.id, designacao: DireccaoTurma.designacao(t), sala: t.sala, totalAlunos: alunos.length, avaliacao,
        classeDeExame: t.classe_de_exame, escalaMaxima: t.escala_maxima, notaMinimaAprovacao: classe.notaMinimaAprovacao,
      },
      podePublicar: ehPedagogica(u) || t.ehDirectorTurma,
      trimestres, trimestre: n, estado, lancamento, faltas, emRisco, aproveitamento,
    };
  }
}

/** Encarregados de cada aluno da turma, com o telefone e o estado do acesso ao portal. */
export class ContactosTurma extends CasoDeUsoDireccaoTurma {
  async executar(u, turmaId, turma = null) {
    const t = turma ?? await this.turmas.obterTurmaAcessivel(u, turmaId);
    if (!turma) DireccaoTurma.exigirContactos(u, t);
    return { turma: { id: t.id, designacao: DireccaoTurma.designacao(t) }, alunos: this.camel(await this.consultas.contactos(t.id)) };
  }
}

/** Lista da turma para a reunião de pais: aluno, encarregado, telefone e espaço para a assinatura. Fica na auditoria. */
export class ListaReuniaoPdf extends CasoDeUsoDireccaoTurma {
  async executar(u, turmaId) {
    const t = await this.turmas.obterTurmaAcessivel(u, turmaId);
    DireccaoTurma.exigirContactos(u, t);
    const { alunos } = await new ContactosTurma(this).executar(u, turmaId, t);
    await this.repositorio.publicar(new DadosAlterados(u, { entidade: 'turma', entidadeId: turmaId, accao: 'exportar_lista_encarregados' }));
    return this.pdf.listaReuniaoPais({ ...(await this.cabecalho.contexto(this.ligacao, u, t)), linhas: DireccaoTurma.linhasReuniao(alunos) });
  }
}
