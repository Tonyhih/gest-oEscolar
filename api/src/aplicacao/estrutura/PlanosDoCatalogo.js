import { camel, colunas } from '../../util/sql.js';
import { naoEncontrado, proibido, regra } from '../../middleware/erros.js';
import { Perfil } from '../../dominio/utilizadores/index.js';
import { PlanoDoCatalogo, RegrasEstrutura } from '../../dominio/estrutura/index.js';
import { CasoDeUsoEstrutura } from './CasoDeUsoEstrutura.js';
import { verificarCoordenacao } from './partilhado.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { CriarClasse } from './Classes.js';

/**
 * Planos curriculares a partir do catálogo nacional (migração 040): a escola escolhe um curso do catálogo e
 * grava a sua cópia do plano. O curso e as disciplinas que ainda não tem são criados nesse momento, ligados
 * ao catálogo; os que já tem (ligados ou com o mesmo nome) são reutilizados.
 */
export class ListarCursosDoCatalogo extends CasoDeUsoEstrutura {
  async executar(u) { return camel(await this.consultas.catalogoCursos(u.escolaId)); }
}

export class ListarDisciplinasDoCatalogo extends CasoDeUsoEstrutura {
  async executar() { return camel(await this.consultas.disciplinasDoCatalogo()); }
}

/** A grelha de um curso do catálogo numa classe, com a disciplina da escola que corresponde a cada linha. */
export class GrelhaDoCatalogo extends CasoDeUsoEstrutura {
  async executar(u, { codigo, classe }) {
    const curso = await this.consultas.cursoDoCatalogo(codigo);
    if (!curso) throw naoEncontrado('Curso do catálogo');
    const grelha = await this.consultas.grelhaDoCatalogo(codigo, classe);
    if (!grelha) throw naoEncontrado('Plano curricular do catálogo');
    const disciplinasEscola = await this.consultas.disciplinas(u.escolaId);
    const cursoDaEscola = PlanoDoCatalogo.cursoDaEscola(curso, await this.consultas.cursos(u.escolaId));
    return {
      ...camel(grelha),
      curso: camel(curso),
      cursoDaEscola: curso.com_curso ? cursoDaEscola?.id ?? null : null,
      disciplinas: grelha.disciplinas.map((d) => ({
        ...d, disciplinaDaEscola: PlanoDoCatalogo.disciplinaDaEscola(d, disciplinasEscola)?.id ?? null,
      })),
    };
  }
}

/** Grava (cria ou substitui) o plano de uma classe da escola a partir de um curso do catálogo. */
export class GravarPlanoDoCatalogo extends CasoDeUsoEstrutura {
  async executar(u, { classe: classeId, catalogoCurso, disciplinas }) {
    const classe = await this.consultas.classe(classeId);
    if (!classe || classe.escola_id !== u.escolaId) throw naoEncontrado('Classe');
    const curso = await this.consultas.cursoDoCatalogo(catalogoCurso);
    if (!curso) throw naoEncontrado('Curso do catálogo');
    PlanoDoCatalogo.exigirClasseDoCurso(classe, curso, await this.consultas.grelhaDoCatalogo(catalogoCurso, classe.codigo));
    const catalogo = new Map((await this.consultas.disciplinasDoCatalogo()).map((d) => [d.codigo, d]));

    const id = await this.repositorio.emTransaccao(async (uow, eventos) => {
      const preparado = PlanoDoCatalogo.preparar({
        curso, catalogo, linhas: disciplinas, cursosEscola: await uow.cursos(u.escolaId), disciplinasEscola: await uow.disciplinas(u.escolaId),
      });
      const cursoId = await this.#curso(u, uow, eventos, preparado.curso);
      const novas = [];
      for (const d of preparado.disciplinasNovas) {
        const criada = await uow.inserirDisciplina(colunas({ escolaId: u.escolaId, ...d }));
        eventos.registar(new DadosAlterados(u, { entidade: 'disciplina', entidadeId: criada.id, accao: 'criar_do_catalogo', depois: criada }));
        novas.push(criada.id);
      }
      for (const { id: disciplinaId, catalogoDisciplina } of preparado.disciplinasALigar) {
        await uow.actualizarDisciplina(disciplinaId, u.escolaId, colunas({ catalogoDisciplina }));
        eventos.registar(new DadosAlterados(u, { entidade: 'disciplina', entidadeId: disciplinaId, accao: 'ligar_ao_catalogo',
                                                  depois: { catalogoDisciplina } }));
      }
      const linhas = preparado.linhas.map(({ nova, disciplina, ...resto }) => ({ disciplina: disciplina ?? novas[nova], ...resto }));
      RegrasEstrutura.exigirDisciplinasUnicas(linhas);
      const existente = (await uow.planos(u.escolaId, { classe: classeId, curso: cursoId ?? undefined }))
        .find((p) => (p.curso ?? null) === cursoId);
      const planoId = existente?.id
        ?? (await uow.inserirPlano(colunas({ escolaId: u.escolaId, classeId, cursoId }))).id;
      await uow.substituirDisciplinasDoPlano(planoId, linhas.map((d) => colunas({
        escolaId: u.escolaId, planoId, disciplinaId: d.disciplina, cargaHorariaSemanal: d.cargaHorariaSemanal, chave: d.chave,
        componente: d.componente,
      })));
      eventos.registar(new DadosAlterados(u, {
        entidade: 'plano_curricular', entidadeId: planoId, accao: existente ? 'substituir_do_catalogo' : 'criar_do_catalogo',
        antes: existente ? { disciplinas: existente.disciplinas } : undefined, depois: { catalogoCurso, disciplinas: linhas },
      }));
      return planoId;
    });
    return camel(await this.consultas.plano(id));
  }

