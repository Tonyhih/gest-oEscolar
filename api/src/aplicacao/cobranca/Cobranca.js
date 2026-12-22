import { naoEncontrado } from '../../middleware/erros.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { Dinheiro } from '../../dominio/partilhado/Dinheiro.js';
import { NotaCobrancaEscola } from '../../dominio/financas/NotaCobrancaEscola.js';
import { ACCAO_COPIA_PRECO } from '../../repositorios/RepositorioCobranca.js';
import { ApresentadorCobranca, kz } from '../../vistas/cobranca/ApresentadorCobranca.js';

/**
 * Base dos casos de uso da cobrança da plataforma (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioCobranca da ligação do pedido (consultas e emTransaccao)
 *   ligacao      a ligação do pedido (cabeçalho dos documentos)
 *   cabecalho    { dadosEscola(bd, escolaId) }
 *   pdf          { notaCobranca(d) }
 *   relogio      { hoje(), amanha() } datas aaaa-mm-dd
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho (ou publicam-no com
 * repositorio.publicar, sem transacção) e o observador grava-o.
 *
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL nem Express.
 */
export class CasoDeUsoCobranca {
  constructor({ repositorio, ligacao, cabecalho, pdf, relogio }) {
    Object.assign(this, { repositorio, ligacao, cabecalho, pdf, relogio });
  }

  get consultas() { return this.repositorio.consultas; }

  async definicoes(consultas = this.consultas) { return ApresentadorCobranca.definicoes(await consultas.definicoes()); }

  async nota(consultas, id) {
    const r = await consultas.nota(id);
    if (!r) throw naoEncontrado('Nota de cobrança');
    return ApresentadorCobranca.nota(r);
  }
}

/** Preço por aluno da plataforma e se o pedido assinado do director é obrigatório na redefinição. */
export class ObterDefinicoes extends CasoDeUsoCobranca {
  executar() { return this.definicoes(); }
}

/**
 * Muda o preço por aluno da plataforma e/ou a obrigatoriedade do pedido assinado. Se o preço mudou, as
 * escolas que pagam o preço da plataforma vêem a mudança na sua auditoria.
 */
export class ActualizarDefinicoes extends CasoDeUsoCobranca {
  async executar(u, { precoAluno, pedidoAssinadoObrigatorio }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const antes = await this.definicoes(uow);
      await uow.actualizarDefinicoes({ precoAluno, pedidoAssinadoObrigatorio }, u.id);
      const depois = await this.definicoes(uow);
      eventos.registar(new DadosAlterados(u, {
        entidade: 'plataforma', accao: 'actualizar_definicoes',
        antes: { precoAluno: antes.precoAluno, pedidoAssinadoObrigatorio: antes.pedidoAssinadoObrigatorio },
        depois: { precoAluno: depois.precoAluno, pedidoAssinadoObrigatorio: depois.pedidoAssinadoObrigatorio },
      }));
      if (antes.precoAluno !== depois.precoAluno) {
        for (const escolaId of await uow.escolasComPrecoDaPlataforma()) {
          eventos.registar(new DadosAlterados({ id: u.id, escolaId }, {
            entidade: 'escola', entidadeId: escolaId, accao: ACCAO_COPIA_PRECO,
            antes: { precoAluno: antes.precoAluno }, depois: { precoAluno: depois.precoAluno },
          }));
        }
      }
      return depois;
    });
  }
}

/** Para cada escola: alunos matriculados, preço por aluno, valor a cobrar hoje, última nota e o que está por pagar. */
export class ResumoCobranca extends CasoDeUsoCobranca {
  async executar() {
    const geral = await this.definicoes();
    const escolas = (await this.consultas.resumoEscolas()).map((r) => ApresentadorCobranca.escola(r, geral.precoAluno));
    const total = (campo) => Dinheiro.somarKwanzas(escolas.map((e) => e[campo])).kwanzas;
    return {
      precoPlataforma: geral.precoAluno,
      escolas,
      totais: { alunosMatriculados: escolas.reduce((s, e) => s + e.alunosMatriculados, 0), valor: total('valor'), porPagar: total('porPagar') },
    };
  }
}

/** Preço por aluno próprio da escola; null volta a usar o preço da plataforma. Fica na auditoria da escola. */
export class DefinirPrecoEscola extends CasoDeUsoCobranca {
  async executar(u, escolaId, { precoAluno }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      if (!(await uow.existeEscola(escolaId))) throw naoEncontrado('Escola');
      const antes = await uow.precoProprio(escolaId);
      if (precoAluno === null) await uow.apagarPrecoProprio(escolaId);
      else await uow.gravarPrecoProprio(escolaId, precoAluno, u.id);
      eventos.registar(new DadosAlterados({ id: u.id, escolaId }, {
        entidade: 'escola', entidadeId: escolaId, accao: 'definir_preco_aluno',
        antes: { precoAluno: kz(antes?.preco_aluno ?? null) }, depois: { precoAluno },
      }));
      return { escolaId, precoProprio: precoAluno };
    });
  }
}

