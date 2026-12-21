import { describe, it, expect } from 'vitest';
import { CabecalhoDocumentos } from '../../src/aplicacao/cabecalho/index.js';
import { Cabecalho } from '../../src/dominio/documentos/index.js';

// Fase 3: o cabeçalho dos documentos com consultas falsas (sem base de dados).

const camel = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.replace(/_(\w)/g, (_, l) => l.toUpperCase()), v]));

describe('Cabeçalho dos documentos', () => {
  it('a turma com a sigla do curso, o turno por extenso e a escola privada quando não é pública', () => {
    expect(Cabecalho.turma({ designacao_curta: '10.ª A', curso_sigla: 'CFB' })).toBe('10.ª A – CFB');
    expect(Cabecalho.turma({ designacao_curta: '7.ª B', curso_sigla: null })).toBe('7.ª B');
    expect(Cabecalho.turno({ turno: 'noite' })).toBe('Noite');
    expect([Cabecalho.escola({ natureza: 'publica' }).privada, Cabecalho.escola({ natureza: 'comparticipada' }).privada]).toEqual([false, true]);
  });

  it('o contexto junta a escola, o ano, o director de turma e o dia', async () => {
    const consultas = {
      escola: async () => ({ nome: 'Liceu', natureza: 'publica', decreto_criacao: '1/90', director: 'Rosa' }),
      designacaoDoAno: async () => '2026/2027',
      nomeDoProfessor: async (id) => (id ? 'Rui' : null),
    };
    const c = new CabecalhoDocumentos({ consultas, camel, hoje: () => '2026-12-21' });
    const turma = { ano_lectivo_id: 'a1', director_turma_id: 'p1', designacao_curta: '10.ª A', curso_sigla: 'CFB', turno: 'manha' };
    expect(await c.contexto({ escolaId: 'e1' }, turma)).toEqual({
      escola: { nome: 'Liceu', natureza: 'publica', decretoCriacao: '1/90', director: 'Rosa', privada: false },
      anoLectivo: '2026/2027', directorTurma: 'Rui', hoje: '2026-12-21', turma: '10.ª A – CFB', turno: 'Manhã',
    });
    expect((await c.contexto({ escolaId: 'e1' }, { ...turma, director_turma_id: null })).directorTurma).toBe(null);
  });
});