  /** O curso da escola (null no Primário e no I Ciclo geral): o existente, ligado se preciso, ou um novo. */
  async #curso(u, uow, eventos, curso) {
    if (!curso) return null;
    if (curso.id) {
      await verificarCoordenacao(null, u, curso.id, uow);
      if (curso.ligar) {
        await uow.actualizarCurso(curso.id, u.escolaId, colunas({ catalogoCurso: curso.ligar }));
        eventos.registar(new DadosAlterados(u, { entidade: 'curso', entidadeId: curso.id, accao: 'ligar_ao_catalogo',
                                                  depois: { catalogoCurso: curso.ligar } }));
      }
      return curso.id;
    }
    // Um coordenador que cria um curso fica como seu coordenador (como em CriarCurso)
    const criado = await uow.inserirCurso(colunas({
      escolaId: u.escolaId, ...curso.novo, coordenadorId: u.perfil === 'coordenador' ? u.id : undefined,
    }));
    eventos.registar(new DadosAlterados(u, { entidade: 'curso', entidadeId: criado.id, accao: 'criar_do_catalogo', depois: criado }));
    return criado.id;
  }
}

/**
 * Antes de criar uma turma só com o curso (ou nível) do catálogo e a classe: garante que a escola tem a classe,
 * o curso e o plano curricular dessa classe, criando o que faltar a partir do catálogo, com todas as disciplinas
 * da grelha. O que a escola já tem (classe, curso ou plano, mesmo alterado) fica como está.
 * Devolve os ids da classe e do curso da escola para a turma, e o que foi criado.
 * Quem cria o que falta (decisão do responsável, 23 dez): o director e os subdirectores sempre; a secretaria só se
 * o director a autorizar em Configuração > Permissões, e só por aqui (fora disto continua sem criar classes,
 * cursos nem planos).
 */
export class PrepararTurmaDoCatalogo extends CasoDeUsoEstrutura {
  async executar(u, { catalogoCurso, classe: codigo }) {
    const curso = await this.consultas.cursoDoCatalogo(catalogoCurso);
    if (!curso) throw naoEncontrado('Curso do catálogo');
    const grelha = await this.consultas.grelhaDoCatalogo(catalogoCurso, codigo);
    if (!grelha) throw regra(`O curso ${curso.nome} não tem plano curricular para esta classe.`);
    const perfil = Perfil.de(u);
    const secretariaAutorizada = u.perfil === 'secretaria' && await this.consultas.secretariaCriaPlanos(u.escolaId);
    const podeCriar = (accao) => secretariaAutorizada || u.perfil === 'subdirector_administrativo' || perfil.pode(accao);
    const recusa = u.perfil === 'secretaria'
      ? 'O director não autorizou a secretaria a criar a classe e o plano curricular que faltam. Peça-lhe a autorização ou que crie a turma.'
      : null;
    const criado = { classe: false, curso: false, plano: false };

    let classe = (await this.consultas.classes(u.escolaId)).find((c) => c.codigo === codigo && c.ramo === curso.ramo);
    if (!classe) {
      if (!podeCriar('anosLectivos.gerir')) throw proibido(recusa ?? 'A escola ainda não tem esta classe. Peça à direcção pedagógica que crie a turma.');
      const nova = await new CriarClasse({ repositorio: this.repositorio }).executar(u, { codigo, ramo: curso.ramo });
      classe = await this.consultas.classe(nova.id);
      criado.classe = true;
    }

    let cursoId = curso.com_curso ? PlanoDoCatalogo.cursoDaEscola(curso, await this.consultas.cursos(u.escolaId))?.id ?? null : null;
    const temPlano = async () => (await this.consultas.planos(u.escolaId, { classe: classe.id, curso: cursoId ?? undefined }))
      .some((p) => (p.curso ?? null) === cursoId);
    if (!(curso.com_curso && !cursoId) && await temPlano()) return { classe: classe.id, curso: cursoId, criado };

    if (!podeCriar('cursos.gerir')) {
      throw proibido(recusa ?? 'A escola ainda não tem o plano curricular desta classe. Peça à direcção pedagógica que crie a turma.');
    }
    const plano = await new GravarPlanoDoCatalogo({ repositorio: this.repositorio }).executar(u, {
      classe: classe.id, catalogoCurso,
      disciplinas: grelha.disciplinas.map((d) => ({
        catalogo: d.codigo, cargaHorariaSemanal: d.cargaHorariaSemanal ?? undefined, chave: d.chave ?? false, componente: d.componente ?? null,
      })),
    });
    criado.curso = curso.com_curso && !cursoId;
    criado.plano = true;
    cursoId = plano.curso ?? null;
    return { classe: classe.id, curso: cursoId, criado };
  }
}