/**
 * Gera a nota de cobrança da escola com os alunos matriculados hoje e o preço por aluno de hoje (regras do
 * domínio). A nota guarda estes números: mudar depois o preço ou as matrículas não a altera.
 */
export class EmitirNotaCobranca extends CasoDeUsoCobranca {
  async executar(u, escolaId, { referencia, observacao }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const geral = await uow.precoDaPlataformaBloqueado();
      const e = await uow.escolaParaNota(escolaId);
      if (!e) throw naoEncontrado('Escola');
      const valores = NotaCobrancaEscola.emitir({ alunos: e.alunos, precoAluno: e.preco_proprio ?? geral.preco_aluno });
      const ano = Number(this.relogio.hoje().slice(0, 4));
      const id = await uow.inserirNota({
        escolaId, ano, numero: await uow.proximoNumero(ano), referencia, anoLectivo: e.ano_lectivo ?? null,
        alunos: valores.alunos, precoAluno: valores.precoAluno, total: valores.total, observacao: observacao || null, emitidaPor: u.id,
      });
      const r = await this.nota(uow, id);
      eventos.registar(new DadosAlterados({ id: u.id, escolaId }, {
        entidade: 'nota_cobranca', entidadeId: r.id, accao: 'emitir_nota_cobranca',
        depois: { escola: e.nome, numero: r.numeroTexto, referencia: r.referencia, anoLectivo: r.anoLectivo, alunos: r.alunos, precoAluno: r.precoAluno, total: r.total },
      }));
      return r;
    });
  }
}

/** Notas de cobrança (as mais recentes primeiro), com os totais por pagar e pagos. */
export class ListarNotasCobranca extends CasoDeUsoCobranca {
  async executar(filtros = {}) {
    const notas = (await this.consultas.notas(filtros)).map(ApresentadorCobranca.nota);
    const soma = (estado) => Dinheiro.somarKwanzas(notas.filter((x) => x.estado === estado).map((x) => x.total)).kwanzas;
    return { notas, totais: { porPagar: soma('por_pagar'), pago: soma('paga') } };
  }
}

/** Regista a nota como paga (com a data, hoje por omissão) ou volta a pô-la por pagar. Fica na auditoria. */
export class RegistarPagamentoNota extends CasoDeUsoCobranca {
  async executar(u, id, { paga, data }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const antes = await uow.notaParaAlterar(id);
      if (!antes) throw naoEncontrado('Nota de cobrança');
      // Um dia de folga: o navegador (em Angola, UTC+1) já pode estar no dia seguinte ao do servidor (UTC)
      const mudanca = NotaCobrancaEscola.daLinha(antes).registarPagamento({ paga, data, hoje: this.relogio.hoje(), limite: this.relogio.amanha() });
      await uow.registarPagamento(id, mudanca, u.id);
      const r = await this.nota(uow, id);
      eventos.registar(new DadosAlterados({ id: u.id, escolaId: antes.escola_id }, {
        entidade: 'nota_cobranca', entidadeId: id, accao: paga ? 'nota_cobranca_paga' : 'nota_cobranca_por_pagar',
        antes: { estado: antes.estado, pagoEm: antes.pago_em ? String(antes.pago_em).slice(0, 10) : null },
        depois: { estado: r.estado, pagoEm: r.pagoEm, numero: r.numeroTexto, total: r.total },
      }));
      return r;
    });
  }
}

/** A nota de cobrança em PDF, dirigida à escola: { nome, buffer }. */
export class NotaCobrancaPdf extends CasoDeUsoCobranca {
  async executar(id) {
    const n = await this.nota(this.consultas, id);
    const escola = await this.cabecalho.dadosEscola(this.ligacao, n.escolaId);
    return { nome: `nota-cobranca-${n.numero}-${n.ano}.pdf`, buffer: await this.pdf.notaCobranca({ ...n, escola, hoje: this.relogio.hoje() }) };
  }
}

/**
 * Tudo o que os administradores da plataforma fizeram, em todas as escolas e na própria plataforma (o mais
 * recente primeiro). O que fizeram numa escola também está na auditoria dessa escola, para o director ver.
 */
export class AuditoriaPlataforma extends CasoDeUsoCobranca {
  executar(filtros) { return this.consultas.auditoriaDosAdministradores(filtros); }
}
