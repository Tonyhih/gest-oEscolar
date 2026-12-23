import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { transformWithEsbuild } from 'vite';

// Letras de alfabetos que a aplicação não usa: ficam de fora (carregam-se da rede se alguma vez fizerem falta)
const DISPENSAVEIS = /(cyrillic|greek|vietnamese|hebrew)/;

function ficheirosDe(pasta) {
  return readdirSync(pasta).flatMap((n) => {
    const c = join(pasta, n);
    return statSync(c).isDirectory() ? ficheirosDe(c) : [c];
  });
}

/**
 * Gera o dist/sw.js (a partir de sw-modelo.js) com a lista de todos os ficheiros da versão publicada e
 * uma versão calculada a partir do conteúdo: qualquer alteração à aplicação instala um service worker novo.
 */
export function servicoSemInternet({ alvos } = {}) {
  let raiz;
  return {
    name: 'pjschool-sem-internet',
    apply: 'build',
    enforce: 'post',
    configResolved(c) { raiz = c.root; },
    async generateBundle(_, bundle) {
      const hash = createHash('sha256');
      const ehPolyfill = (f) => /(^|\/)polyfills-/.test(f.fileName);
      const doBuild = Object.values(bundle)
        // Os polyfills só são precisos nos browsers antigos: o service worker guarda-os só nesses (FICHEIROS_ANTIGOS)
        .filter((f) => !f.fileName.endsWith('.map') && !DISPENSAVEIS.test(f.fileName) && !ehPolyfill(f))
        .map((f) => { hash.update(f.fileName).update(f.type === 'chunk' ? f.code : f.source); return f.fileName; });
      const antigos = Object.values(bundle).filter(ehPolyfill).map((f) => f.fileName);
      hash.update(antigos.join(','));
      const pastaPublica = join(raiz, 'public');
      const publicos = ficheirosDe(pastaPublica).map((c) => {
        hash.update(readFileSync(c));
        return relative(pastaPublica, c).split(sep).join('/');
      });
      if (!doBuild.includes('index.html')) throw new Error('sw: o index.html não está no build');
      const lista = ['./', ...new Set([...doBuild, ...publicos])].filter((f) => f !== 'sw.js');
      const modelo = readFileSync(join(raiz, 'sw-modelo.js'), 'utf8');
      // O envio da fila com a aplicação fechada: o mesmo código que os testes usam, sem os «export»
      const envio = readFileSync(join(raiz, 'src', 'offline', 'envioFila.js'), 'utf8').replace(/^export /gm, '');
      if (/^import /m.test(envio)) throw new Error('sw: envioFila.js não pode importar nada');
      const funcoes = readFileSync(join(raiz, 'src', 'util', 'funcoesEmFalta.js'), 'utf8').replace(/^export /gm, '');
      if (/^import /m.test(funcoes)) throw new Error('sw: funcoesEmFalta.js não pode importar nada');
      const codigo = modelo.replace('__VERSAO__', hash.digest('hex').slice(0, 16)).replace('__FICHEIROS__', JSON.stringify(lista))
        .replace('__FICHEIROS_ANTIGOS__', JSON.stringify(antigos))
        .replace('/* __ENVIO_FILA__ */', () => envio).replace('/* __FUNCOES_EM_FALTA__ */', () => funcoes);
      // Convertido para os mesmos browsers que a aplicação (o service worker não passa pelo resto do build)
      const { code } = alvos ? await transformWithEsbuild(codigo, 'sw.js', {
        target: alvos, loader: 'js',
        // Todos os alvos já desestruturam (Chrome 49, Safari 10); o esbuild só o recusa por precaução com o Safari
        supported: { destructuring: true },
      }) : { code: codigo };
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: code });
    },
  };
}
