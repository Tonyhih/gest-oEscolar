// Casos de uso do horário automático (RF119): raiz de composição do módulo, sobre a ligação do pedido (req.bd).
import { RepositorioHorario } from '../../repositorios/RepositorioHorario.js';
import { publicador } from '../observadores/index.js';
import { ObterHorario, GravarHorario } from './Horario.js';

export { ObterHorario, GravarHorario };

export function casosDeUsoHorario(ligacao) {
  const deps = { repositorio: new RepositorioHorario(ligacao, ligacao.contexto, { publicador }) };
  return {
    get obter() { return new ObterHorario(deps); },
    get gravar() { return new GravarHorario(deps); },
  };
}
