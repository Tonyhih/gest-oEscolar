import { inserir, paginar } from '../util/sql.js';
import { naoEncontrado, proibido, regra } from '../middleware/erros.js';
import { gerarHash, gerarSenha } from './autenticacao.js';
import { registar } from './auditoria.js';
import { publico } from '../vistas/utilizadores/publico.js';
import { dadosEscola } from './cabecalhoDocumentos.js';
import * as pdf from '../pdf/gerador.js';

/** RF07: a equipa da escola, com o nome de utilizador gerado (PJ…). */
export function listar(bd, u, { perfil, pagina, limite }) {
  const p = [u.escolaId];
  let filtro = '';
  if (perfil) { p.push(perfil); filtro = 'AND perfil = $2'; }
  return paginar(bd, `SELECT id, nome, email, perfil, estado, nome_utilizador, senha_gerida FROM utilizadores
                      WHERE escola_id = $1 ${filtro} ORDER BY nome`, p, { pagina, limite });
}

/**
 * Nova palavra-passe gerida: fixa (o utilizador não a troca) e guardada só em hash. É devolvida uma única
 * vez, para o director a entregar; ninguém a pode ler depois. Se se perder, gera-se outra.
 */
async function senhaGerida() {
  const palavraPasse = gerarSenha();
  return {
    palavraPasse,
    campos: { palavra_passe_hash: await gerarHash(palavraPasse), trocar_palavra_passe: false, senha_gerida: true },
  };
}

/**
 * RF07: cria um utilizador na escola do director. O sistema gera o nome de utilizador (PJ + 6 letras e
 * números, na base de dados) e a palavra-passe; o email é opcional. O perfil "director" não pode ser
 * escolhido aqui (o esquema Zod não o aceita). Um professor recebe logo a ficha em professores.
 */
export async function criar(bd, u, { nome, email, perfil }) {
  return bd.transaccao(async (c) => {
    const { palavraPasse, campos } = await senhaGerida();
    const novo = await inserir(c, 'utilizadores', { escola_id: u.escolaId, nome, email: email ?? null, perfil, ...campos });
    if (perfil === 'professor') await inserir(c, 'professores', { escola_id: u.escolaId, utilizador_id: novo.id });
    await registar(c, u, { entidade: 'utilizador', entidadeId: novo.id, accao: 'criar', depois: publico(novo) });
    return { utilizador: publico(novo), palavraPasse };
  });
}

/**
 * Importa uma lista (do Excel) e gera as credenciais de cada pessoa: nome de utilizador PJ… e palavra-passe.
 * Sem perfil, a pessoa é professor e o n.º de agente fica na sua ficha (obrigatório para os professores).
 * As linhas com problemas (n.º de agente ou email repetidos no ficheiro ou já registados) ficam de fora,
 * com o motivo; as outras são criadas numa só transacção. As palavras-passe só são devolvidas agora.
 */
export async function importar(bd, u, linhas) {
  const agentes = new Set((await bd.query(
    `SELECT lower(numero_agente) AS a FROM professores WHERE escola_id = $1 AND numero_agente IS NOT NULL`, [u.escolaId])).rows.map((r) => r.a));
  const emails = linhas.map((l) => l.email?.toLowerCase()).filter(Boolean);
  const usados = new Set(emails.length ? (await bd.query(
    'SELECT lower(email) AS e FROM utilizadores WHERE lower(email) = ANY($1)', [emails])).rows.map((r) => r.e) : []);
  const vistosA = new Set();
  const vistosE = new Set();
  const aCriar = [];
  const recusadas = [];
  linhas.forEach((l, i) => {
    const a = l.numeroAgente?.toLowerCase();
    const e = l.email?.toLowerCase();
    let motivo = null;
    if (l.perfil === 'professor' && !a) motivo = 'Falta o n.º de agente.';
    else if (a && agentes.has(a)) motivo = `O n.º de agente ${l.numeroAgente} já está registado.`;
    else if (a && vistosA.has(a)) motivo = `O n.º de agente ${l.numeroAgente} repete-se no ficheiro.`;
    else if (e && usados.has(e)) motivo = `O email ${l.email} já tem conta.`;
    else if (e && vistosE.has(e)) motivo = `O email ${l.email} repete-se no ficheiro.`;
    if (a) vistosA.add(a);
    if (e) vistosE.add(e);
    if (motivo) recusadas.push({ linha: i + 1, nome: l.nome, motivo });
    else aCriar.push({ ...l, linha: i + 1 });
  });
  // Os hashes calculam-se antes (em paralelo), para a transacção ser curta
  const senhas = await Promise.all(aCriar.map(() => senhaGerida()));
  const criados = await bd.transaccao(async (c) => {
    const res = [];
    for (const [i, l] of aCriar.entries()) {
      const { palavraPasse, campos } = senhas[i];
      const novo = await inserir(c, 'utilizadores', { escola_id: u.escolaId, nome: l.nome, email: l.email ?? null, perfil: l.perfil, ...campos });
      if (l.perfil === 'professor') {
        await inserir(c, 'professores', { escola_id: u.escolaId, utilizador_id: novo.id, numero_agente: l.numeroAgente });
      }
      res.push({ linha: l.linha, utilizador: publico(novo), numeroAgente: l.numeroAgente ?? null, palavraPasse });
    }
    if (res.length) {
      await registar(c, u, { entidade: 'utilizador', accao: 'importar', depois: { contas: res.length, recusadas: recusadas.length } });
    }
    return res;
  });
  return { criados, recusadas };
}

