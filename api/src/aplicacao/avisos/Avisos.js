import { NotificadorDeAvisos } from './Notificador.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/**
 * Base dos casos de uso dos avisos (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio     RepositorioAvisos da ligação do pedido (consultas)
 *   portal          { alunosPermitidos(u) }  os alunos que a conta do portal pode ver
 *   acompanhamento  { obter(u, { trimestre }) }  o lançamento das notas por turma e disciplina
 *   relogio         { hoje(), hojeEmAngola() }  (AAAA-MM-DD)
 *   avisos          o texto de cada aviso (domínio, criarAvisos)
 *   camel           converte as linhas para camelCase
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho (ou publicam-no com
 * repositorio.publicar, sem transacção) e o observador grava-o.
 *
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL nem Express.
 */
export class CasoDeUsoAvisos {
  constructor({ repositorio, portal, acompanhamento, relogio, avisos, camel }) {
    Object.assign(this, { repositorio, portal, acompanhamento, relogio, avisos, camel });
  }

  get consultas() { return this.repositorio.consultas; }

  async alunosDaConta(u) { return (await this.portal.alunosPermitidos(u)).map((a) => a.id); }
}

/** Avisos dos alunos a que a conta do portal tem acesso, do mais recente para o mais antigo. */
export class ListarAvisosPortal extends CasoDeUsoAvisos {
  async executar(u) {
    const alunos = await this.alunosDaConta(u);
    if (!alunos.length) return { naoLidos: 0, avisos: [] };
    await new NotificadorDeAvisos(this.consultas, this.avisos).propinasEmAtraso(alunos, this.relogio.hoje());
    return this.avisos.resumo(this.camel(await this.consultas.avisosDosAlunos(alunos, u.id)));
  }
}

/** Marca como lidos os avisos indicados do portal (ou todos). */
export class MarcarAvisosPortalLidos extends CasoDeUsoAvisos {
  async executar(u, { avisos }) {
    await this.consultas.marcarLidosDosAlunos(await this.alunosDaConta(u), u.id, avisos ?? null);
    return new ListarAvisosPortal(this).executar(u);
  }
}

/** Os avisos da direcção à conta nos últimos 30 dias. */
export class ListarAvisosEquipa extends CasoDeUsoAvisos {
  async executar(u) { return this.avisos.resumo(this.camel(await this.consultas.avisosDaConta(u.id))); }
}

/** Marca como lidos os avisos indicados da conta (ou todos). */
export class MarcarAvisosEquipaLidos extends CasoDeUsoAvisos {
  async executar(u, { avisos }) {
    await this.consultas.marcarLidosDaConta(u.id, avisos ?? null);
    return new ListarAvisosEquipa(this).executar(u);
  }
}

/**
 * Envia o lembrete na app a cada professor com notas em falta no trimestre (turmas por publicar). Um por
 * professor e por dia: repetir no mesmo dia não volta a avisar quem já foi avisado. Fica na auditoria.
 */
export class LembrarProfessores extends CasoDeUsoAvisos {
  async executar(u, { trimestre }) {
    const a = await this.acompanhamento.obter(u, { trimestre });
    if (!a.lancamento) return { trimestre: a.trimestre, avisados: 0, jaAvisados: 0, professores: [] };
    const chave = this.avisos.chaveLembrete(a.anoLectivo.id, a.trimestre, this.relogio.hojeEmAngola());
    const professores = [];
    for (const p of this.avisos.professoresComNotasEmFalta(a.lancamento.linhas)) {
      const { titulo, mensagem } = this.avisos.lembreteNotas(a.trimestre, a.lancamento.prazo, p.linhas);
      const avisado = await this.consultas.criarAvisoEquipa({
        escolaId: u.escolaId, utilizadorId: p.utilizador, titulo, mensagem, chave, criadoPor: u.id,
      });
      professores.push({ nome: p.nome, disciplinas: p.linhas.length, avisado });
    }
    const avisados = professores.filter((p) => p.avisado).length;
    if (avisados) {
      await this.repositorio.publicar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'lembrar_professores',
        depois: { trimestre: a.trimestre, professores: professores.filter((p) => p.avisado).map((p) => p.nome) } }));
    }
    return { trimestre: a.trimestre, avisados, jaAvisados: professores.length - avisados, professores };
  }
}
