// Casos de uso do horário automático (RF119, RF120): raiz de composição do módulo, sobre a ligação do pedido (req.bd).
import { RepositorioHorario } from '../../repositorios/RepositorioHorario.js';
import { publicador } from '../observadores/index.js';
import { dadosEscola } from '../cabecalho/index.js';
import { geradorPdf } from '../../pdf/gerador.js';
import { alunosPermitidos } from '../portal/partilhado.js';
import { ConsultasPortal } from '../../repositorios/RepositorioPortal.js';
import { ObterHorario, GravarHorario, GravarHoras, GravarRegrasDisciplinas, GravarEspacos, PublicarHorario, RetirarHorario, HorarioPdf, HorarioDoProfessor, HorarioDoAluno } from './Horario.js';

export { ObterHorario, GravarHorario, GravarHoras, GravarRegrasDisciplinas, GravarEspacos, PublicarHorario, RetirarHorario, HorarioPdf, HorarioDoProfessor, HorarioDoAluno };

const relogio = { hoje: () => new Date().toISOString().slice(0, 10) };

export function casosDeUsoHorario(ligacao) {
  const deps = {
    repositorio: new RepositorioHorario(ligacao, ligacao.contexto, { publicador }),
    relogio,
    ligacao,
    cabecalho: { dadosEscola },
    pdf: { horario: geradorPdf(ligacao).horario },
    portal: {
      alunosPermitidos: (u) => alunosPermitidos(ligacao, u),
      matriculaActiva: (alunoId) => ConsultasPortal.de(ligacao).matriculaActiva(alunoId),
    },
  };
  return {
    get obter() { return new ObterHorario(deps); },
    get gravar() { return new GravarHorario(deps); },
    get gravarHoras() { return new GravarHoras(deps); },
    get gravarRegrasDisciplinas() { return new GravarRegrasDisciplinas(deps); },
    get gravarEspacos() { return new GravarEspacos(deps); },
    get publicar() { return new PublicarHorario(deps); },
    get retirar() { return new RetirarHorario(deps); },
    get pdf() { return new HorarioPdf(deps); },
    get doProfessor() { return new HorarioDoProfessor(deps); },
    get doAluno() { return new HorarioDoAluno(deps); },
  };
}
