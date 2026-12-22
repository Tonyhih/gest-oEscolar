// Casos de uso das matrículas (fase 4 da arquitectura-alvo, docs/08). Cada pedido monta os seus sobre a
// ligação do pedido (req.bd), que já está no ContextoEscola do utilizador.
import { RepositorioMatriculas } from '../../repositorios/RepositorioMatriculas.js';
import { publicador } from '../observadores/index.js';
import { inserirAluno, inserirEncarregadoPrincipal } from '../pessoas/partilhado.js';
import { casosDeUsoAcessos } from '../acessos/index.js';
import { ListarMatriculas } from './ListarMatriculas.js';
import { Matricular } from './Matricular.js';
import { ConfirmarMatricula } from './ConfirmarMatricula.js';
import { MudarTurma } from './MudarTurma.js';
import { AnularMatricula, DesistirMatricula } from './TerminarMatricula.js';
import { MatricularNovo } from './MatricularNovo.js';
import { ImportarMatriculas } from './ImportarMatriculas.js';

export { ListarMatriculas, Matricular, ConfirmarMatricula, MudarTurma, AnularMatricula, DesistirMatricula,
  MatricularNovo, ImportarMatriculas };

export function dependenciasMatriculas(ligacao) {
  return {
    // Os eventos das matrículas vão para a auditoria pelo observador, na mesma transacção (F4.2)
    repositorio: new RepositorioMatriculas(ligacao, ligacao.contexto, { publicador }),
    pessoas: { inserirAluno, inserirEncarregadoPrincipal },
    // O código de acesso do encarregado nasce com a matrícula, dentro da transacção dela
    acessos: {
      codigoNaMatricula: (cliente, u, chave, encarregadoId, eventos) =>
        casosDeUsoAcessos(ligacao, { chave }).codigoNaMatricula.executar(cliente, u, encarregadoId, eventos),
    },
  };
}

/** Os casos de uso das matrículas de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoMatriculas(ligacao) {
  const deps = dependenciasMatriculas(ligacao);
  return {
    get listar() { return new ListarMatriculas(deps); },
    get matricular() { return new Matricular(deps); },
    get confirmar() { return new ConfirmarMatricula(deps); },
    get mudarTurma() { return new MudarTurma(deps); },
    get anular() { return new AnularMatricula(deps); },
    get desistir() { return new DesistirMatricula(deps); },
    get matricularNovo() { return new MatricularNovo(deps); },
    get importar() { return new ImportarMatriculas(deps); },
  };
}
