// «Acesso restrito» do administrador da plataforma: a redefinição da palavra-passe dos directores só abre depois
// de o administrador confirmar outra vez a sua palavra-passe (a mesma com que entra na app). Confirmada, a sessão
// (o jti do token) fica com o acesso aberto durante MINUTOS_ABERTO.
import bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import { ErroAplicacao } from '../middleware/erros.js';
import { registar } from './auditoria.js';
import { exigirNaoBloqueado, limparFalhas, registarFalha } from './tentativas.js';

export const MINUTOS_ABERTO = 15;

const fechado = () => new ErroAplicacao('O acesso restrito está fechado: confirme a sua palavra-passe para entrar.', 403, 'ACESSO_RESTRITO');
const chaveTentativas = (u) => createHash('sha256').update(`acesso_restrito:${u.id}`).digest('hex');

/** Se esta sessão tem o acesso aberto (e até quando). */
export async function estado(bd, u, sessao) {
  const aberto = sessao?.jti ? (await bd.query(
    'SELECT ate FROM acessos_restritos WHERE jti = $1 AND utilizador_id = $2 AND ate > now()', [sessao.jti, u.id])).rows[0] : null;
  return { aberto: Boolean(aberto), ate: aberto?.ate ?? null };
}

/**
 * Abre o acesso restrito nesta sessão, com a palavra-passe do administrador confirmada outra vez. Muitas
 * tentativas erradas bloqueiam a entrada durante uns minutos (como no login).
 */
export async function entrar(bd, u, sessao, { palavraPasse }) {
  if (!sessao?.jti) throw new ErroAplicacao('Saia e volte a entrar no PJschool para usar o acesso restrito.', 403, 'ACESSO_RESTRITO');
  const chave = chaveTentativas(u);
  await exigirNaoBloqueado(bd, [chave]);
  const { rows: [conta] } = await bd.query('SELECT palavra_passe_hash FROM utilizadores WHERE id = $1', [u.id]);
  const certa = Boolean(conta?.palavra_passe_hash) && await bcrypt.compare(palavraPasse, conta.palavra_passe_hash);
  if (!certa) {
    await bd.transaccao(async (c) => {
      await registarFalha(c, chave);
      await registar(c, u, { entidade: 'acesso_restrito', accao: 'acesso_restrito_recusado' });
    });
    throw new ErroAplicacao('A palavra-passe não está certa.', 422, 'PALAVRA_PASSE_ERRADA');
  }
  return bd.transaccao(async (c) => {
    await limparFalhas(c, [chave]);
    await c.query(`DELETE FROM acessos_restritos WHERE ate < now() - interval '1 day'`);
    const { rows: [r] } = await c.query(`
      INSERT INTO acessos_restritos (jti, utilizador_id, ate) VALUES ($1, $2, now() + make_interval(mins => $3))
      ON CONFLICT (jti) DO UPDATE SET aberto_em = now(), ate = EXCLUDED.ate
      RETURNING ate`, [sessao.jti, u.id, MINUTOS_ABERTO]);
    await registar(c, u, { entidade: 'acesso_restrito', accao: 'abrir_acesso_restrito' });
    return { aberto: true, ate: r.ate };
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
