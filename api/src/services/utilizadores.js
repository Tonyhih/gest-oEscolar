import { inserir, paginar } from '../util/sql.js';
import { naoEncontrado, proibido, regra } from '../middleware/erros.js';
import { gerarHash, gerarSenha } from './autenticacao.js';
import { registar } from './auditoria.js';
import { publico } from './plataforma.js';
import { dadosEscola } from './documentos.js';
import { cifrar, decifrar } from '../util/cifra.js';
import * as pdf from '../pdf/documentos.js';

/** RF07: a equipa da escola, com o nome de utilizador gerado (PJ…). */
export function listar(bd, u, { perfil, pagina, limite }) {
  const p = [u.escolaId];
  let filtro = '';
  if (perfil) { p.push(perfil); filtro = 'AND perfil = $2'; }
  return paginar(bd, `SELECT id, nome, email, perfil, estado, nome_utilizador, senha_gerida FROM utilizadores
                      WHERE escola_id = $1 ${filtro} ORDER BY nome`, p, { pagina, limite });
}

/** Nova palavra-passe gerida: fixa (não se troca), guardada em hash para o login e cifrada para a lista do director. */
async function senhaGerida(chave) {
  const palavraPasse = gerarSenha();
  return {
    palavraPasse,
    campos: { palavra_passe_hash: await gerarHash(palavraPasse), trocar_palavra_passe: false,
              senha_gerida: true, senha_cifrada: cifrar(chave, palavraPasse) },
  };
}

/**
 * RF07: cria um utilizador na escola do director. O sistema gera o nome de utilizador (PJ + 6 letras e
 * números, na base de dados) e a palavra-passe; o email é opcional. O perfil "director" não pode ser
 * escolhido aqui (o esquema Zod não o aceita). Um professor recebe logo a ficha em professores.
 */
export async function criar(bd, u, chave, { nome, email, perfil }) {
  return bd.transaccao(async (c) => {
    const { palavraPasse, campos } = await senhaGerida(chave);
    const novo = await inserir(c, 'utilizadores', { escola_id: u.escolaId, nome, email: email ?? null, perfil, ...campos });
    if (perfil === 'professor') await inserir(c, 'professores', { escola_id: u.escolaId, utilizador_id: novo.id });
    await registar(c, u, { entidade: 'utilizador', entidadeId: novo.id, accao: 'criar', depois: publico(novo) });
    return { utilizador: publico(novo), palavraPasse };
  });
}

/** RF09: alterar o nome ou desactivar. O histórico (notas lançadas) mantém-se. */
export async function actualizar(bd, u, id, { nome, estado }) {
  if (id === u.id && estado === 'inactivo') throw regra('Não pode desactivar a sua própria conta.');
  return bd.transaccao(async (c) => {
    const antes = (await c.query(`SELECT * FROM utilizadores WHERE id = $1 AND escola_id = $2`, [id, u.escolaId])).rows[0];
    if (!antes) throw naoEncontrado('Utilizador');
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
export async function reporPalavraPasse(bd, u, chave, id) {
  if (id === u.id) throw regra('A sua palavra-passe não é gerida: altere-a em «Palavra-passe».');
  return bd.transaccao(async (c) => {
    const { palavraPasse, campos } = await senhaGerida(chave);
    const { rows } = await c.query(
      `UPDATE utilizadores SET palavra_passe_hash = $3, trocar_palavra_passe = $4, senha_gerida = $5, senha_cifrada = $6
       WHERE id = $1 AND escola_id = $2 AND perfil NOT IN ('aluno', 'encarregado') RETURNING id, nome_utilizador`,
      [id, u.escolaId, campos.palavra_passe_hash, campos.trocar_palavra_passe, campos.senha_gerida, campos.senha_cifrada]);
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
 * Lista confidencial dos utilizadores e das palavras-passe geradas (só o director). As contas cuja
 * palavra-passe foi escolhida pelo próprio utilizador aparecem sem ela («Própria»): o director pode gerar
 * uma nova. «Indisponível»: já não se decifra (o segredo da API mudou); gera-se uma nova.
 * Cada exportação fica na auditoria.
 */
export async function credenciaisPdf(bd, u, chave) {
  if (u.perfil !== 'director') throw proibido('Só o director vê a lista de utilizadores e palavras-passe.');
  const linhas = await credenciais(bd, u, chave);
  await registar(bd, u, { entidade: 'utilizador', accao: 'exportar_credenciais', depois: { contas: linhas.length } });
  return pdf.listaCredenciais({ escola: await dadosEscola(bd, u.escolaId), hoje: new Date().toISOString().slice(0, 10),
                                director: u.nome, linhas });
}

/** Linhas da lista: a equipa da escola do director (sem ele), com a palavra-passe decifrada quando é gerida. */
export async function credenciais(bd, u, chave) {
  const { rows } = await bd.query(`
    SELECT nome, email, perfil, estado, nome_utilizador, senha_gerida, senha_cifrada FROM utilizadores
    WHERE escola_id = $1 AND perfil NOT IN ('aluno', 'encarregado') AND id <> $2
    ORDER BY array_position(ARRAY['subdirector_pedagogico', 'subdirector_administrativo', 'coordenador', 'secretaria', 'professor'], perfil::text), nome`,
  [u.escolaId, u.id]);
  return rows.map((r) => {
    let senha = 'Própria';
    if (r.senha_gerida) senha = decifrar(chave, r.senha_cifrada) ?? 'Indisponível';
    return { nome: r.nome, perfil: PERFIS[r.perfil] ?? r.perfil, utilizador: r.nome_utilizador ?? '—', email: r.email,
             senha, gerida: r.senha_gerida && senha !== 'Indisponível', activo: r.estado === 'activo' };
  });
}
