import { naoEncontrado } from '../middleware/erros.js';
import { registar } from './auditoria.js';
import { dataUrl, lerImagemDataUrl } from '../util/imagem.js';

// Logótipo da escola: uma imagem pequena (reduzida no navegador) por escola. Muda-o a direcção da escola
// (director ou subdirector administrativo) em Configuração › Dados da escola, ou o administrador da plataforma
// na página Escolas. Aparece no cabeçalho da app e do portal da escola e no cabeçalho das pautas impressas.

/** Tamanho máximo do logótipo (já reduzido no navegador). */
export const MAX_LOGOTIPO = 70000;

export function lerLogotipo(imagem) {
  return lerImagemDataUrl(imagem, MAX_LOGOTIPO, {
    tipo: 'O logótipo tem de ser uma imagem JPEG, PNG ou WebP.',
    grande: 'O logótipo é grande demais: reduza-o e tente de novo.',
    invalida: 'O ficheiro não é uma imagem válida.',
  });
}

/** { imagem } com o logótipo da escola, ou { imagem: null } se ainda não tiver. */
export async function obterLogotipo(bd, escolaId) {
  const r = (await bd.query(`SELECT tipo, encode(imagem, 'base64') AS b64 FROM escola_logotipos WHERE escola_id = $1`, [escolaId])).rows[0];
  return { imagem: r ? dataUrl(r.tipo, r.b64) : null };
}

export async function guardarLogotipo(bd, u, escolaId, { imagem }) {
  const l = lerLogotipo(imagem);
  return bd.transaccao(async (c) => {
    if (!(await c.query('SELECT 1 FROM escolas WHERE id = $1', [escolaId])).rows[0]) throw naoEncontrado('Escola');
    await c.query(`
      INSERT INTO escola_logotipos (escola_id, tipo, imagem, actualizado_por)
      VALUES ($1, $2, decode($3, 'base64'), $4)
      ON CONFLICT (escola_id) DO UPDATE SET tipo = EXCLUDED.tipo, imagem = EXCLUDED.imagem,
        actualizado_por = EXCLUDED.actualizado_por, actualizado_em = now()`, [escolaId, l.tipo, l.base64, u.id]);
    await registar(c, u, { entidade: 'escola', entidadeId: escolaId, accao: 'logotipo' });
    return { logotipo: true };
  });
}

export async function apagarLogotipo(bd, u, escolaId) {
  return bd.transaccao(async (c) => {
    const { rowCount } = await c.query('DELETE FROM escola_logotipos WHERE escola_id = $1', [escolaId]);
    if (rowCount) await registar(c, u, { entidade: 'escola', entidadeId: escolaId, accao: 'apagar_logotipo' });
    return { logotipo: false };
  });
}
