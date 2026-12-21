// Raiz de composição dos observadores dos eventos do domínio (Fase 4). Um só publicador para a aplicação, montado e
// fixado aqui; as raízes de composição dos módulos passam-no aos seus repositórios:
//
//   new RepositorioNotas(ligacao, ligacao.contexto, { publicador });
//
// Os módulos passam para os eventos um de cada vez (F4.2): enquanto um módulo não passa, continua a chamar
// registar() directamente e o seu repositório não recebe o publicador.
import { PublicadorEventos } from '../../dominio/partilhado/eventos.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import { ObservadorAuditoria } from './ObservadorAuditoria.js';

export { ObservadorAuditoria };

/** Monta um publicador com os observadores da aplicação (os testes montam o seu, com observadores falsos). */
export function criarPublicador({ registarAuditoria = registar } = {}) {
  return new PublicadorEventos()
    .subscrever('*', new ObservadorAuditoria(registarAuditoria))
    .fixar();
}

/** O publicador da aplicação. */
export const publicador = criarPublicador();
