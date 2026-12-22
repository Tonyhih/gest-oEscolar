// Raiz de composição dos observadores dos eventos do domínio (Fase 4). Um só publicador para a aplicação, montado e
// fixado aqui; as raízes de composição dos módulos passam-no aos seus repositórios:
//
//   new RepositorioNotas(ligacao, ligacao.contexto, { publicador });
//
// Observadores: a auditoria (F4.2, todos os eventos) e os avisos às famílias (F4.3, um evento de cada vez).
//
// Não importa aplicacao/avisos/index.js (que importa este ficheiro): o notificador monta-se aqui com as suas peças.
import { PublicadorEventos } from '../../dominio/partilhado/eventos.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import { ConsultasAvisos } from '../../repositorios/RepositorioAvisos.js';
import { criarAvisos } from '../../dominio/avisos/index.js';
import { dataCurta, kwanzas } from '../../util/extenso.js';
import { NotificadorDeAvisos } from '../avisos/Notificador.js';
import { ObservadorAuditoria } from './ObservadorAuditoria.js';
import { ObservadorAvisos } from './ObservadorAvisos.js';

export { ObservadorAuditoria, ObservadorAvisos };

const textosDosAvisos = criarAvisos({ dataCurta, kwanzas });

/** O notificador dos avisos sobre o cliente da transacção da operação. */
export const notificadorDeAvisos = (cliente) => new NotificadorDeAvisos(ConsultasAvisos.de(cliente), textosDosAvisos);

/** Monta um publicador com os observadores da aplicação (os testes montam o seu, com observadores falsos). */
export function criarPublicador({ registarAuditoria = registar, notificador = notificadorDeAvisos } = {}) {
  const p = new PublicadorEventos();
  new ObservadorAvisos(notificador).subscreverEm(p);
  return p.subscrever('*', new ObservadorAuditoria(registarAuditoria)).fixar();
}

/** O publicador da aplicação. */
export const publicador = criarPublicador();
