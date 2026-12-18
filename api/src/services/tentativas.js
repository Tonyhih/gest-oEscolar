import { createHash } from 'node:crypto';
import { ErroAplicacao } from '../middleware/erros.js';
import { normalizarTelefone } from '../util/telefone.js';

// Bloqueio por conta (RF05), além do limite por IP: ao fim de MAX_FALHAS tentativas falhadas em
// JANELA_MINUTOS com o mesmo identificador, a entrada com esse identificador fica bloqueada durante
// JANELA_MINUTOS, venha de onde vier. Conta igualmente para identificadores sem conta, para não revelar
// quais existem. O login, a activação e a recuperação somam no mesmo contador.

export const MAX_FALHAS = 10;
export const JANELA_MINUTOS = 15;

/** Chave do contador: email, telemóvel ou n.º de processo, sempre na mesma forma. */
export function chaveEntrada(tipo, valor) {
  const v = String(valor ?? '').trim();
  const normal = tipo === 'email' ? v.toLowerCase()
    : tipo === 'telefone' ? normalizarTelefone(v)
      : v.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return createHash('sha256').update(`${tipo}:${normal}`).digest('hex');
}

export const ERRO_BLOQUEADO = () => new ErroAplicacao(
  `Demasiadas tentativas falhadas. Por segurança, espere ${JANELA_MINUTOS} minutos antes de tentar de novo.`, 429, 'BLOQUEADO');

/** Recusa logo, sem verificar a palavra-passe nem o código, se o identificador estiver bloqueado. */
export async function exigirNaoBloqueado(bd, chaves) {
  const { rows } = await bd.query('SELECT 1 FROM tentativas_entrada WHERE chave = ANY($1) AND bloqueado_ate > now()', [chaves]);
  if (rows.length) throw ERRO_BLOQUEADO();
}

/** Mais uma falha; à MAX_FALHAS.ª dentro da janela, bloqueia (e devolve true). */
export async function registarFalha(bd, chave) {
  let bloqueou = false;
  const { rows } = await bd.query(`
    INSERT INTO tentativas_entrada AS t (chave, falhas, ultima_falha) VALUES ($1, 1, now())
    ON CONFLICT (chave) DO UPDATE SET
      falhas = CASE WHEN t.ultima_falha < now() - make_interval(mins => $2) THEN 1 ELSE t.falhas + 1 END,
      ultima_falha = now()
    RETURNING falhas`, [chave, JANELA_MINUTOS]);
  if (rows[0].falhas >= MAX_FALHAS) {
    await bd.query(`UPDATE tentativas_entrada SET falhas = 0, bloqueado_ate = now() + make_interval(mins => $2) WHERE chave = $1`,
      [chave, JANELA_MINUTOS]);
    bloqueou = true;
  }
  // Limpeza ocasional das linhas antigas
  if (Math.random() < 0.02) await bd.query(`DELETE FROM tentativas_entrada WHERE ultima_falha < now() - interval '1 day'`);
  return bloqueou;
}

/** Entrada certa: o contador volta a zero. */
export async function limparFalhas(bd, chaves) {
  await bd.query('DELETE FROM tentativas_entrada WHERE chave = ANY($1)', [chaves]);
}

/**
 * Corre uma tentativa de entrada (login, activação, recuperação) com o bloqueio por identificador:
 * recusa se estiver bloqueado; regista a falha se `tentativa` lançar um erro 400/401; limpa no êxito.
 */
export async function comBloqueio(bd, chave, tentativa) {
  try {
    await exigirNaoBloqueado(bd, [chave]);
    let r;
    try {
      r = await tentativa();
    } catch (erro) {
      if (erro instanceof ErroAplicacao && (erro.estado === 400 || erro.estado === 401)) erro.bloqueou = await registarFalha(bd, chave);
      throw erro;
    }
    await limparFalhas(bd, [chave]);
    return r;
  } catch (erro) {
    // Para o registo de eventos de segurança: o início do resumo, nunca o identificador
    if (erro instanceof ErroAplicacao) erro.chaveEntrada = chave.slice(0, 12);
    throw erro;
  }
}
