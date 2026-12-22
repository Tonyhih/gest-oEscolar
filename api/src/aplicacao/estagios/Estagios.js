import { Estagio } from '../../dominio/estagios/index.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/**
 * Base dos casos de uso dos estágios e do TFC (Fase 3, RF40–RF43). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioEstagios da ligação do pedido (consultas e emTransaccao)
 *   camel        converte as linhas para camelCase
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho (ou publicam-no com
 * repositorio.publicar, sem transacção) e o observador grava-o.
 *
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL nem Express.
 */
export class CasoDeUsoEstagios {
  constructor({ repositorio, camel }) {
    Object.assign(this, { repositorio, camel });
  }

  get consultas() { return this.repositorio.consultas; }

  async estagio(id) { return this.camel(await this.consultas.estagio(id)); }

  /** O coordenador só gere os estágios dos cursos que coordena. */
  async exigirCoordenacao(u, turmaId) {
    if (u.perfil !== 'coordenador') return;
    Estagio.exigirCoordenacao(await this.consultas.coordenaTurma(turmaId, u.id));
  }

  /** O estágio gravado, se for da escola e o utilizador o puder gerir. */
  async carregar(u, id) {
    const e = await this.consultas.linha(id, u.escolaId);
    Estagio.existe(e);
    await this.exigirCoordenacao(u, e.turma_id);
    return e;
  }
}

export class ListarEstagios extends CasoDeUsoEstagios {
  async executar(u, { anoLectivo }) {
    return this.camel(await this.consultas.listar(u.escolaId, { anoLectivo, coordenadorId: u.perfil === 'coordenador' ? u.id : null }));
  }
}

/** RF40: só alunos com matrícula activa numa turma da 13.ª classe (apenas estágio). */
export class CriarEstagio extends CasoDeUsoEstagios {
  async executar(u, d) {
    const m = await this.consultas.matricula(d.matricula, u.escolaId);
    Estagio.exigirMatriculaComEstagio(m);
    await this.exigirCoordenacao(u, m.turma_id);
    Estagio.exigirDatas(d.inicio, d.fim);
    const id = await this.repositorio.emTransaccao(async (uow, eventos) => {
      const novo = await uow.inserir(u.escolaId, d);
      eventos.registar(new DadosAlterados(u, { entidade: 'estagio', entidadeId: novo, accao: 'criar', depois: d }));
      return novo;
    });
    return this.estagio(id);
  }
}

/** RF40, RF41: dados do estágio e a nota (0–20, aprovação ≥ 10). A nota só a coordenação ou a direcção lançam. */
export class ActualizarEstagio extends CasoDeUsoEstagios {
  async executar(u, id, d) {
    const e = await this.carregar(u, id);
    Estagio.exigirPodeLancarNota(u.perfil, d);
    const datas = Estagio.datasDepois(e, d);
    Estagio.exigirDatas(datas.inicio, datas.fim);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      await uow.actualizar(id, d, datas);
      eventos.registar(new DadosAlterados(u, { entidade: 'estagio', entidadeId: id, accao: d.nota !== undefined ? 'lancar_nota_estagio' : 'actualizar',
        antes: { nota: e.nota, estado: e.estado }, depois: d }));
    });
    return this.estagio(id);
  }
}

/** RF42, RF43: TFC. A nota da defesa exige a data da defesa. */
export class DefinirTfc extends CasoDeUsoEstagios {
  async executar(u, id, d) {
    Estagio.exigirPodeGerirTfc(u.perfil);
    const e = await this.carregar(u, id);
    const dataDefesa = Estagio.dataDaDefesa(e, d);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      await uow.definirTfc(id, d, dataDefesa);
      eventos.registar(new DadosAlterados(u, { entidade: 'estagio', entidadeId: id, accao: 'tfc', antes: { nota: e.tfc_nota }, depois: d }));
    });
    return this.estagio(id);
  }
}
