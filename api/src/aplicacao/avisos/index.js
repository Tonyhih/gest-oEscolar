// Casos de uso dos avisos (Fase 3): raiz de composição do módulo. Cada pedido monta os seus sobre a ligação do
// pedido (req.bd), já no ContextoEscola do utilizador. Os outros módulos criam avisos dentro das suas
// transacções com as funções no fim deste ficheiro.
import { RepositorioAvisos, ConsultasAvisos } from '../../repositorios/RepositorioAvisos.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import * as acompanhamento from '../acompanhamento/index.js';
import { alunosPermitidos } from '../portal/partilhado.js';
import { camel } from '../../util/sql.js';
import { dataCurta, kwanzas } from '../../util/extenso.js';
import { criarAvisos } from '../../dominio/avisos/index.js';
import { NotificadorDeAvisos } from './Notificador.js';
import {
  ListarAvisosPortal, MarcarAvisosPortalLidos, ListarAvisosEquipa, MarcarAvisosEquipaLidos, LembrarProfessores,
} from './Avisos.js';

export {
  NotificadorDeAvisos, ListarAvisosPortal, MarcarAvisosPortalLidos, ListarAvisosEquipa, MarcarAvisosEquipaLidos, LembrarProfessores,
};

const avisos = criarAvisos({ dataCurta, kwanzas });

const relogio = {
  hoje: () => new Date().toISOString().slice(0, 10),
  // Angola (UTC+1): o dia do lembrete
  hojeEmAngola: () => new Date(Date.now() + 3600000).toISOString().slice(0, 10),
};

/** As dependências dos casos de uso dos avisos, sobre a ligação do pedido. */
export function dependenciasAvisos(ligacao) {
  return {
    repositorio: new RepositorioAvisos(ligacao, ligacao.contexto),
    portal: { alunosPermitidos: (u) => alunosPermitidos(ligacao, u) },
    acompanhamento: { obter: (u, filtro) => acompanhamento.obter(ligacao, u, filtro) },
    auditoria: { registar: (executor, u, r) => registar(executor ?? ligacao, u, r) },
    relogio,
    avisos,
    camel,
  };
}

/** Os casos de uso dos avisos de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoAvisos(ligacao) {
  const deps = dependenciasAvisos(ligacao);
  return {
    get portal() { return new ListarAvisosPortal(deps); },
    get lerPortal() { return new MarcarAvisosPortalLidos(deps); },
    get equipa() { return new ListarAvisosEquipa(deps); },
    get lerEquipa() { return new MarcarAvisosEquipaLidos(deps); },
    get lembrarProfessores() { return new LembrarProfessores(deps); },
  };
}

// Para as transacções dos outros módulos (notas, faltas, finanças): `c` é o cliente da transacção deles.
const notificador = (c) => new NotificadorDeAvisos(ConsultasAvisos.de(c), avisos);
export const notasPublicadas = (c, escolaId, turmaId, trimestre) => notificador(c).notasPublicadas(escolaId, turmaId, trimestre);
export const verificarFaltas = (c, escolaId, disciplinaId, trimestre, matriculas) =>
  notificador(c).verificarFaltas(escolaId, disciplinaId, trimestre, matriculas);
export const faltaDisciplinar = (c, escolaId, falta) => notificador(c).faltaDisciplinar(escolaId, falta);
export const recibo = (c, escolaId, dados) => notificador(c).recibo(escolaId, dados);
