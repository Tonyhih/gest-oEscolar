// Apagar o que se criou nos painéis da direcção (turmas, contas, anos lectivos, classes, cursos,
// disciplinas, planos curriculares e preçário).
// Só se apaga o que ainda não tem dados da escola associados (alunos, notas, faltas, pagamentos…):
// esses dados são o histórico da escola e não podem ficar órfãos. Nesse caso a resposta (409) diz
// porquê e o que fazer (nas contas e no preçário: desactivar). A configuração que só existe por causa do registo (atribuições e horário
// de uma turma, trimestres de um ano, planos de uma classe) é apagada com ele. Fica tudo na auditoria.
import { conflito, naoEncontrado, proibido, regra } from '../middleware/erros.js';
import { camel } from '../util/sql.js';
import { registar } from './auditoria.js';
import { verificarCoordenacao } from '../aplicacao/estrutura/partilhado.js';

/** O que impede apagar, pela tabela que ainda usa o registo (erro 23503 da base de dados). */
const MOTIVOS = {
  matriculas: 'alunos matriculados', matricula_historico: 'alunos matriculados', notas: 'notas lançadas',
  exames: 'notas de exame', avaliacoes_descritivas: 'avaliações descritivas', faltas: 'faltas registadas',
  turmas: 'turmas', atribuicoes: 'turmas atribuídas', aulas: 'aulas no horário', publicacoes: 'trimestres publicados',
  planos_curriculares: 'planos curriculares', plano_disciplinas: 'planos curriculares', cobrancas: 'propinas geradas',
  pagamentos: 'pagamentos', auditoria: 'registos no histórico do sistema', cursos: 'cursos que coordena',
  estagios: 'estágios', documentos: 'documentos emitidos', historico_escolar: 'histórico escolar',
  conselhos_notas: 'conselhos de notas', votos_conselho: 'conselhos de notas', datas_provas: 'datas de provas',
  rubricas: 'preçário', avisos: 'avisos', pedidos_documentos: 'pedidos de documentos', encarregados: 'uma ficha de encarregado',
  alunos: 'uma ficha de aluno', professores: 'uma ficha de professor',
};

const qtd = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** Corre a eliminação numa transacção; um registo ainda em uso dá 409 com o motivo e a sugestão. */
async function apagarComMotivo(bd, nome, sugestao, fn) {
  try {
    return await bd.transaccao(fn);
  } catch (e) {
    if (e?.code !== '23503') throw e;
    // A mensagem diz que tabela ainda usa o registo: «… violates foreign key constraint "…" on table "notas"»
    const tabela = (String(e.message).match(/on table "(\w+)"\s*$/) ?? [])[1] ?? e.table;
    throw conflito(`Não é possível apagar ${nome}: já tem ${MOTIVOS[tabela] ?? 'outros registos associados'}. ${sugestao}`.trim());
  }
}

async function um(bd, sql, p) { return (await bd.query(sql, p)).rows[0]; }
async function contar(bd, sql, p) { return (await bd.query(sql, p)).rows[0].n; }

// ---------------------------------------------------------------- Turmas

export async function apagarTurma(bd, u, id) {
  const t = await um(bd, `SELECT * FROM turmas WHERE id = $1 AND escola_id = $2`, [id, u.escolaId]);
  if (!t) throw naoEncontrado('Turma');
  const nome = `a turma ${t.nome}`;
  const alunos = await contar(bd, `SELECT count(*)::int AS n FROM matriculas WHERE turma_id = $1`, [id]);
  if (alunos) {
    throw conflito(`Não é possível apagar ${nome}: tem ${qtd(alunos, 'aluno matriculado', 'alunos matriculados')} (incluindo transferidos ou anulados). `
      + 'Mude os alunos de outra turma primeiro; uma turma que já teve alunos fica no histórico da escola.');
  }
  return apagarComMotivo(bd, nome, 'A turma fica no histórico da escola.', async (c) => {
    // Configuração da própria turma: professores das disciplinas, horário e datas das provas
    for (const tabela of ['aulas', 'atribuicoes', 'datas_provas']) await c.query(`DELETE FROM ${tabela} WHERE turma_id = $1`, [id]);
    await c.query(`DELETE FROM turmas WHERE id = $1`, [id]);
    await registar(c, u, { entidade: 'turma', entidadeId: id, accao: 'apagar', antes: camel(t) });
  });
}

// ---------------------------------------------------------------- Contas (professores e restante equipa)

