// Pedidos de documentos à secretaria: declarações, certificados, termos e outros. Uma fila com o estado de cada
// pedido (pendente → pronto → entregue, ou cancelado), para a secretaria não perder nenhum.
import { camel } from '../util/sql.js';
import { naoEncontrado, regra } from '../middleware/erros.js';
import { registar } from './auditoria.js';
import { SQL_DESIGNACAO_TURMA } from '../repositorios/sqlPartilhado.js';

export const TIPOS = {
  declaracao_frequencia: 'Declaração de frequência', declaracao_notas: 'Declaração com notas',
  certificado: 'Certificado', termo: 'Termo de frequência', historico: 'Histórico escolar', outro: 'Outro',
};

/** Mudanças de estado permitidas. */
const SEGUINTES = { pendente: ['pronto', 'cancelado'], pronto: ['entregue', 'pendente'], entregue: [], cancelado: [] };

const SQL_PEDIDO = `
  SELECT pd.id, pd.tipo, pd.descricao, pd.requerente, pd.telefone, pd.prazo, pd.estado, pd.criado_em, pd.pronto_em, pd.entregue_em,
         a.id AS aluno_id, a.nome AS aluno_nome, a.numero_processo,
         (SELECT ${SQL_DESIGNACAO_TURMA} FROM matriculas m JOIN turmas t ON t.id = m.turma_id JOIN classes c ON c.id = t.classe_id
          JOIN classes_catalogo cc ON cc.codigo = c.codigo WHERE m.aluno_id = a.id AND m.estado = 'activa' LIMIT 1) AS turma,
         us.nome AS criado_por
  FROM pedidos_documentos pd JOIN alunos a ON a.id = pd.aluno_id JOIN utilizadores us ON us.id = pd.criado_por`;

function formatar(r) {
  const { alunoId, alunoNome, numeroProcesso, ...p } = camel(r);
  const prazo = p.prazo ? String(p.prazo).slice(0, 10) : null;
  return { ...p, prazo, tipoNome: TIPOS[p.tipo], aluno: { id: alunoId, nome: alunoNome, numeroProcesso } };
}

/** Pedidos da escola; por omissão os que ainda não foram entregues nem cancelados (os mais antigos primeiro). */
export async function listar(bd, u, { estado, aluno }) {
  const p = [u.escolaId];
  const filtros = ['pd.escola_id = $1'];
  if (estado === 'abertos' || !estado) filtros.push(`pd.estado IN ('pendente', 'pronto')`);
  else if (estado !== 'todos') { p.push(estado); filtros.push(`pd.estado = $${p.length}`); }
  if (aluno) { p.push(aluno); filtros.push(`pd.aluno_id = $${p.length}`); }
  const { rows } = await bd.query(`${SQL_PEDIDO} WHERE ${filtros.join(' AND ')}
    ORDER BY CASE pd.estado WHEN 'pendente' THEN 0 WHEN 'pronto' THEN 1 ELSE 2 END, pd.prazo NULLS LAST, pd.criado_em
    LIMIT 300`, p);
  const contagem = (await bd.query(`
    SELECT estado, count(*)::int AS n FROM pedidos_documentos WHERE escola_id = $1 GROUP BY estado`, [u.escolaId])).rows;
  const total = Object.fromEntries(['pendente', 'pronto', 'entregue', 'cancelado'].map((e) => [e, contagem.find((c) => c.estado === e)?.n ?? 0]));
  return { pedidos: rows.map(formatar), contagem: total };
}

export async function criar(bd, u, d) {
  const aluno = (await bd.query('SELECT id FROM alunos WHERE id = $1 AND escola_id = $2', [d.aluno, u.escolaId])).rows[0];
  if (!aluno) throw naoEncontrado('Aluno');
  if (d.tipo === 'outro' && !(d.descricao?.trim().length >= 3)) throw regra('Diga que documento foi pedido.');
  const r = (await bd.query(`
    INSERT INTO pedidos_documentos (escola_id, aluno_id, tipo, descricao, requerente, telefone, prazo, criado_por)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
  [u.escolaId, d.aluno, d.tipo, d.descricao?.trim() || null, d.requerente?.trim() || null, d.telefone?.trim() || null, d.prazo ?? null, u.id])).rows[0];
  await registar(bd, u, { entidade: 'pedido_documento', entidadeId: r.id, accao: 'criar', depois: { tipo: d.tipo, aluno: d.aluno } });
  return obter(bd, u, r.id);
}

export async function obter(bd, u, id) {
  const r = (await bd.query(`${SQL_PEDIDO} WHERE pd.id = $1 AND pd.escola_id = $2`, [id, u.escolaId])).rows[0];
  if (!r) throw naoEncontrado('Pedido');
  return formatar(r);
}

/** Muda o estado: pronto (marca a hora), entregue (marca a hora), de volta a pendente, ou cancelado. */
export async function mudarEstado(bd, u, id, { estado }) {
  const actual = await obter(bd, u, id);
  if (!SEGUINTES[actual.estado].includes(estado)) {
    throw regra(`Um pedido ${actual.estado} não pode passar a ${estado}.`);
  }
  await bd.query(`
    UPDATE pedidos_documentos SET estado = $2,
      pronto_em = CASE WHEN $2 = 'pronto' THEN now() WHEN $2 = 'pendente' THEN NULL ELSE pronto_em END,
      entregue_em = CASE WHEN $2 = 'entregue' THEN now() ELSE entregue_em END
    WHERE id = $1`, [id, estado]);
  await registar(bd, u, { entidade: 'pedido_documento', entidadeId: id, accao: 'mudar_estado', antes: { estado: actual.estado }, depois: { estado } });
  return obter(bd, u, id);
}

/** Pedidos por tratar (para o Início): pendentes e prontos por entregar. */
export async function contarAbertos(bd, escolaId) {
  const r = (await bd.query(`
    SELECT count(*) FILTER (WHERE estado = 'pendente')::int AS pendentes, count(*) FILTER (WHERE estado = 'pronto')::int AS prontos
    FROM pedidos_documentos WHERE escola_id = $1`, [escolaId])).rows[0];
  return r;
}
