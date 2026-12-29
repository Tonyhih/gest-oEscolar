// Ligação à PJ Facturação (RF122), o outro programa que emite as facturas: os casos de uso do director e do portal, e o
// trabalho que corre por trás. Raiz de composição do módulo.
import { ConsultasFacturacao, RepositorioFacturacao } from '../../repositorios/RepositorioFacturacao.js';
import { ContextoEscola } from '../../infra/contexto-escola.js';
import { comContexto } from '../../infra/ligacao.js';
import { pjFacturacao } from '../../infra/facturacao/index.js';
import { alunosPermitidos, exigirPropinasVisiveis } from '../portal/partilhado.js';
import { publicador } from '../observadores/index.js';
import { AvisoDaFacturacao, DesligarEscola, EscolherEstabelecimento, LigarEscola, LigarInterruptor, TentarAgora, VerFacturacao } from './Ligacao.js';
import { PapelDaFactura, PapelDaFacturaNoPortal } from './Papel.js';
import { TrabalhadorDaFacturacao } from './TrabalhadorDaFacturacao.js';
import { Despertador } from './Despertador.js';

/** O trabalho por trás de um servidor, ainda parado; null se ele não tem a PJ Facturação configurada. */
export function criarDespertador(bd, { registo } = {}) {
  const pjf = pjFacturacao();
  if (!pjf) return null;
  const com = (contexto, fn) => comContexto(bd, contexto, (ligacao) => ligacao.transaccao((cliente) => fn(ConsultasFacturacao.de(cliente))));
  return new Despertador({ registo, trabalhador: new TrabalhadorDaFacturacao({ pjf, registo,
    naEscola: (escolaId, fn) => com(ContextoEscola.daEscola(escolaId), fn), geral: (fn) => com(ContextoEscola.sistema(), fn) }) });
}

/** Os casos de uso de um pedido. @param {any} ligacao @param {Despertador|null} [despertador] o do servidor */
export function casosDeUsoFacturacao(ligacao, despertador = null) {
  const deps = {
    repositorio: new RepositorioFacturacao(ligacao, ligacao.contexto, { publicador }),
    pjf: pjFacturacao(),
    pausar: () => ligacao.pausar(),
    tratar: async (escolaId) => { await despertador?.trabalhador.daEscola(escolaId, { perguntar: true }); despertador?.acordar(); },
    portal: { alunosPermitidos: (u) => alunosPermitidos(ligacao, u), exigirPropinasVisiveis: (u) => exigirPropinasVisiveis(ligacao, u) },
  };
  return {
    get ver() { return new VerFacturacao(deps); },
    get aviso() { return new AvisoDaFacturacao(deps); },
    get ligar() { return new LigarEscola(deps); },
    get desligar() { return new DesligarEscola(deps); },
    get escolherEstabelecimento() { return new EscolherEstabelecimento(deps); },
    get tentarAgora() { return new TentarAgora(deps); },
    get interruptor() { return new LigarInterruptor(deps); },
    get papel() { return new PapelDaFactura(deps); },
    get papelNoPortal() { return new PapelDaFacturaNoPortal(deps); },
  };
}