export async function apagarUtilizador(bd, u, id) {
  if (id === u.id) throw regra('Não pode apagar a sua própria conta.');
  const alvo = await um(bd, `SELECT * FROM utilizadores WHERE id = $1 AND escola_id = $2`, [id, u.escolaId]);
  if (!alvo || ['aluno', 'encarregado'].includes(alvo.perfil)) throw naoEncontrado('Utilizador');
  if (alvo.perfil === 'director') throw proibido('A conta do director não se apaga aqui.');
  const nome = `a conta de ${alvo.nome}`;
  const prof = await um(bd, `SELECT id FROM professores WHERE utilizador_id = $1`, [id]);
  if (prof) {
    const turmas = await contar(bd, `SELECT count(DISTINCT turma_id)::int AS n FROM atribuicoes WHERE professor_id = $1`, [prof.id]);
    if (turmas) {
      throw conflito(`Não é possível apagar ${nome}: dá aulas em ${qtd(turmas, 'turma', 'turmas')}. `
        + 'Atribua essas disciplinas a outro professor primeiro, ou desactive a conta.');
    }
    const dirige = await contar(bd, `SELECT count(*)::int AS n FROM turmas WHERE director_turma_id = $1`, [prof.id]);
    if (dirige) throw conflito(`Não é possível apagar ${nome}: é director(a) de ${qtd(dirige, 'turma', 'turmas')}. Escolha outro director de turma primeiro, ou desactive a conta.`);
  }
  return apagarComMotivo(bd, nome, 'Desactive a conta em vez de a apagar: deixa de entrar e o histórico mantém-se.', async (c) => {
    if (prof) {
      await c.query(`DELETE FROM professor_disciplinas WHERE professor_id = $1`, [prof.id]);
      await c.query(`DELETE FROM professores WHERE id = $1`, [prof.id]);
    }
    await c.query(`DELETE FROM utilizadores WHERE id = $1`, [id]);
    await registar(c, u, { entidade: 'utilizador', entidadeId: id, accao: 'apagar',
                           antes: { nome: alvo.nome, perfil: alvo.perfil, email: alvo.email, nomeUtilizador: alvo.nome_utilizador } });
  });
}

// ---------------------------------------------------------------- Anos lectivos

export async function apagarAno(bd, u, id) {
  const a = await um(bd, `SELECT * FROM anos_lectivos WHERE id = $1 AND escola_id = $2`, [id, u.escolaId]);
  if (!a) throw naoEncontrado('Ano lectivo');
  if (a.activo) throw regra(`O ano lectivo ${a.designacao} está activo: active outro ano antes de o apagar.`);
  const turmas = await contar(bd, `SELECT count(*)::int AS n FROM turmas WHERE ano_lectivo_id = $1`, [id]);
  if (turmas) throw conflito(`Não é possível apagar o ano lectivo ${a.designacao}: tem ${qtd(turmas, 'turma', 'turmas')}. Apague as turmas primeiro.`);
  return apagarComMotivo(bd, `o ano lectivo ${a.designacao}`, '', async (c) => {
    await c.query(`DELETE FROM trimestres WHERE ano_lectivo_id = $1`, [id]);
    await c.query(`DELETE FROM anos_lectivos WHERE id = $1`, [id]);
    await registar(c, u, { entidade: 'ano_lectivo', entidadeId: id, accao: 'apagar', antes: camel(a) });
  });
}

// ---------------------------------------------------------------- Classes, cursos e disciplinas

const NOME_CLASSE = `SELECT c.*, cc.designacao AS nome_catalogo FROM classes c JOIN classes_catalogo cc ON cc.codigo = c.codigo`;

export async function apagarClasse(bd, u, id) {
  const c0 = await um(bd, `${NOME_CLASSE} WHERE c.id = $1 AND c.escola_id = $2`, [id, u.escolaId]);
  if (!c0) throw naoEncontrado('Classe');
  const nome = `a ${c0.nome_catalogo}`;
  const turmas = await contar(bd, `SELECT count(*)::int AS n FROM turmas WHERE classe_id = $1`, [id]);
  if (turmas) throw conflito(`Não é possível apagar ${nome}: tem ${qtd(turmas, 'turma', 'turmas')}. Apague as turmas desta classe primeiro.`);
  return apagarComMotivo(bd, nome, '', async (c) => {
    await c.query(`DELETE FROM planos_curriculares WHERE classe_id = $1`, [id]); // as disciplinas do plano vão com ele
    await c.query(`DELETE FROM classes WHERE id = $1`, [id]);
    await registar(c, u, { entidade: 'classe', entidadeId: id, accao: 'apagar', antes: camel(c0) });
  });
}

