// «Acesso restrito» do administrador da plataforma: a redefinição da palavra-passe dos directores só abre com
// o código de acesso da plataforma. O código guarda-se só como hash; cria-se e muda-se com a palavra-passe do
// administrador. Com o código certo, a sessão (o jti do token) fica com o acesso aberto durante MINUTOS_ABERTO.
import bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import { ErroAplicacao } from '../middleware/erros.js';
import { gerarHash } from './autenticacao.js';
import { registar } from './auditoria.js';
import { exigirNaoBloqueado, limparFalhas, registarFalha } from './tentativas.js';

export const MINUTOS_ABERTO = 15;

const fechado = () => new ErroAplicacao('O acesso restrito está fechado: escreva o código de acesso da plataforma.', 403, 'ACESSO_RESTRITO');
const chaveTentativas = (u) => createHash('sha256').update(`acesso_restrito:${u.id}`).digest('hex');

async function definicoesCodigo(c, { bloquear = false } = {}) {
  const { rows: [d] } = await c.query(
    `SELECT codigo_acesso_hash, codigo_acesso_versao, codigo_acesso_em FROM plataforma_definicoes${bloquear ? ' FOR UPDATE' : ''}`);
  return d;
}

/** Se o código já foi criado e se esta sessão tem o acesso aberto (e até quando). */
export async function estado(bd, u, sessao) {
  const d = await definicoesCodigo(bd);
  const aberto = sessao?.jti ? (await bd.query(
    'SELECT ate FROM acessos_restritos WHERE jti = $1 AND utilizador_id = $2 AND versao_codigo = $3 AND ate > now()',
    [sessao.jti, u.id, d.codigo_acesso_versao])).rows[0] : null;
  return { codigoDefinido: Boolean(d.codigo_acesso_hash), codigoDefinidoEm: d.codigo_acesso_em ?? null, aberto: Boolean(aberto), ate: aberto?.ate ?? null };
}

async function abrir(c, u, sessao, versao) {
  if (!sessao?.jti) throw new ErroAplicacao('Saia e volte a entrar no PJschool para usar o acesso restrito.', 403, 'ACESSO_RESTRITO');
  await c.query(`DELETE FROM acessos_restritos WHERE ate < now() - interval '1 day'`);
  const { rows: [r] } = await c.query(`
    INSERT INTO acessos_restritos (jti, utilizador_id, versao_codigo, ate) VALUES ($1, $2, $3, now() + make_interval(mins => $4))
    ON CONFLICT (jti) DO UPDATE SET versao_codigo = EXCLUDED.versao_codigo, aberto_em = now(), ate = EXCLUDED.ate
    RETURNING ate`, [sessao.jti, u.id, versao, MINUTOS_ABERTO]);
  return r.ate;
}

/**
 * Cria ou muda o código de acesso, confirmando com a palavra-passe do administrador. Mudar o código fecha os
 * acessos abertos com o código antigo; esta sessão fica com o acesso aberto.
 */
export async function definirCodigo(bd, u, sessao, { palavraPasse, codigo }) {
  const chave = chaveTentativas(u);
  await exigirNaoBloqueado(bd, [chave]);
  const { rows: [conta] } = await bd.query('SELECT palavra_passe_hash FROM utilizadores WHERE id = $1', [u.id]);
  if (!conta?.palavra_passe_hash || !(await bcrypt.compare(palavraPasse, conta.palavra_passe_hash))) {
    await bd.transaccao((c) => registarFalha(c, chave));
    throw new ErroAplicacao('A sua palavra-passe não está certa.', 422, 'PALAVRA_PASSE_ERRADA');
  }
  const hash = await gerarHash(codigo);
  return bd.transaccao(async (c) => {
    const antes = await definicoesCodigo(c, { bloquear: true });
    const versao = antes.codigo_acesso_versao + 1;
    await c.query(`UPDATE plataforma_definicoes SET codigo_acesso_hash = $1, codigo_acesso_versao = $2, codigo_acesso_em = now(),
                   actualizado_por = $3, actualizado_em = now()`, [hash, versao, u.id]);
    await limparFalhas(c, [chave]);
    const ate = await abrir(c, u, sessao, versao);
    await registar(c, u, { entidade: 'acesso_restrito', accao: antes.codigo_acesso_hash ? 'mudar_codigo_acesso' : 'criar_codigo_acesso' });
    return { codigoDefinido: true, aberto: true, ate };
  });
}

/** Abre o acesso restrito nesta sessão com o código certo (com bloqueio depois de muitas tentativas erradas). */
export async function entrar(bd, u, sessao, { codigo }) {
  const chave = chaveTentativas(u);
  await exigirNaoBloqueado(bd, [chave]);
  const d = await definicoesCodigo(bd);
  if (!d.codigo_acesso_hash) throw new ErroAplicacao('Ainda não há código de acesso: crie-o primeiro.', 422, 'SEM_CODIGO');
  if (!(await bcrypt.compare(codigo, d.codigo_acesso_hash))) {
    await bd.transaccao(async (c) => {
      await registarFalha(c, chave);
      await registar(c, u, { entidade: 'acesso_restrito', accao: 'codigo_acesso_errado' });
    });
    throw new ErroAplicacao('O código de acesso não está certo.', 422, 'CODIGO_ERRADO');
  }
  return bd.transaccao(async (c) => {
    await limparFalhas(c, [chave]);
    const ate = await abrir(c, u, sessao, d.codigo_acesso_versao);
    await registar(c, u, { entidade: 'acesso_restrito', accao: 'abrir_acesso_restrito' });
    return { codigoDefinido: true, aberto: true, ate };
  });
}

/** Fecha o acesso restrito nesta sessão. */
export async function sair(bd, u, sessao) {
  if (sessao?.jti) await bd.query('DELETE FROM acessos_restritos WHERE jti = $1 AND utilizador_id = $2', [sessao.jti, u.id]);
  return { aberto: false };
}

/** Middleware: as rotas da palavra-passe dos directores só passam com o acesso restrito aberto nesta sessão. */
export const exigirAcessoRestrito = async (req, res, next) => {
  const e = await estado(req.bd, req.utilizador, req.sessao);
  if (!e.aberto) throw fechado();
  next();
};

/** A obrigatoriedade do pedido assinado na redefinição (só no acesso restrito). */
export async function definirPedidoObrigatorio(bd, u, { pedidoAssinadoObrigatorio }) {
  return bd.transaccao(async (c) => {
    const { rows: [antes] } = await c.query('SELECT pedido_assinado_obrigatorio FROM plataforma_definicoes FOR UPDATE');
    await c.query('UPDATE plataforma_definicoes SET pedido_assinado_obrigatorio = $1, actualizado_por = $2, actualizado_em = now()',
      [pedidoAssinadoObrigatorio, u.id]);
    await registar(c, u, {
      entidade: 'plataforma', accao: 'actualizar_definicoes',
      antes: { pedidoAssinadoObrigatorio: antes.pedido_assinado_obrigatorio }, depois: { pedidoAssinadoObrigatorio },
    });
    return { pedidoAssinadoObrigatorio };
  });
}
