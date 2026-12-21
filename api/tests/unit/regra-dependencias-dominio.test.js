import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Regra de dependências do domínio (docs/ARCHITECTURE.md §11, docs/REFACTOR_PLAN.md F0.2): os ficheiros de
// src/dominio/ só importam outros ficheiros de src/dominio/. Nada de Express, HTTP, SQL, pacotes npm nem
// outras pastas da API.
//
// EXCEPCOES_CONHECIDAS são as dependências que já existiam quando a regra entrou (CURRENT_STATE §10.2, P5).
// A lista só pode encolher: a tarefa F0.7 (classes de erro do domínio) esvazia-a. Uma importação nova de fora
// do domínio faz o teste falhar; uma excepção que deixou de existir também, para ser apagada daqui.

const RAIZ_API = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const DOMINIO = join(RAIZ_API, 'src', 'dominio');

const EXCEPCOES_CONHECIDAS = [
  'avaliacao/AcessoNotas.js -> middleware/autorizacao.js',
  'avaliacao/AcessoNotas.js -> middleware/erros.js',
  'avaliacao/CorrecaoNota.js -> middleware/erros.js',
  'avaliacao/EscalaNotas.js -> middleware/erros.js',
  'avaliacao/EstadoTrimestre.js -> middleware/erros.js',
  'avaliacao/regimes.js -> middleware/erros.js',
  'financas/EstadoCobranca.js -> middleware/erros.js',
  'financas/EstadoPagamento.js -> middleware/erros.js',
  'financas/Pagamento.js -> middleware/erros.js',
  'matriculas/AcessoMatriculas.js -> middleware/erros.js',
  'matriculas/EstadoMatricula.js -> middleware/erros.js',
  'matriculas/LugaresTurma.js -> middleware/erros.js',
  'matriculas/Matricula.js -> middleware/erros.js',
];

/** Todos os ficheiros .js de uma pasta, recursivamente. */
function ficheirosJs(pasta) {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((e) => {
    const caminho = join(pasta, e.name);
    if (e.isDirectory()) return ficheirosJs(caminho);
    return e.name.endsWith('.js') ? [caminho] : [];
  });
}

// Importações e reexportações estáticas (`import … from '…'`, `import '…'`, `export … from '…'`) e
// import() dinâmico com texto fixo. Os comentários saem antes, para não contar os tipos JSDoc
// (`@param {import('./x.js').X}`).
const ESTATICA = /^\s*(?:import\s+(?:[\w$*{}\s,]+?\s+from\s+)?|export\s+(?:\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s*from\s*)['"]([^'"]+)['"]/gm;
const DINAMICA = /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;
const semComentarios = (codigo) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

function importacoes(ficheiro) {
  const codigo = semComentarios(readFileSync(ficheiro, 'utf8'));
  return [...codigo.matchAll(ESTATICA), ...codigo.matchAll(DINAMICA)].map((m) => m[1]);
}

const posix = (caminho) => caminho.split(sep).join('/');

/** As dependências que saem do domínio, no formato «ficheiro -> alvo» (caminhos relativos a dominio/ e a src/). */
function dependenciasParaFora() {
  const src = join(RAIZ_API, 'src');
  return ficheirosJs(DOMINIO).flatMap((ficheiro) => importacoes(ficheiro).flatMap((alvo) => {
    const origem = posix(relative(DOMINIO, ficheiro));
    // Um pacote (express, pg, node:fs…) nunca é do domínio
    if (!alvo.startsWith('.')) return [`${origem} -> ${alvo}`];
    const absoluto = resolve(dirname(ficheiro), alvo);
    const dentro = relative(DOMINIO, absoluto);
    if (!dentro.startsWith('..') && !dentro.startsWith(sep)) return [];
    return [`${origem} -> ${posix(relative(src, absoluto))}`];
  })).sort();
}

describe('Regra de dependências do domínio (src/dominio só depende de src/dominio)', () => {
  const encontradas = dependenciasParaFora();

  it('encontra os ficheiros do domínio', () => {
    expect(ficheirosJs(DOMINIO).length).toBeGreaterThan(20);
  });

  it('não há dependências novas para fora do domínio', () => {
    const novas = encontradas.filter((d) => !EXCEPCOES_CONHECIDAS.includes(d));
    expect(novas, 'O domínio não pode importar de fora de src/dominio/ (docs/ARCHITECTURE.md §11)').toEqual([]);
  });

  it('as excepções conhecidas ainda existem (as que desaparecem saem da lista)', () => {
    const resolvidas = EXCEPCOES_CONHECIDAS.filter((d) => !encontradas.includes(d));
    expect(resolvidas, 'Apague estas linhas de EXCEPCOES_CONHECIDAS: já não existem').toEqual([]);
  });

  it('detecta importações para fora, incluindo pacotes e import() dinâmico', () => {
    const codigo = semComentarios([
      "import { a } from '../../middleware/erros.js';",
      "import express from 'express';",
      "export { b } from './b.js';",
      "import './efeito.js';",
      "/** @param {import('./tipo.js').T} t */",
      "// import { c } from '../../services/c.js';",
      "const m = await import('../../infra/ligacao.js');",
    ].join('\n'));
    const achadas = [...codigo.matchAll(ESTATICA), ...codigo.matchAll(DINAMICA)].map((m) => m[1]);
    expect(achadas).toEqual(['../../middleware/erros.js', 'express', './b.js', './efeito.js', '../../infra/ligacao.js']);
  });
});
