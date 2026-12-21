// Cabeçalho comum dos documentos (escola, ano lectivo, turma, director de turma, data). Saiu de documentos.js
// para partir a dependência circular documentos.js ↔ conselho.js (F0.11): os dois importam daqui.
import { camel } from '../util/sql.js';

const TURNOS = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' };
export const hoje = () => new Date().toISOString().slice(0, 10);

/** Dados da escola para os cabeçalhos, com o nome do director activo. */
export async function dadosEscola(bd, escolaId) {
  const { rows } = await bd.query(`
    SELECT e.nome, e.codigo, e.provincia, e.municipio, e.natureza, e.decreto_criacao,
           (SELECT nome FROM utilizadores WHERE escola_id = e.id AND perfil = 'director' AND estado = 'activo'
             ORDER BY criado_em LIMIT 1) AS director
    FROM escolas e WHERE e.id = $1`, [escolaId]);
  const e = camel(rows[0]);
  return { ...e, privada: e.natureza !== 'publica' };
}

export async function contexto(bd, u, turma) {
  const [escola, ano, dt] = await Promise.all([
    dadosEscola(bd, u.escolaId),
    bd.query('SELECT designacao FROM anos_lectivos WHERE id = $1', [turma.ano_lectivo_id]),
    bd.query('SELECT us.nome FROM professores p JOIN utilizadores us ON us.id = p.utilizador_id WHERE p.id = $1', [turma.director_turma_id]),
  ]);
  return {
    escola, anoLectivo: ano.rows[0]?.designacao, directorTurma: dt.rows[0]?.nome ?? null, hoje: hoje(),
    turma: turma.designacao_curta + (turma.curso_sigla ? ` – ${turma.curso_sigla}` : ''), turno: TURNOS[turma.turno],
  };
}
