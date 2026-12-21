import { describe, it, expect } from 'vitest';
import { ObterPainel } from '../../src/aplicacao/painel/Painel.js';
import { Indicadores } from '../../src/dominio/painel/index.js';

// Fase 3: o painel do director com consultas falsas (sem base de dados). O teste de integração do painel continua
// a provar a rota de fora.

const regras = { nota_minima_aprovacao: '10', minimo_negativa: '7', max_negativas: 2, classe_de_exame: false, avaliacao_qualitativa: false, apenas_estagio: false };
const linha = (classe, ordem, matricula, disciplina, extra = {}) => ({ classe, ordem, matricula, disciplina_id: disciplina, chave: false, curso_concluido: null, ...regras, ...extra });

describe('Indicadores (domínio)', () => {
  it('transição por classe: transita, não transita, pendente, estágio e Iniciação de fora; percentagem sobre os decididos', () => {
    const linhas = [
      linha('10.ª', 2, 'm1', 'mat'), linha('10.ª', 2, 'm1', 'por'),
      linha('10.ª', 2, 'm2', 'mat', { chave: true }), linha('10.ª', 2, 'm2', 'por'),
      linha('10.ª', 2, 'm3', 'mat'), linha('10.ª', 2, 'm3', 'por'),
      linha('13.ª', 5, 'm4', null, { apenas_estagio: true, curso_concluido: true }),
      linha('Iniciação', 0, 'm5', null, { avaliacao_qualitativa: true }),
    ];
    const finais = [
      { matricula_id: 'm1', disciplina_id: 'mat', nota_final: 12 }, { matricula_id: 'm1', disciplina_id: 'por', nota_final: 11 },
      { matricula_id: 'm2', disciplina_id: 'mat', nota_final: 8 }, { matricula_id: 'm2', disciplina_id: 'por', nota_final: 14 },
      { matricula_id: 'm3', disciplina_id: 'mat', nota_final: 13 },
    ];
    expect(Indicadores.aprovacaoPorClasse(linhas, finais)).toEqual([
      { classe: '10.ª', total: 3, transitam: 1, naoTransitam: 1, pendentes: 1, percentagem: 50 },
      { classe: '13.ª', total: 1, transitam: 1, naoTransitam: 0, pendentes: 0, percentagem: 100 },
    ]);
  });
});

describe('Painel do director', () => {
  const consultas = (ano) => ({
    ano: async (escolaId, pedido) => (pedido === 'outro' ? undefined : ano),
    totais: async () => ({ alunos: 3, turmas: 1, professores: 2, faltas_injustificadas: 4 }),
    alunosPorClasse: async () => [{ classe: '10.ª', turno: 'manha', total: 3 }],
    linhasTransicao: async () => [],
    notasFinais: async () => [],
  });
  const camel = (x) => (Array.isArray(x) ? x : Object.fromEntries(Object.entries(x).map(([k, v]) => [k.replace(/_(\w)/g, (_, l) => l.toUpperCase()), v])));

  it('sem ano lectivo dá erro de regra; com ano, os totais em camelCase', async () => {
    const semAno = new ObterPainel({ repositorio: { consultas: consultas(undefined) }, camel });
    const e = await semAno.executar({ escolaId: 'e1' }, {}).catch((x) => x);
    expect(e.codigo).toBe('REGRA');
    const r = await new ObterPainel({ repositorio: { consultas: consultas({ id: 'a1', designacao: '2026/2027' }) }, camel }).executar({ escolaId: 'e1' });
    expect(r).toEqual({
      anoLectivo: { id: 'a1', designacao: '2026/2027' },
      totais: { alunos: 3, turmas: 1, professores: 2, faltasInjustificadas: 4 },
      alunosPorClasse: [{ classe: '10.ª', turno: 'manha', total: 3 }],
      aprovacaoPorClasse: [],
    });
  });
});
