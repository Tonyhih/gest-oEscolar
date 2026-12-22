import { camel } from '../../util/sql.js';
import { naoEncontrado, regra } from '../../middleware/erros.js';
import { Direccao, PERFIS_EQUIPA } from '../../dominio/plataforma/index.js';
import { Equipa } from '../../dominio/equipa/index.js';
import { publico } from '../../vistas/utilizadores/publico.js';
import { CasoDeUsoPlataforma, lerPedidoAssinado } from './CasoDeUsoPlataforma.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

const EXTENSOES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** RF02: conta do director. A palavra-passe provisória só é devolvida nesta resposta. */
export class CriarDirector extends CasoDeUsoPlataforma {
  async executar(u, escolaId, { nome, email, telefone }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      await this.exigirEscola(uow, escolaId);
      Direccao.exigirSemDirector(await uow.directoresActivos(escolaId));
      if (telefone) Equipa.exigirTelefoneLivre(telefone, await uow.telefonesOcupados([telefone]));
      const { palavraPasseProvisoria, hash } = await this.provisoria();
      const director = await uow.inserirUtilizador({
        escola_id: escolaId, nome, email, telefone: telefone ?? null, perfil: 'director', palavra_passe_hash: hash, trocar_palavra_passe: true,
      });
      eventos.registar(new DadosAlterados(u, { entidade: 'utilizador', entidadeId: director.id, accao: 'criar_director' }));
      return { utilizador: publico(director), palavraPasseProvisoria };
    });
  }
}

/**
 * Para mudar de director: o director actual e as pessoas activas da equipa que o podem substituir. Só nome,
 * função e nome de utilizador (4 números): o administrador não precisa de mais dados pessoais.
 */
export class EquipaDaEscola extends CasoDeUsoPlataforma {
  async executar(escolaId) {
    const escola = await this.exigirEscola(this.consultas, escolaId);
    const linhas = await this.consultas.pessoasActivas(escolaId, ['director', ...PERFIS_EQUIPA]);
    const pessoa = (r) => ({ id: r.id, nome: r.nome, perfil: r.perfil, nomeUtilizador: r.nome_utilizador ?? null });
    return {
      escola: { id: escola.id, nome: escola.nome },
      directores: linhas.filter((r) => r.perfil === 'director').map(pessoa),
      equipa: linhas.filter((r) => r.perfil !== 'director').map(pessoa),
    };
  }
}

/**
 * Mudar de director: uma pessoa activa da equipa ou uma conta nova. O novo director recebe uma palavra-passe
 * provisória (mostrada uma só vez); o anterior fica desactivado ou com outra função, e as sessões abertas
 * terminam. Fica na auditoria da escola.
 */
export class MudarDirector extends CasoDeUsoPlataforma {
  async executar(u, escolaId, { novo, anterior }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      // FOR UPDATE: duas trocas ao mesmo tempo na mesma escola esperam uma pela outra
      await this.exigirEscola(uow, escolaId, { bloquear: true });
      const antigos = await uow.directoresActivos(escolaId);
      const { palavraPasseProvisoria, hash } = await this.provisoria();
      let director;
      let funcaoAnterior = null;
      if (novo.utilizadorId) {
        Direccao.exigirNovoDirector(antigos, novo.utilizadorId);
        const pessoa = await uow.pessoaActivaDaEquipa(novo.utilizadorId, escolaId, PERFIS_EQUIPA);
        if (!pessoa) throw regra('Escolha uma pessoa activa da equipa desta escola.');
        funcaoAnterior = pessoa.perfil;
        director = await uow.promoverADirector(pessoa.id, hash);
      } else {
        if (novo.telefone) Equipa.exigirTelefoneLivre(novo.telefone, await uow.telefonesOcupados([novo.telefone]));
        director = await uow.inserirUtilizador({
          escola_id: escolaId, nome: novo.nome, email: novo.email, telefone: novo.telefone ?? null,
          perfil: 'director', palavra_passe_hash: hash, trocar_palavra_passe: true,
        });
      }
      for (const a of antigos) {
        if (anterior === 'desactivar') {
          await uow.desactivar(a.id);
        } else {
          await uow.mudarPerfil(a.id, anterior);
          if (anterior === 'professor') await uow.garantirFichaDeProfessor(escolaId, a.id);
        }
      }
      const anteriores = antigos.map((a) => ({ id: a.id, nome: a.nome, ficou: anterior }));
      this.registarNaEscola(eventos, u, escolaId, {
        entidade: 'utilizador', entidadeId: director.id, accao: 'mudar_director',
        antes: { directores: anteriores.map(({ id, nome }) => ({ id, nome })) },
        depois: { director: { id: director.id, nome: director.nome, funcaoAnterior }, anteriorFica: anterior },
      });
      return { utilizador: publico(director), palavraPasseProvisoria, anteriores };
    });
  }
}