/** RF09: alterar o nome ou desactivar. O histórico (notas lançadas) mantém-se. */
export async function actualizar(bd, u, id, { nome, estado }) {
  if (id === u.id && estado === 'inactivo') throw regra('Não pode desactivar a sua própria conta.');
  return bd.transaccao(async (c) => {
    const antes = (await c.query(`SELECT * FROM utilizadores WHERE id = $1 AND escola_id = $2`, [id, u.escolaId])).rows[0];
    if (!antes) throw naoEncontrado('Utilizador');
    // Um director antigo (desactivado ao mudar de director) não volta a entrar ao lado do director actual
    if (antes.perfil === 'director' && antes.estado !== 'activo' && estado === 'activo') {
      const outro = await c.query(
        `SELECT 1 FROM utilizadores WHERE escola_id = $1 AND perfil = 'director' AND estado = 'activo' AND id <> $2`, [u.escolaId, id]);
      if (outro.rows[0]) throw regra('A escola já tem um director activo. Só a administração da plataforma muda o director.');
    }
    const { rows } = await c.query(
      `UPDATE utilizadores SET nome = coalesce($3, nome), estado = coalesce($4, estado)
       WHERE id = $1 AND escola_id = $2 RETURNING *`, [id, u.escolaId, nome ?? null, estado ?? null]);
    await registar(c, u, { entidade: 'utilizador', entidadeId: id, accao: 'actualizar', antes: publico(antes), depois: publico(rows[0]) });
    return publico(rows[0]);
  });
}

/**
 * RF08: o director gera uma palavra-passe nova (fixa) para uma conta da equipa. As sessões abertas
 * dessa conta terminam (a versão da sessão muda com o hash). A conta do próprio director não é gerida:
 * ele muda a sua em «Palavra-passe».
 */
export async function reporPalavraPasse(bd, u, id) {
  if (id === u.id) throw regra('A sua palavra-passe não é gerida: altere-a em «Palavra-passe».');
  return bd.transaccao(async (c) => {
    const { palavraPasse, campos } = await senhaGerida();
    const { rows } = await c.query(
      `UPDATE utilizadores SET palavra_passe_hash = $3, trocar_palavra_passe = $4, senha_gerida = $5
       WHERE id = $1 AND escola_id = $2 AND perfil NOT IN ('aluno', 'encarregado') RETURNING id, nome_utilizador`,
      [id, u.escolaId, campos.palavra_passe_hash, campos.trocar_palavra_passe, campos.senha_gerida]);
    if (!rows[0]) throw naoEncontrado('Utilizador');
    await registar(c, u, { entidade: 'utilizador', entidadeId: id, accao: 'repor_palavra_passe' });
    return { nomeUtilizador: rows[0].nome_utilizador, palavraPasse };
  });
}

const PERFIS = {
  director: 'Director(a)', subdirector_pedagogico: 'Subdir. pedagógico(a)',
  subdirector_administrativo: 'Subdir. administrativo(a)', secretaria: 'Secretaria',
  coordenador: 'Coordenador(a)', professor: 'Professor(a)',
};

/**
 * Lista de acessos da equipa (só o director): nome, função, utilizador (PJ…) e email. Não tem palavras-passe:
 * o sistema não as guarda de forma legível. Diz só se a palavra-passe foi gerada pelo sistema ou escolhida
 * pelo próprio. Cada exportação fica na auditoria.
 */
export async function credenciaisPdf(bd, u) {
  if (u.perfil !== 'director') throw proibido('Só o director vê a lista de acessos.');
  const linhas = await credenciais(bd, u);
  await registar(bd, u, { entidade: 'utilizador', accao: 'exportar_credenciais', depois: { contas: linhas.length } });
  return pdf.listaCredenciais({ escola: await dadosEscola(bd, u.escolaId), hoje: new Date().toISOString().slice(0, 10),
                                director: u.nome, linhas });
}

/** Linhas da lista: a equipa da escola do director (sem ele). */
export async function credenciais(bd, u) {
  const { rows } = await bd.query(`
    SELECT nome, email, perfil, estado, nome_utilizador, senha_gerida FROM utilizadores
    WHERE escola_id = $1 AND perfil NOT IN ('aluno', 'encarregado') AND id <> $2
    ORDER BY array_position(ARRAY['subdirector_pedagogico', 'subdirector_administrativo', 'coordenador', 'secretaria', 'professor'], perfil::text), nome`,
  [u.escolaId, u.id]);
  return rows.map((r) => ({
    nome: r.nome, perfil: PERFIS[r.perfil] ?? r.perfil, utilizador: r.nome_utilizador ?? '—', email: r.email,
    senha: r.senha_gerida ? 'Gerada' : 'Própria', gerida: r.senha_gerida, activo: r.estado === 'activo',
  }));
}
