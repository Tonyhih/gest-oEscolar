import { LIMIAR, posicaoNaTurma, QuadroHonra } from '../../dominio/quadroHonra/index.js';
import { naoEncontrado } from '../../dominio/partilhado/erros.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/**
 * Base dos casos de uso do quadro de honra (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioQuadroHonra da ligação do pedido (consultas)
 *   turmas       { listar(u) }  as turmas que o utilizador vê no ano lectivo activo
 *   portal       { alunosPermitidos(u) }  os alunos que o encarregado ou o aluno pode ver
 *   imagem       { lerFotografia(dataUrl) }  valida a fotografia enviada (tipo e tamanho)
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho (ou publicam-no com
 * repositorio.publicar, sem transacção) e o observador grava-o.
 *
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL nem Express.
 */
export class CasoDeUsoQuadroHonra {
  constructor({ repositorio, turmas, portal, imagem }) {
    Object.assign(this, { repositorio, turmas, portal, imagem });
  }

  get consultas() { return this.repositorio.consultas; }

  /** Quadro de honra calculado das turmas que o utilizador vê (com `turma`, só essa). */
  async quadroDaEscola(u, { periodo, turma } = {}) {
    const todas = QuadroHonra.turmasElegiveis(await this.turmas.listar(u));
    const turmas = QuadroHonra.filtrarTurma(todas, turma);
    const ids = turmas.map((t) => t.id);
    const comNotas = await this.consultas.trimestresComNotas(ids);
    const p = QuadroHonra.periodoPedido(periodo, comNotas);
    const alunos = QuadroHonra.montar(await this.consultas.medias(ids, QuadroHonra.trimestresDoPeriodo(p)), turmas, { comProcesso: true });
    return {
      periodo: p, trimestresComNotas: comNotas, limiar: LIMIAR,
      turmas: todas.map(({ id, designacao }) => ({ id, designacao })), alunos,
    };
  }

  /** O encarregado ou o aluno só vê os seus alunos. */
  async exigirAlunoPermitido(u, alunoId) {
    const permitidos = await this.portal.alunosPermitidos(u);
    if (!permitidos.some((a) => a.id === alunoId)) throw naoEncontrado('Aluno');
  }

  async anoActivo(u) { return QuadroHonra.exigirAnoActivo(await this.consultas.anoActivo(u.escolaId)); }

  /** O quadro especial do ano activo; tem de estar configurado. */
  async quadroConfigurado(u) {
    const ano = await this.anoActivo(u);
    return QuadroHonra.exigirConfigurado(await this.consultas.quadroDoAno(u.escolaId, ano.id));
  }

  /** Os alunos que entram no quadro especial: os do quadro calculado da escola inteira, no período escolhido. */
  async candidatos(u, periodo) { return (await this.quadroDaEscola(u, { periodo })).alunos; }

  async lerImagem(quadroId, alunoId) {
    const r = await this.consultas.fotografia(quadroId, alunoId);
    if (!r) throw naoEncontrado('Fotografia');
    return { imagem: `data:${r.tipo};base64,${r.b64.replace(/\s/g, '')}` };
  }

  /** O quadro publicado da escola do aluno, no ano activo (portal). */
  async publicadoDoPortal(u, alunoId) {
    await this.exigirAlunoPermitido(u, alunoId);
    return this.consultas.publicadoDaEscola(u.escolaId);
  }

  /** A escrita corre na ligação do pedido; o evento publica-se numa transacção própria e o observador grava-o. */
  registar(u, quadroId, accao, depois) {
    return this.repositorio.publicar(new DadosAlterados(u, { entidade: 'quadro_honra', entidadeId: quadroId, accao, ...(depois ? { depois } : {}) }));
  }
}

/** Quadro de honra da escola (painéis da direcção, secretaria, coordenação e professor), no ano lectivo activo. */
export class QuadroHonraDaEscola extends CasoDeUsoQuadroHonra {
  executar(u, filtro) { return this.quadroDaEscola(u, filtro); }
}

/**
 * Quadro de honra da turma do aluno, no portal (encarregado e aluno): só com os trimestres publicados.
 * Mostra o nome e a média; não mostra o número de processo dos colegas.
 */
export class QuadroHonraDoPortal extends CasoDeUsoQuadroHonra {
  async executar(u, alunoId, { periodo } = {}) {
    await this.exigirAlunoPermitido(u, alunoId);
    const c = this.consultas;
    const t = await c.turmaDoAluno(alunoId);
    if (!QuadroHonra.turmaDoPortalElegivel(t)) return QuadroHonra.semQuadroNoPortal();
    const publicados = await c.trimestresPublicados(t.id);
    const turmas = [{ id: t.id, designacao: t.designacao, escala: t.escala_maxima }];
    const comNotas = await c.trimestresComNotas([t.id], publicados);
    const p = QuadroHonra.periodoPedido(periodo, comNotas);
    const linhas = await c.medias([t.id], QuadroHonra.trimestresDoPeriodo(p, publicados));
    return {
      disponivel: true, periodo: p, trimestresComNotas: comNotas, limiar: LIMIAR,
      turmas: [{ id: t.id, designacao: t.designacao }], alunos: QuadroHonra.montar(linhas, turmas, { comProcesso: false }),
      // O lugar do próprio aluno (ou do educando) na turma, sem os nomes dos colegas
      proprio: posicaoNaTurma(linhas, alunoId), escalaMaxima: t.escala_maxima,
    };
  }
}

/** Estado do quadro especial no ano activo: a configuração, os alunos que entram agora e a lista publicada. */
export class EstadoQuadroEspecial extends CasoDeUsoQuadroHonra {
  async executar(u) {
    const ano = await this.anoActivo(u);
    const q = await this.consultas.quadroDoAno(u.escolaId, ano.id);
    const periodo = q ? QuadroHonra.periodoGuardado(q.periodo) : undefined;
    const fotos = await this.consultas.comFotografia(q?.id);
    const lista = await this.candidatos(u, periodo);
    return {
      anoLectivo: { id: ano.id, designacao: ano.designacao },
      quadro: QuadroHonra.formatar(q),
      alunos: QuadroHonra.comFotografia(lista, fotos),
      publicados: q?.publicado ? QuadroHonra.comFotografia(q.alunos, fotos) : [],
    };
  }
}

/** Guarda o período e o título (não muda o que já está publicado: para isso publica-se de novo). */
export class GuardarQuadroEspecial extends CasoDeUsoQuadroHonra {
  async executar(u, { periodo, titulo }) {
    const ano = await this.anoActivo(u);
    const q = await this.consultas.guardarConfiguracao({ escolaId: u.escolaId, anoId: ano.id, periodo: String(periodo), titulo, utilizadorId: u.id });
    await this.registar(u, q.id, 'configurar', { periodo: String(periodo), titulo });
    return QuadroHonra.formatar(q);
  }
}

/** Junta (ou troca) a fotografia de um aluno que está no quadro. */
export class GuardarFotografiaQuadro extends CasoDeUsoQuadroHonra {
  async executar(u, alunoId, { imagem }) {
    const q = await this.quadroConfigurado(u);
    QuadroHonra.exigirNoQuadro(await this.candidatos(u, QuadroHonra.periodoGuardado(q.periodo)), alunoId);
    const f = this.imagem.lerFotografia(imagem);
    await this.consultas.guardarFotografia({ escolaId: u.escolaId, quadroId: q.id, alunoId, tipo: f.tipo, base64: f.base64, utilizadorId: u.id });
    await this.registar(u, q.id, 'fotografia', { aluno: alunoId });
    return { fotografia: true };
  }
}

export class ApagarFotografiaQuadro extends CasoDeUsoQuadroHonra {
  async executar(u, alunoId) {
    const q = await this.quadroConfigurado(u);
    await this.consultas.apagarFotografia(q.id, alunoId);
    await this.registar(u, q.id, 'apagar_fotografia', { aluno: alunoId });
    return { fotografia: false };
  }
}

export class FotografiaQuadro extends CasoDeUsoQuadroHonra {
  async executar(u, alunoId) {
    const q = await this.quadroConfigurado(u);
    return this.lerImagem(q.id, alunoId);
  }
}

/** Publica no portal: guarda a lista de agora (só os alunos com 15 ou mais no período escolhido). */
export class PublicarQuadroEspecial extends CasoDeUsoQuadroHonra {
  async executar(u) {
    const q = await this.quadroConfigurado(u);
    const lista = QuadroHonra.listaParaPublicar(await this.candidatos(u, QuadroHonra.periodoGuardado(q.periodo)));
    const publicado = await this.consultas.publicar(q.id, lista, u.id);
    await this.registar(u, q.id, 'publicar', { periodo: q.periodo, alunos: lista.length });
    return QuadroHonra.formatar(publicado);
  }
}

export class RetirarQuadroEspecial extends CasoDeUsoQuadroHonra {
  async executar(u) {
    const q = await this.quadroConfigurado(u);
    const retirado = await this.consultas.retirar(q.id);
    await this.registar(u, q.id, 'retirar');
    return QuadroHonra.formatar(retirado);
  }
}

/** Portal: o quadro especial publicado (lista guardada ao publicar) e quem tem fotografia. */
export class QuadroEspecialDoPortal extends CasoDeUsoQuadroHonra {
  async executar(u, alunoId) {
    const q = await this.publicadoDoPortal(u, alunoId);
    if (!q) return { publicado: false };
    const fotos = await this.consultas.comFotografia(q.id);
    return {
      publicado: true, titulo: q.titulo, periodo: QuadroHonra.periodoGuardado(q.periodo), publicadoEm: q.publicado_em, limiar: LIMIAR,
      alunos: QuadroHonra.comFotografia(q.alunos, fotos),
    };
  }
}

/** Portal: a fotografia de um aluno do quadro publicado (só dos alunos que lá estão). */
export class FotografiaDoPortal extends CasoDeUsoQuadroHonra {
  async executar(u, alunoId, doAluno) {
    const q = await this.publicadoDoPortal(u, alunoId);
    QuadroHonra.exigirFotografiaPublicada(q, doAluno);
    return this.lerImagem(q.id, doAluno);
  }
}
