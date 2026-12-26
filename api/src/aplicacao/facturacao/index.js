// Casos de uso da facturação electrónica: raiz de composição do módulo. Cada pedido monta os seus sobre a ligação do
// pedido (req.bd), já no ContextoEscola do utilizador.
import { RepositorioFacturacao } from '../../repositorios/RepositorioFacturacao.js';
import { publicador } from '../observadores/index.js';
import { ObterDadosFiscais } from './ObterDadosFiscais.js';
import { GravarDadosFiscais } from './GravarDadosFiscais.js';
import { CriarEstabelecimento } from './CriarEstabelecimento.js';
import { ActualizarEstabelecimento } from './ActualizarEstabelecimento.js';
import { ListarRubricasFiscais } from './ListarRubricasFiscais.js';
import { GravarRubricasFiscais } from './GravarRubricasFiscais.js';
import { RegistarSerie } from './RegistarSerie.js';
import { Numeracao } from './Numeracao.js';

export { ObterDadosFiscais, GravarDadosFiscais, CriarEstabelecimento, ActualizarEstabelecimento, ListarRubricasFiscais, GravarRubricasFiscais,
  RegistarSerie, Numeracao };

const UM_DIA = 24 * 60 * 60 * 1000;

/** As dependências dos casos de uso da facturação, sobre a ligação do pedido. */
export function dependenciasFacturacao(ligacao) {
  return {
    repositorio: new RepositorioFacturacao(ligacao, ligacao.contexto, { publicador }),
    relogio: { limite: () => new Date(Date.now() + UM_DIA).toISOString().slice(0, 10) },
  };
}

/** Os casos de uso da facturação de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoFacturacao(ligacao) {
  const deps = dependenciasFacturacao(ligacao);
  return {
    get obter() { return new ObterDadosFiscais(deps); },
    get gravar() { return new GravarDadosFiscais(deps); },
    get criarEstabelecimento() { return new CriarEstabelecimento(deps); },
    get actualizarEstabelecimento() { return new ActualizarEstabelecimento(deps); },
    get rubricas() { return new ListarRubricasFiscais(deps); },
    get gravarRubricas() { return new GravarRubricasFiscais(deps); },
    get registarSerie() { return new RegistarSerie(deps); },
  };
}
