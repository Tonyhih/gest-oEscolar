// Casos de uso dos comunicados livres: raiz de composição do módulo. Cada pedido monta os seus sobre a ligação
// do pedido (req.bd), já no ContextoEscola do utilizador.
import { RepositorioComunicados } from '../../repositorios/RepositorioComunicados.js';
import { publicador } from '../observadores/index.js';
import { alunosPermitidos } from '../portal/partilhado.js';
import { camel } from '../../util/sql.js';
import {
  ListarComunicados, CriarComunicado, ObterComunicado, EditarComunicado, PublicarComunicado,
  ArquivarComunicado, LeiturasComunicado, ComunicadosDoPortal, MarcarComunicadosLidos,
} from './Comunicados.js';

export {
  ListarComunicados, CriarComunicado, ObterComunicado, EditarComunicado, PublicarComunicado,
  ArquivarComunicado, LeiturasComunicado, ComunicadosDoPortal, MarcarComunicadosLidos,
};

/** As dependências dos casos de uso dos comunicados, sobre a ligação do pedido. */
export function dependenciasComunicados(ligacao) {
  return {
    repositorio: new RepositorioComunicados(ligacao, ligacao.contexto, { publicador }),
    portal: { alunosPermitidos: (u) => alunosPermitidos(ligacao, u) },
    camel,
  };
}

/** Os casos de uso dos comunicados de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoComunicados(ligacao) {
  const deps = dependenciasComunicados(ligacao);
  return {
    get listar() { return new ListarComunicados(deps); },
    get criar() { return new CriarComunicado(deps); },
    get obter() { return new ObterComunicado(deps); },
    get editar() { return new EditarComunicado(deps); },
    get publicar() { return new PublicarComunicado(deps); },
    get arquivar() { return new ArquivarComunicado(deps); },
    get leituras() { return new LeiturasComunicado(deps); },
    get doPortal() { return new ComunicadosDoPortal(deps); },
    get marcarLidos() { return new MarcarComunicadosLidos(deps); },
  };
}
