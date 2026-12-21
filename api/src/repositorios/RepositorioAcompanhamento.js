import { RepositorioBase } from './RepositorioBase.js';

/** Datas do pg (Date à meia-noite local ou texto) em AAAA-MM-DD. */
function data(v) {
  if (!v || typeof v === 'string') return v ? v.slice(0, 10) : null;
  return new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

/**
 * O SQL do acompanhamento pedagógico da escola (Fase 3): turmas do ano activo, células do lançamento, MT, alunos
 * e faltas de um trimestre. Responsabilidade única: só ler; os cálculos estão no domínio (Acompanhamento).
 */
export class ConsultasAcompanhamento {
  #q;

  constructor(q) { this.#q = q; }

  async #um(sql, p) { return (await this.#q(sql, p))[0]; }

  anoActivo(escolaId) { return this.#um('SELECT id, designacao FROM anos_lectivos WHERE escola_id = $1 AND activo', [escolaId]); }

  /** Os trimestres do ano com as datas em AAAA-MM-DD e se estão abertos agora. */
  async trimestres(anoId) {
    return (await this.#q('SELECT numero, inicio, fim, trimestre_aberto(ano_lectivo_id, numero) AS aberto FROM trimestres WHERE ano_lectivo_id = $1 ORDER BY numero', [anoId]))
      .map((t) => ({ numero: t.numero, inicio: data(t.inicio), fim: data(t.fim), aberto: t.aberto }));
  }

  /** As turmas activas do ano, com as regras da classe, se o trimestre está publicado e quantos alunos activos têm. */
  turmas(escolaId, anoId, trimestre) {
    return this.#q(`
    SELECT t.id, t.nome, t.turno, t.classe_id, t.curso_id, cu.sigla AS curso_sigla, cc.codigo AS classe_codigo,
           cc.designacao AS classe, cc.ordem, c.nota_minima_aprovacao, c.minimo_negativa, c.max_negativas, c.classe_de_exame,
           (c.avaliacao_qualitativa OR c.apenas_estagio) AS sem_notas,
           EXISTS (SELECT 1 FROM publicacoes p WHERE p.turma_id = t.id AND p.trimestre = $3) AS publicado,
           (SELECT count(*)::int FROM matriculas m WHERE m.turma_id = t.id AND m.estado = 'activa') AS alunos
    FROM turmas t JOIN classes c ON c.id = t.classe_id JOIN classes_catalogo cc ON cc.codigo = c.codigo
    LEFT JOIN cursos cu ON cu.id = t.curso_id
    WHERE t.escola_id = $1 AND t.ano_lectivo_id = $2 AND t.estado = 'activo'
    ORDER BY cc.ordem, t.nome, t.turno`, [escolaId, anoId, trimestre]);
  }

  /** Cada disciplina do plano de cada turma, com o professor e quantos alunos já têm MT no trimestre. */
  celulasDoLancamento(turmas, trimestre) {
    return this.#q(`
    SELECT t.id AS turma_id, d.id, d.sigla, d.nome, pd.chave,
           us.id AS professor_utilizador, us.nome AS professor, us.telefone AS professor_telefone,
           (SELECT count(*)::int FROM notas nt JOIN matriculas m ON m.id = nt.matricula_id AND m.estado = 'activa'
            WHERE m.turma_id = t.id AND nt.disciplina_id = d.id AND nt.trimestre = $2 AND nt.mt IS NOT NULL) AS com_media
    FROM turmas t
    JOIN planos_curriculares pc ON pc.classe_id = t.classe_id AND pc.curso_id IS NOT DISTINCT FROM t.curso_id
    JOIN plano_disciplinas pd ON pd.plano_id = pc.id JOIN disciplinas d ON d.id = pd.disciplina_id
    LEFT JOIN atribuicoes at ON at.turma_id = t.id AND at.disciplina_id = d.id
    LEFT JOIN professores p ON p.id = at.professor_id LEFT JOIN utilizadores us ON us.id = p.utilizador_id
    WHERE t.id = ANY($1::uuid[])
    ORDER BY d.nome`, [turmas, trimestre]);
  }

  /** As MT do trimestre dos alunos activos das turmas (como números). */
  async mts(turmas, trimestre) {
    return (await this.#q(`
    SELECT nt.matricula_id, m.turma_id, nt.disciplina_id, d.sigla, d.nome, nt.mt
    FROM notas nt JOIN matriculas m ON m.id = nt.matricula_id AND m.estado = 'activa'
    JOIN disciplinas d ON d.id = nt.disciplina_id
    WHERE m.turma_id = ANY($1::uuid[]) AND nt.trimestre = $2 AND nt.mt IS NOT NULL`, [turmas, trimestre]));
  }

  async limiteFaltas(escolaId) {
    return (await this.#um('SELECT limite_aviso_faltas FROM escolas WHERE id = $1', [escolaId])).limite_aviso_faltas;
  }

  alunosActivos(turmas) {
    return this.#q(`
    SELECT m.id AS matricula, m.turma_id, a.id, a.nome, a.numero_processo
    FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
    WHERE m.turma_id = ANY($1::uuid[]) AND m.estado = 'activa' ORDER BY a.nome`, [turmas]);
  }

  /** As disciplinas-chave de cada turma, como «turma:disciplina». */
  async chaves(turmas) {
    return new Set((await this.#q(`
    SELECT t.id || ':' || pd.disciplina_id AS k FROM turmas t
    JOIN planos_curriculares pc ON pc.classe_id = t.classe_id AND pc.curso_id IS NOT DISTINCT FROM t.curso_id
    JOIN plano_disciplinas pd ON pd.plano_id = pc.id WHERE t.id = ANY($1::uuid[]) AND pd.chave`, [turmas])).map((r) => r.k));
  }

  /** Faltas injustificadas e disciplinares do trimestre por matrícula e disciplina. */
  faltas(turmas, trimestre) {
    return this.#q(`
    SELECT f.matricula_id AS matricula, d.sigla,
           count(*) FILTER (WHERE f.estado = 'injustificada' AND f.tipo <> 'disciplinar')::int AS injustificadas,
           count(*) FILTER (WHERE f.tipo = 'disciplinar')::int AS disciplinares
    FROM faltas f JOIN matriculas m ON m.id = f.matricula_id AND m.estado = 'activa' JOIN disciplinas d ON d.id = f.disciplina_id
    WHERE m.turma_id = ANY($1::uuid[]) AND f.trimestre = $2 AND f.estado <> 'anulada'
    GROUP BY f.matricula_id, d.sigla ORDER BY d.sigla`, [turmas, trimestre]);
  }
}

/** Repositório do acompanhamento (Fase 3, só leitura). Princípio: responsabilidade única e substituição de Liskov. */
export class RepositorioAcompanhamento extends RepositorioBase {
  #consultas = new ConsultasAcompanhamento((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }
}
