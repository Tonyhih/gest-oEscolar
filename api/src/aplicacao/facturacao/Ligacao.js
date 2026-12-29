import { EsperaDoPedido } from '../../dominio/facturacao/index.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { conflito, naoEncontrado, regra } from '../../dominio/partilhado/erros.js';
import { CasoDeUsoFacturacao } from './CasoDeUsoFacturacao.js';

const DIA_MS = 24 * 60 * 60 * 1000;
/** Quantos pagamentos à espera se mostram um a um. */
const NA_LISTA = 50;
const comoRegra = (erro) => { if (erro.name === 'FalhaDaFacturacao') throw regra(erro.message); throw erro; };

/** A página do director: a que empresa a escola está ligada, o que falta e o que está à espera. */
export class VerFacturacao extends CasoDeUsoFacturacao {
  async executar(u) {
    const e = await this.escolaActiva(u);
    const agora = this.agora();
    const espera = await this.consultas.contagem(u.escolaId, new Date(agora.getTime() - 3 * DIA_MS));
    const itens = espera.por_enviar ? await this.consultas.espera(u.escolaId, NA_LISTA) : [];
    const { actual, falha } = await this.#deLa(e);
    return {
      configurada: Boolean(this.pjf), estado: e.estado, ligadaEm: e.ligada_em, desligadaEm: e.desligada_em,
      empresa: actual?.empresa ?? (e.empresa_nome ? { nome: e.empresa_nome, nif: null } : null),
      situacao: actual ? { podeFacturar: actual.podeFacturar, emFalta: actual.emFalta, rubricasSemIva: actual.rubricasSemIva, ensaio: actual.ensaio } : e.situacao,
      falha: falha ?? e.falha,
      estabelecimento: e.estabelecimento_id ? { id: e.estabelecimento_id, nome: e.estabelecimento_nome } : null,
      estabelecimentos: actual?.estabelecimentos ?? [],
      conferencia: e.conferencia,
      espera: {
        porEnviar: espera.por_enviar, atrasados: espera.atrasados,
        itens: itens.map((p) => ({ id: p.id, tipo: p.tipo, recibo: p.recibo, valor: Number(p.valor_total), alunoId: p.aluno_id, aluno: p.aluno, desde: p.criado_em, falha: p.falha,
          atrasado: EsperaDoPedido.atrasado(p.criado_em, agora) })),
      },
    };
  }

  async #deLa(e) {
    if (!this.pjf || e.estado !== 'ligada') return {};
    await this.pausar();
    try { return { actual: await this.pjf.estado(e.ligacao_id), falha: null }; } catch (erro) {
      if (erro.name !== 'FalhaDaFacturacao') throw erro;
      return { falha: erro.message };
    }
  }
}

/** Para quem trata dos pagamentos: quantos estão sem factura e há quanto tempo. */
export class AvisoDaFacturacao extends CasoDeUsoFacturacao {
  async executar(u) {
    const e = await this.escolaActiva(u);
    const espera = await this.consultas.contagem(u.escolaId, new Date(this.agora().getTime() - 3 * DIA_MS));
    return { estado: e.estado, porEnviar: espera.por_enviar, atrasados: espera.atrasados };
  }
}

/** Liga a escola à empresa, com o código que o responsável pediu na PJ Facturação. */
export class LigarEscola extends CasoDeUsoFacturacao {
  async executar(u, { codigo }) {
    this.exigirConfigurada();
    const antes = await this.escolaActiva(u);
    if (antes.estado === 'ligada') throw conflito('Esta escola já está ligada à PJ Facturação. Desligue-a primeiro.');
    const nome = await this.consultas.nomeDaEscola(u.escolaId);
    await this.pausar();
    const ligacaoId = await this.pjf.associar({ codigo, referencia: u.escolaId, nome }).catch(comoRegra);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      await uow.ligar(u.escolaId, { ligacaoId, utilizadorId: u.id });
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'ligar_facturacao' }));
    });
    // Já com a empresa, a loja (se só houver uma), as rubricas e o que tenha ficado à espera
    await this.consultas.apressar(u.escolaId, { agora: this.agora(), caducados: new Date(this.agora().getTime() - EsperaDoPedido.ATE_CADUCAR_MS) });
    await this.pausar();
    await this.tratar(u.escolaId);
  }
}

/** Deixa de pedir facturas. O que já foi pedido e as facturas passadas ficam. */
export class DesligarEscola extends CasoDeUsoFacturacao {
  async executar(u) {
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      const e = await this.escolaActiva(u, uow, { bloquear: true });
      if (!['ligada', 'cortada'].includes(e.estado)) throw conflito('Esta escola não está ligada à PJ Facturação.');
      await uow.desligar(u.escolaId, 'desligada');
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'desligar_facturacao', antes: { empresa: e.empresa_nome } }));
    });
  }
}

/** Em que estabelecimento da empresa se passam as facturas desta escola. Vale para as que ainda não saíram. */
export class EscolherEstabelecimento extends CasoDeUsoFacturacao {
  async executar(u, { estabelecimento: id }) {
    this.exigirConfigurada();
    const e = await this.escolaActiva(u);
    if (e.estado !== 'ligada') throw conflito('Esta escola não está ligada à PJ Facturação.');
    await this.pausar();
    const escolhido = (await this.pjf.estado(e.ligacao_id).catch(comoRegra)).estabelecimentos.find((x) => x.id === id);
    if (!escolhido) throw naoEncontrado('Estabelecimento');
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      await uow.escolherEstabelecimento(u.escolaId, escolhido);
      eventos.registar(new DadosAlterados(u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'estabelecimento_facturacao', antes: { estabelecimento: e.estabelecimento_nome }, depois: { estabelecimento: escolhido.nome } }));
    });
    await this.pausar();
    await this.tratar(u.escolaId);
  }
}

/** Não esperar pela próxima tentativa: depois de escolher um IVA que faltava, por exemplo. */
export class TentarAgora extends CasoDeUsoFacturacao {
  async executar(u) {
    this.exigirConfigurada();
    await this.escolaActiva(u);
    const agora = this.agora();
    await this.consultas.apressar(u.escolaId, { agora, caducados: new Date(agora.getTime() - EsperaDoPedido.ATE_CADUCAR_MS) });
    await this.pausar();
    await this.tratar(u.escolaId);
  }
}

/** O interruptor de uma escola, que é só da administração da plataforma. Desligado, os pagamentos registam-se como sempre. */
export class LigarInterruptor extends CasoDeUsoFacturacao {
  async executar(u, escolaId, { activa }) {
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      if (!(await uow.nomeDaEscola(escolaId))) throw naoEncontrado('Escola');
      const antes = await uow.escola(escolaId, { bloquear: true });
      await uow.ligarInterruptor(escolaId, activa);
      // Com a escola como autor, para o director o ver na auditoria dela
      eventos.registar(new DadosAlterados({ id: u.id, escolaId }, { entidade: 'escola', entidadeId: escolaId, accao: 'interruptor_facturacao', antes: { activa: antes?.activa ?? false }, depois: { activa } }));
    });
    return { id: escolaId, facturacao: activa };
  }
}
