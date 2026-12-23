import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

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
export function servicoSemInternet() {
  let raiz;
  return {
    name: 'pjschool-sem-internet',
    apply: 'build',
    enforce: 'post',
    configResolved(c) { raiz = c.root; },
    generateBundle(_, bundle) {
      const hash = createHash('sha256');
      const doBuild = Object.values(bundle)
        // Os polyfills só são pedidos pelos browsers antigos: ficam guardados quando um deles os pede (fetch), em
        // vez de todos os aparelhos os descarregarem ao instalar
        .filter((f) => !f.fileName.endsWith('.map') && !DISPENSAVEIS.test(f.fileName) && !/(^|\/)polyfills-/.test(f.fileName))
        .map((f) => { hash.update(f.fileName).update(f.type === 'chunk' ? f.code : f.source); return f.fileName; });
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
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: modelo.replace('__VERSAO__', hash.digest('hex').slice(0, 16)).replace('__FICHEIROS__', JSON.stringify(lista))
          .replace('/* __ENVIO_FILA__ */', () => envio),
      });
    },
  };
}
