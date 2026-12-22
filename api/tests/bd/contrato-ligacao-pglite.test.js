import { describe, beforeAll, afterAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { aplicarMigracoes } from '../../src/bd/migracoes.js';
import { concederPermissoes, PAPEL_APP } from '../../src/bd/permissoes.js';
import { semear } from '../../scripts/demonstracao/seed.js';
import { adaptarPglite } from '../../src/infra/bd-pglite.js';
import { casosDoContrato } from './contrato-ligacao.js';

// F5.3: o contrato da LigacaoBase no adaptador do PGlite (o do PostgreSQL corre em ligacao-postgres.test.js).
let bd, escolaA, escolaB, pglite;

describe('Contrato da LigacaoBase: PGlite', { timeout: 120000 }, () => {
  beforeAll(async () => {
    pglite = new PGlite({ parsers: { 1700: (v) => (v === null ? null : Number(v)) } });
    await aplicarMigracoes(pglite);
    await pglite.query('BEGIN');
    await semear(pglite, { palavraPasse: 'Teste#2026' });
    await pglite.query('COMMIT');
    escolaA = (await pglite.query(`SELECT id FROM escolas WHERE codigo = 'LDA-101'`)).rows[0].id;
    escolaB = (await pglite.query(`SELECT id FROM escolas WHERE codigo = 'HBO-201'`)).rows[0].id;
    await pglite.query(`CREATE ROLE ${PAPEL_APP}`);
    await concederPermissoes(pglite);
    bd = adaptarPglite(pglite);
  });

  afterAll(async () => { await bd?.fechar(); });

  casosDoContrato(() => ({ bd, escolaA, escolaB }));
});
