import { RepositorioBase } from './RepositorioBase.js';
import { SQL_ESTADO_ACESSO } from './sqlPartilhado.js';

/**
 * O SQL do painel do director de turma (Fase 3): trimestres, alunos, disciplinas do plano, avaliações, faltas, MT
 * e os contactos dos encarregados. Responsabilidade única: só ler; as regras estão no domínio (DireccaoTurma).
 */
export class ConsultasDireccaoTurma {
  #q;

  constructor(q) { this.#q = q; }

  /** Sobre uma ligação (os acessos ao portal, que ainda lêem por fora). */
  static de(bd) { return new ConsultasDireccaoTurma(async (sql, p) => (await bd.query(sql, p)).rows); }

  async #um(sql, p) { return (await this.#q(sql, p))[0]; }

  /** Os trimestres do ano, com se estão abertos para a turma e se ela já os publicou. */
  trimestres(anoLectivoId, turmaId) {
    return this.#q(`
    SELECT tr.numero, tr.inicio, tr.fim, trimestre_aberto(tr.ano_lectivo_id, tr.numero, $2::uuid) AS aberto,
           EXISTS (SELECT 1 FROM publicacoes p WHERE p.turma_id = $2 AND p.trimestre = tr.numero) AS publicado
    FROM trimestres tr WHERE tr.ano_lectivo_id = $1 ORDER BY tr.numero`, [anoLectivoId, turmaId]);
  }

  alunosActivos(turmaId) {
    return this.#q(`
    SELECT m.id AS matricula, a.id, a.nome, a.numero_processo FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
    WHERE m.turma_id = $1 AND m.estado = 'activa' ORDER BY a.nome`, [turmaId]);
  }

  /** Disciplinas do plano, com o professor e quantos alunos já têm MT no trimestre. */
  disciplinasDoPlano(t, trimestre) {
    return this.#q(`
    SELECT d.id, d.sigla, d.nome, pd.chave,
           (SELECT us.nome FROM atribuicoes at JOIN professores p ON p.id = at.professor_id
            JOIN utilizadores us ON us.id = p.utilizador_id
            WHERE at.turma_id = $1 AND at.disciplina_id = d.id LIMIT 1) AS professor,
           (SELECT count(*)::int FROM notas nt JOIN matriculas m ON m.id = nt.matricula_id AND m.estado = 'activa'
            WHERE m.turma_id = $1 AND nt.disciplina_id = d.id AND nt.trimestre = $4 AND nt.mt IS NOT NULL) AS com_media
    FROM planos_curriculares pc JOIN plano_disciplinas pd ON pd.plano_id = pc.id JOIN disciplinas d ON d.id = pd.disciplina_id
    WHERE pc.classe_id = $2 AND pc.curso_id IS NOT DISTINCT FROM $3 ORDER BY d.nome`,
    [t.id, t.classe_id, t.curso_id, trimestre]);
  }

  async descritivasFeitas(turmaId, trimestre) {
    return (await this.#um(`
      SELECT count(*)::int AS n FROM avaliacoes_descritivas d JOIN matriculas m ON m.id = d.matricula_id AND m.estado = 'activa'
      WHERE m.turma_id = $1 AND d.trimestre = $2`, [turmaId, trimestre])).n;
  }

  async limiteFaltas(escolaId) {
    return (await this.#um('SELECT limite_aviso_faltas FROM escolas WHERE id = $1', [escolaId])).limite_aviso_faltas;
  }

  /** Faltas do trimestre, por aluno e disciplina. */
  faltasPorAluno(turmaId, trimestre) {
    return this.#q(`
    SELECT f.matricula_id AS matricula, d.sigla,
           count(*) FILTER (WHERE f.estado = 'injustificada' AND f.tipo <> 'disciplinar')::int AS injustificadas,
           count(*) FILTER (WHERE f.estado = 'justificada')::int AS justificadas,
           count(*) FILTER (WHERE f.tipo = 'disciplinar')::int AS disciplinares
    FROM faltas f JOIN matriculas m ON m.id = f.matricula_id AND m.estado = 'activa' JOIN disciplinas d ON d.id = f.disciplina_id
    WHERE m.turma_id = $1 AND f.trimestre = $2 AND f.estado <> 'anulada'
    GROUP BY f.matricula_id, d.sigla ORDER BY d.sigla`, [turmaId, trimestre]);
  }

  /** Todas as MT dos alunos activos da turma (os três trimestres). */
  mts(turmaId) {
    return this.#q(`
      SELECT nt.matricula_id, nt.disciplina_id, nt.trimestre, nt.mt
      FROM notas nt JOIN matriculas m ON m.id = nt.matricula_id AND m.estado = 'activa'
      WHERE m.turma_id = $1 AND nt.mt IS NOT NULL`, [turmaId]);
  }

  /** Encarregados de cada aluno activo da turma, com o telefone e o estado do acesso ao portal. */
  contactos(turmaId) {
    return this.#q(`
    SELECT a.id, a.nome, a.numero_processo,
           coalesce(json_agg(json_build_object(
             'id', e.id, 'nome', e.nome, 'parentesco', ae.parentesco, 'principal', ae.principal,
             'telefone', e.telefone, 'telefoneNormalizado', e.telefone_normalizado,
             'estadoAcesso', ${SQL_ESTADO_ACESSO('e')}) ORDER BY ae.principal DESC, e.nome) FILTER (WHERE e.id IS NOT NULL), '[]') AS encarregados
    FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
    LEFT JOIN aluno_encarregados ae ON ae.aluno_id = a.id
    LEFT JOIN encarregados e ON e.id = ae.encarregado_id
    WHERE m.turma_id = $1 AND m.estado = 'activa'
    GROUP BY a.id, a.nome, a.numero_processo ORDER BY a.nome`, [turmaId]);
  }

  /** O encarregado tem um educando activo numa das turmas? */
  async encarregadoNasTurmas(encarregadoId, turmas) {
    return (await this.#q(`
    SELECT 1 FROM aluno_encarregados ae JOIN matriculas m ON m.aluno_id = ae.aluno_id AND m.estado = 'activa'
    WHERE ae.encarregado_id = $1 AND m.turma_id = ANY($2::uuid[]) LIMIT 1`, [encarregadoId, turmas])).length > 0;
  }
}

/** Repositório do painel do director de turma (Fase 3, só leitura). Princípio: responsabilidade única e Liskov. */
export class RepositorioDireccaoTurma extends RepositorioBase {
  #consultas = new ConsultasDireccaoTurma((sql, p) => this.todos(sql, p));

  get consultas() { return this.#consultas; }
}
