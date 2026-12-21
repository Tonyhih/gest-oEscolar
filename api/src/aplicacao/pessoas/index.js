// Casos de uso das pessoas da escola (Fase 3): raiz de composição do módulo. Cada pedido monta os seus
// sobre a ligação do pedido (req.bd), já no ContextoEscola do utilizador. O que outros módulos usam (ficha
// do aluno, inserir aluno e encarregado, encarregado por telefone) está em partilhado.js.
import { RepositorioPessoas } from '../../repositorios/RepositorioPessoas.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import { ListarAlunos, ObterAluno, CriarAluno, ActualizarAluno, DefinirEncarregados } from './Alunos.js';
import { ListarEncarregados, CriarEncarregado, ListarProfessores, CriarProfessor, ActualizarProfessor } from './EncarregadosProfessores.js';

export {
  ListarAlunos, ObterAluno, CriarAluno, ActualizarAluno, DefinirEncarregados,
  ListarEncarregados, CriarEncarregado, ListarProfessores, CriarProfessor, ActualizarProfessor,
};
export { obterAluno, inserirAluno, inserirEncarregadoPrincipal, encarregadoPorTelefone } from './partilhado.js';

/** As dependências dos casos de uso das pessoas, sobre a ligação do pedido. */
export function dependenciasPessoas(ligacao) {
  return {
    repositorio: new RepositorioPessoas(ligacao, ligacao.contexto),
    auditoria: { registar: (executor, u, registo) => registar(executor ?? ligacao, u, registo) },
  };
}

/** Os casos de uso das pessoas de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoPessoas(ligacao) {
  const deps = dependenciasPessoas(ligacao);
  return {
    get listarAlunos() { return new ListarAlunos(deps); },
    get obterAluno() { return new ObterAluno(deps); },
    get criarAluno() { return new CriarAluno(deps); },
    get actualizarAluno() { return new ActualizarAluno(deps); },
    get definirEncarregados() { return new DefinirEncarregados(deps); },
    get listarEncarregados() { return new ListarEncarregados(deps); },
    get criarEncarregado() { return new CriarEncarregado(deps); },
    get listarProfessores() { return new ListarProfessores(deps); },
    get criarProfessor() { return new CriarProfessor(deps); },
    get actualizarProfessor() { return new ActualizarProfessor(deps); },
  };
}
