import { camel } from '../util/sql.js';
import { listarTurmas } from '../aplicacao/turmas/index.js';
import { contarPedidos } from '../aplicacao/acessos/index.js';
import { contarAbertos as contarPedidosDocumentos } from '../aplicacao/pedidosDocumentos/index.js';
import { Perfil } from '../dominio/utilizadores/index.js';

const hoje = () => new Date().toISOString().slice(0, 10);

/**
 * Início da escola (director, secretaria e coordenador): o ano lectivo, o trimestre em curso,
 * os números da escola, as turmas com o que lhes falta e, para quem trata dos pagamentos, as propinas.
 * Só números e designações de turmas: nenhum nome de aluno.
 */
export async function daEscola(bd, u) {
  // O perfil diz que blocos extra o início mostra (Fase 2, F2.4): finanças e pedidos são de quem trata da secretaria
  const blocos = Perfil.de(u).painel().blocos;
  const ano = (await bd.query('SELECT id, designacao FROM anos_lectivos WHERE escola_id = $1 AND activo', [u.escolaId])).rows[0];
  const financas = blocos.includes('resumoFinancas') ? await resumoFinancas(bd, u) : null;
  if (!ano) {
    return { anoLectivo: null, trimestre: null, totais: { alunos: 0, turmas: 0, professores: 0 }, turmas: [], pendencias: null, financas };
  }

  const dia = hoje();
  const trimestres = (await bd.query(
    'SELECT numero, inicio, fim, trimestre_aberto(ano_lectivo_id, numero) AS aberto FROM trimestres WHERE ano_lectivo_id = $1 ORDER BY numero', [ano.id])).rows
    .map((t) => ({ numero: t.numero, inicio: data(t.inicio), fim: data(t.fim), aberto: t.aberto }));
  // O trimestre em curso pela data; fora das datas, o último aberto; senão, o último que já começou
  const trimestre = trimestres.find((t) => t.inicio <= dia && dia <= t.fim)
    ?? trimestres.filter((t) => t.aberto).at(-1)
    ?? trimestres.filter((t) => t.inicio <= dia).at(-1)
    ?? null;

  const professores = (await bd.query(`
    SELECT count(*)::int AS total FROM professores p JOIN utilizadores us ON us.id = p.utilizador_id
    WHERE p.escola_id = $1 AND us.estado = 'activo'`, [u.escolaId])).rows[0].total;

  const turmas = (await listarTurmas(bd, u, {})).filter((t) => t.estado === 'activo');
  const ids = turmas.map((t) => t.id);
  // Disciplinas do plano curricular de cada turma ainda sem professor
  const porAtribuir = new Map((await bd.query(`
    SELECT t.id, count(pd.disciplina_id)::int AS total
    FROM turmas t
    JOIN planos_curriculares p ON p.classe_id = t.classe_id AND p.curso_id IS NOT DISTINCT FROM t.curso_id
    JOIN plano_disciplinas pd ON pd.plano_id = p.id
    WHERE t.id = ANY($1::uuid[])
      AND NOT EXISTS (SELECT 1 FROM atribuicoes a WHERE a.turma_id = t.id AND a.disciplina_id = pd.disciplina_id)
    GROUP BY t.id`, [ids])).rows.map((r) => [r.id, r.total]));
  const publicados = new Map();
  for (const r of (await bd.query('SELECT turma_id, trimestre FROM publicacoes WHERE turma_id = ANY($1::uuid[]) ORDER BY trimestre', [ids])).rows) {
    if (!publicados.has(r.turma_id)) publicados.set(r.turma_id, []);
    publicados.get(r.turma_id).push(r.trimestre);
  }

  const lista = turmas.map((t) => ({
    id: t.id, designacao: t.designacao, turno: t.turno, sala: t.sala,
    totalAlunos: t.totalAlunos, capacidade: t.capacidade, directorTurma: t.directorTurmaNome ?? null,
    disciplinasPorAtribuir: porAtribuir.get(t.id) ?? 0, publicados: publicados.get(t.id) ?? [],
    // numerica: notas por trimestre; descritiva: Iniciação; estagio: só estágio e TFC (13.ª)
    avaliacao: t.avaliacao.apenasEstagio ? 'estagio' : t.avaliacao.avaliacaoQualitativa ? 'descritiva' : 'numerica',
  }));
  const numericas = lista.filter((t) => t.avaliacao === 'numerica');

  return {
    anoLectivo: ano,
    trimestre,
    totais: { alunos: lista.reduce((s, t) => s + t.totalAlunos, 0), turmas: lista.length, professores },
    turmas: lista,
    pendencias: {
      turmasSemDirector: lista.filter((t) => !t.directorTurma).length,
      disciplinasPorAtribuir: lista.reduce((s, t) => s + t.disciplinasPorAtribuir, 0),
      turmasCheias: lista.filter((t) => t.totalAlunos >= t.capacidade).length,
      // Turmas com notas numéricas que ainda não publicaram o trimestre em curso
      porPublicar: trimestre ? numericas.filter((t) => !t.publicados.includes(trimestre.numero)).length : 0,
      // Pedidos de acesso ao portal feitos pelos encarregados (quem os aprova: secretaria e direcção)
      pedidosAcesso: blocos.includes('pedidosAcesso') ? await contarPedidos(bd, u.escolaId) : 0,
      // Pedidos de documentos à secretaria por tratar: pendentes e prontos por entregar
      pedidosDocumentos: blocos.includes('pedidosDocumentos')
        ? await contarPedidosDocumentos(bd, u.escolaId) : { pendentes: 0, prontos: 0 },
    },
    financas,
  };
}

async function resumoFinancas(bd, u) {
  const dia = hoje();
  const r = (await bd.query(`
    SELECT
      (SELECT coalesce(sum(valor_total), 0) FROM pagamentos
        WHERE escola_id = $1 AND estado = 'valido' AND to_char(data_pagamento, 'YYYY-MM') = $3) AS recebido_mes,
      (SELECT count(*)::int FROM pagamentos
        WHERE escola_id = $1 AND estado = 'valido' AND to_char(data_pagamento, 'YYYY-MM') = $3) AS pagamentos_mes,
      (SELECT coalesce(sum(valor), 0) FROM cobrancas WHERE escola_id = $1 AND estado = 'pendente' AND vencimento < $2) AS em_atraso,
      (SELECT count(DISTINCT aluno_id)::int FROM cobrancas
        WHERE escola_id = $1 AND estado = 'pendente' AND vencimento < $2) AS alunos_em_divida`,
  [u.escolaId, dia, dia.slice(0, 7)])).rows[0];
  const c = camel(r);
  return { mes: dia.slice(0, 7), recebidoMes: Number(c.recebidoMes), pagamentosMes: c.pagamentosMes,
           emAtraso: Number(c.emAtraso), alunosEmDivida: c.alunosEmDivida };
}

/** As datas vêm do pg como Date (meia-noite local) ou texto: fica sempre AAAA-MM-DD. */
function data(v) {
  if (typeof v === 'string') return v.slice(0, 10);
  const d = new Date(v.getTime() - v.getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 10);
}
