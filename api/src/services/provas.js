// Datas das provas (portal do aluno): o professor marca a prova do professor (NPP; CP1 no técnico) e a
// prova trimestral (NPT; CP2 no técnico) de cada trimestre; o aluno e o encarregado vêem as próximas.
import { camel } from '../util/sql.js';
import { regra } from '../middleware/erros.js';
import { registar } from './auditoria.js';
import { exigirProfessorDaDisciplina, obterTurmaAcessivel } from '../aplicacao/turmas/acessoTurma.js';
import { exigirLeituraDisciplina } from '../dominio/avaliacao/AcessoNotas.js';

/** Nome de cada prova, conforme o ramo da turma. */
export const nomeProva = (prova, tecnico) => (tecnico
  ? { npp: '1.ª prova do professor (CP1)', npt: '2.ª prova do professor (CP2)' }
  : { npp: 'Prova do professor', npt: 'Prova trimestral' })[prova];

export async function obter(bd, u, turmaId, disciplinaId, trimestre) {
  const turma = await obterTurmaAcessivel(bd, u, turmaId);
  exigirLeituraDisciplina(u, turma, disciplinaId);
  const { rows } = await bd.query(
    'SELECT prova, to_char(data, \'YYYY-MM-DD\') AS data FROM datas_provas WHERE turma_id = $1 AND disciplina_id = $2 AND trimestre = $3',
    [turmaId, disciplinaId, trimestre]);
  const de = (p) => rows.find((r) => r.prova === p)?.data ?? null;
  return { npp: de('npp'), npt: de('npt') };
}

/** Só o professor da disciplina marca as datas; uma data vazia (null) apaga a marcação. */
export async function definir(bd, u, turmaId, disciplinaId, trimestre, { npp, npt }) {
  const turma = await obterTurmaAcessivel(bd, u, turmaId);
  exigirProfessorDaDisciplina(u, turma, disciplinaId);
  const t = (await bd.query('SELECT to_char(inicio, \'YYYY-MM-DD\') AS inicio, to_char(fim, \'YYYY-MM-DD\') AS fim FROM trimestres WHERE ano_lectivo_id = $1 AND numero = $2',
    [turma.ano_lectivo_id, trimestre])).rows[0];
  for (const data of [npp, npt]) {
    if (data && t && (data < t.inicio || data > t.fim)) {
      throw regra(`A data da prova tem de estar dentro do ${trimestre}.º trimestre (${t.inicio} a ${t.fim}).`);
    }
  }
  const antes = await obter(bd, u, turmaId, disciplinaId, trimestre);
  await bd.transaccao(async (c) => {
    for (const [prova, data] of [['npp', npp], ['npt', npt]]) {
      if (data === undefined) continue;
      if (data === null) {
        await c.query('DELETE FROM datas_provas WHERE turma_id = $1 AND disciplina_id = $2 AND trimestre = $3 AND prova = $4',
          [turmaId, disciplinaId, trimestre, prova]);
      } else {
        await c.query(`
          INSERT INTO datas_provas (escola_id, turma_id, disciplina_id, trimestre, prova, data, marcada_por)
          VALUES ($1, $2, $3, $4, $5, $6, $7)
          ON CONFLICT (turma_id, disciplina_id, trimestre, prova)
          DO UPDATE SET data = EXCLUDED.data, marcada_por = EXCLUDED.marcada_por, actualizado_em = now()`,
        [u.escolaId, turmaId, disciplinaId, trimestre, prova, data, u.id]);
      }
    }
    await registar(c, u, { entidade: 'turma', entidadeId: turmaId, accao: 'datas_provas', antes, depois: { disciplinaId, trimestre, npp, npt } });
  });
  return obter(bd, u, turmaId, disciplinaId, trimestre);
}

/** Próximas provas de uma turma (a partir de hoje), para o portal. */
export async function proximas(bd, turmaId, { limite = 8 } = {}) {
  const { rows } = await bd.query(`
    SELECT to_char(p.data, 'YYYY-MM-DD') AS data, p.prova, p.trimestre, d.sigla, d.nome AS disciplina, c.ramo = 'tecnico_profissional' AS tecnico
    FROM datas_provas p JOIN disciplinas d ON d.id = p.disciplina_id
    JOIN turmas t ON t.id = p.turma_id JOIN classes c ON c.id = t.classe_id
    WHERE p.turma_id = $1 AND p.data >= current_date ORDER BY p.data, d.nome LIMIT $2`, [turmaId, limite]);
  return camel(rows).map(({ tecnico, ...p }) => ({ ...p, nome: nomeProva(p.prova, tecnico) }));
}
