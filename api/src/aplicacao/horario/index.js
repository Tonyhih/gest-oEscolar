// Casos de uso do horário automático (RF119): raiz de composição do módulo, sobre a ligação do pedido (req.bd).
import { RepositorioHorario } from '../../repositorios/RepositorioHorario.js';
import { publicador } from '../observadores/index.js';
import { dadosEscola } from '../cabecalho/index.js';
import { geradorPdf } from '../../pdf/gerador.js';
import { ObterHorario, GravarHorario, HorarioPdf } from './Horario.js';

export { ObterHorario, GravarHorario, HorarioPdf };

const relogio = { hoje: () => new Date().toISOString().slice(0, 10) };

export function casosDeUsoHorario(ligacao) {
  const deps = {
    repositorio: new RepositorioHorario(ligacao, ligacao.contexto, { publicador }),
    relogio,
    ligacao,
    cabecalho: { dadosEscola },
    pdf: { horario: geradorPdf(ligacao).horario },
  };
  return {
    get obter() { return new ObterHorario(deps); },
    get gravar() { return new GravarHorario(deps); },
    get pdf() { return new HorarioPdf(deps); },
  };
}