export async function apagarCurso(bd, u, id) {
  const c0 = await um(bd, `SELECT * FROM cursos WHERE id = $1 AND escola_id = $2`, [id, u.escolaId]);
  if (!c0) throw naoEncontrado('Curso');
  const nome = `o curso ${c0.nome}`;
  const turmas = await contar(bd, `SELECT count(*)::int AS n FROM turmas WHERE curso_id = $1`, [id]);
  if (turmas) throw conflito(`Não é possível apagar ${nome}: tem ${qtd(turmas, 'turma', 'turmas')}. Apague as turmas deste curso primeiro.`);
  return apagarComMotivo(bd, nome, '', async (c) => {
    await c.query(`DELETE FROM planos_curriculares WHERE curso_id = $1`, [id]);
    await c.query(`DELETE FROM cursos WHERE id = $1`, [id]);
    await registar(c, u, { entidade: 'curso', entidadeId: id, accao: 'apagar', antes: camel(c0) });
  });
}

export async function apagarDisciplina(bd, u, id) {
  const d = await um(bd, `SELECT * FROM disciplinas WHERE id = $1 AND escola_id = $2`, [id, u.escolaId]);
  if (!d) throw naoEncontrado('Disciplina');
  const nome = `a disciplina ${d.nome}`;
  const planos = await contar(bd, `SELECT count(*)::int AS n FROM plano_disciplinas WHERE disciplina_id = $1`, [id]);
  if (planos) throw conflito(`Não é possível apagar ${nome}: faz parte de ${qtd(planos, 'plano curricular', 'planos curriculares')}. Retire-a dos planos curriculares primeiro.`);
  return apagarComMotivo(bd, nome, '', async (c) => {
    await c.query(`DELETE FROM professor_disciplinas WHERE disciplina_id = $1`, [id]);
    await c.query(`DELETE FROM disciplinas WHERE id = $1`, [id]);
    await registar(c, u, { entidade: 'disciplina', entidadeId: id, accao: 'apagar', antes: camel(d) });
  });
}

// ---------------------------------------------------------------- Planos curriculares

export async function apagarPlano(bd, u, id) {
  const p = await um(bd, `SELECT p.*, cc.designacao AS classe_nome, cu.sigla AS curso_sigla FROM planos_curriculares p
                          JOIN classes c ON c.id = p.classe_id JOIN classes_catalogo cc ON cc.codigo = c.codigo
                          LEFT JOIN cursos cu ON cu.id = p.curso_id WHERE p.id = $1 AND p.escola_id = $2`, [id, u.escolaId]);
  if (!p) throw naoEncontrado('Plano curricular');
  await verificarCoordenacao(bd, u, p.curso_id);
  const nome = `o plano da ${p.classe_nome}${p.curso_sigla ? ` (${p.curso_sigla})` : ''}`;
  const turmas = await contar(bd, `SELECT count(*)::int AS n FROM turmas WHERE classe_id = $1 AND curso_id IS NOT DISTINCT FROM $2`, [p.classe_id, p.curso_id]);
  if (turmas) throw conflito(`Não é possível apagar ${nome}: ${qtd(turmas, 'turma usa-o', 'turmas usam-no')} (as disciplinas da turma vêm do plano). Altere as disciplinas do plano em vez de o apagar.`);
  return apagarComMotivo(bd, nome, '', async (c) => {
    const { rows } = await c.query(`SELECT disciplina_id, chave, carga_horaria_semanal FROM plano_disciplinas WHERE plano_id = $1`, [id]);
    await c.query(`DELETE FROM planos_curriculares WHERE id = $1`, [id]);
    await registar(c, u, { entidade: 'plano_curricular', entidadeId: id, accao: 'apagar', antes: { ...camel(p), disciplinas: camel(rows) } });
  });
}

// ---------------------------------------------------------------- Preçário

export async function apagarRubrica(bd, u, id) {
  const r = await um(bd, `SELECT * FROM rubricas WHERE id = $1 AND escola_id = $2`, [id, u.escolaId]);
  if (!r) throw naoEncontrado('Rubrica');
  const nome = `«${r.nome}»`;
  const cobrancas = await contar(bd, `SELECT count(*)::int AS n FROM cobrancas WHERE rubrica_id = $1`, [id]);
  if (cobrancas) throw conflito(`Não é possível apagar ${nome}: já tem ${qtd(cobrancas, 'cobrança gerada', 'cobranças geradas')} para os alunos. Desactive-a para não gerar mais.`);
  return apagarComMotivo(bd, nome, 'Desactive-a em vez de a apagar.', async (c) => {
    await c.query(`DELETE FROM rubricas WHERE id = $1`, [id]);
    await registar(c, u, { entidade: 'rubrica', entidadeId: id, accao: 'apagar', antes: camel(r) });
  });
}