/** Nota de pedido de redefinição da palavra-passe, com o director e a escola, para assinar e carimbar. */
export class NotaPedidoPalavraPasse extends CasoDeUsoPlataforma {
  async executar(escolaId, { utilizadorId } = {}) {
    await this.exigirEscola(this.consultas, escolaId);
    const director = Direccao.alvoDaRedefinicao(await this.consultas.directoresActivos(escolaId), utilizadorId);
    return this.pdf.pedidoPalavraPasseDirector({
      escola: await this.cabecalho.dadosEscola(this.ligacao, escolaId), hoje: this.relogio.hoje(),
      director: { nome: director.nome, email: director.email, nomeUtilizador: director.nome_utilizador },
    });
  }
}

/**
 * Redefinir a palavra-passe do director quando ele a pede (com o pedido assinado, obrigatório se o
 * administrador o definiu). Gera uma provisória nova, desbloqueia a entrada e fica na auditoria da escola.
 */
export class RedefinirPalavraPasseDirector extends CasoDeUsoPlataforma {
  async executar(u, escolaId, { utilizadorId, pedido } = {}) {
    const anexo = pedido ? lerPedidoAssinado(pedido.ficheiro) : null;
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      Direccao.exigirPedidoSeObrigatorio(Boolean(anexo), await uow.pedidoAssinadoObrigatorio());
      await this.exigirEscola(uow, escolaId);
      const alvo = Direccao.alvoDaRedefinicao(await uow.directoresActivos(escolaId), utilizadorId);
      const guardado = anexo && await uow.guardarPedidoAssinado({
        escolaId, directorId: alvo.id, tipo: anexo.tipo, base64: anexo.bytes.toString('base64'), nome: pedido.nome ?? null, anexadoPor: u.id,
      });
      const { palavraPasseProvisoria, hash } = await this.provisoria();
      const director = await uow.redefinirPalavraPasse(alvo.id, hash);
      const chaves = [alvo.email && this.tentativas.chaveEntrada('email', alvo.email),
        alvo.nome_utilizador && this.tentativas.chaveEntrada('utilizador', alvo.nome_utilizador)].filter(Boolean);
      if (chaves.length) await this.tentativas.limparFalhas(uow.cliente, chaves);
      this.registarNaEscola(eventos, u, escolaId, {
        entidade: 'utilizador', entidadeId: director.id, accao: 'redefinir_palavra_passe_director',
        depois: { director: { id: director.id, nome: director.nome }, pedidoAssinado: guardado?.id ?? null },
      });
      return { utilizador: publico(director), palavraPasseProvisoria, pedido: guardado ? { id: guardado.id, anexadoEm: guardado.anexado_em } : null };
    });
  }
}

/** Pedidos assinados já anexados nesta escola (o mais recente primeiro), sem o ficheiro. */
export class ListarPedidosAssinados extends CasoDeUsoPlataforma {
  async executar(escolaId) {
    await this.exigirEscola(this.consultas, escolaId);
    return (await this.consultas.pedidosAssinados(escolaId)).map(camel);
  }
}

/** O ficheiro de um pedido assinado: { tipo, nome, bytes }. */
export class ObterPedidoAssinado extends CasoDeUsoPlataforma {
  async executar(escolaId, pedidoId) {
    const p = await this.consultas.pedidoAssinado(pedidoId, escolaId);
    if (!p) throw naoEncontrado('Pedido');
    const dia = new Date(p.anexado_em).toISOString().slice(0, 10);
    return { tipo: p.tipo, nome: `pedido-palavra-passe-director-${dia}.${EXTENSOES[p.tipo]}`, bytes: Buffer.from(p.b64.replace(/\s/g, ''), 'base64') };
  }
}
