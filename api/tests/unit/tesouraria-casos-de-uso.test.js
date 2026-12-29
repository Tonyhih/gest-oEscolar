import { describe, it, expect } from 'vitest';
import { CriarRubrica, ListarDividas, RelatorioDoMes, ReciboPdfDoPortal, ActualizarRubrica } from '../../src/aplicacao/financas/Tesouraria.js';
import { RelatorioFinanceiro } from '../../src/dominio/financas/index.js';

// Fase 3: a tesouraria (preçário, dívidas, relatório e recibo) com consultas falsas (sem base de dados). Os testes de
// integração das finanças continuam a provar as rotas de fora.

const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };
const camel = (x) => {
  const um = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.replace(/_(\w)/g, (_, l) => l.toUpperCase()), v]));
  return Array.isArray(x) ? x.map(um) : um(x);
};
const secretaria = { id: 's1', perfil: 'secretaria', escolaId: 'e1' };

function tesourariaFalsa(consultas = {}) {
  const registo = { auditoria: [], inseridas: [], pdf: [] };
  const deps = {
    repositorio: {
      consultas: {
        inserirRubrica: async (_e, ano, r) => { registo.inseridas.push({ ano, ...r }); return 'r1'; },
        rubrica: async (id) => ({ id, nome: 'Propina', ano_lectivo: '2026/2027' }),
        ...consultas,
      },
      // O caso de uso publica o evento; aqui guarda-se o que o observador da auditoria gravaria
      publicar: async (...eventos) => registo.auditoria.push(...eventos.map((e) => ({ executor: null, ...e.registoAuditoria() }))),
    },
    anos: { activo: async () => ({ id: 'ano1' }) },
    cabecalho: { escola: async () => ({ nome: 'Liceu' }) },
    pdf: { recibo: async (d) => { registo.pdf.push(d); return 'PDF'; } },
    portal: { alunosPermitidos: async () => [{ id: 'a1' }], exigirPropinasVisiveis: async () => {} },
    camel,
    relogio: { hoje: () => '2027-03-15' },
  };
  return { deps, registo };
}

describe('Preçário', () => {
  it('uma propina sem meses é recusada; a rubrica nova leva o ano activo, vencimento ao dia 10 e fica na auditoria', async () => {
    const { deps, registo } = tesourariaFalsa();
    expect((await erro(new CriarRubrica(deps).executar(secretaria, { nome: 'Propina', tipo: 'propina', valor: 5000 }))).codigo).toBe('REGRA');
    const r = await new CriarRubrica(deps).executar(secretaria, { nome: 'Declaração', tipo: 'emolumento', valor: 1500 });
    expect(r).toEqual({ id: 'r1', nome: 'Propina', anoLectivo: '2026/2027' });
    expect(registo.inseridas[0]).toEqual({ ano: 'ano1', nome: 'Declaração', tipo: 'emolumento', valor: 1500, classe: null, meses: null, diaVencimento: 10, multaPercentagem: 0 });
    expect(registo.auditoria[0]).toMatchObject({ executor: null, accao: 'criar_rubrica' });
  });

  it('actualizar uma rubrica de outra escola dá «não encontrada»', async () => {
    const { deps } = tesourariaFalsa({ rubricaDaEscola: async () => undefined });
    expect((await erro(new ActualizarRubrica(deps).executar(secretaria, 'rx', { valor: 1 }))).codigo).toBe('NAO_ENCONTRADO');
  });
});

describe('Dívidas e relatório', () => {
  it('os devedores com as descrições resumidas e o total em Kz', async () => {
    const { deps } = tesourariaFalsa({
      devedores: async (_e, hoje) => [{ id: 'a1', nome: 'Ana', numero_processo: '1', total: '10000.00', hoje,
        descricoes: ['Propina – Setembro 2026', 'Propina – Outubro 2026'], encarregado: { nome: 'Carla' } }],
    });
    const [d] = await new ListarDividas(deps).executar(secretaria, {});
    expect(d).toMatchObject({ nome: 'Ana', numeroProcesso: '1', total: 10000, descricoes: 'Propina: Set, Out 2026', encarregado: { nome: 'Carla' }, hoje: '2027-03-15' });
  });

  it('o relatório compara com o mês anterior e agrupa por classe e por rubrica', async () => {
    const { deps } = tesourariaFalsa({
      recebidoPorMetodo: async () => [{ metodo: 'numerario', pagamentos: 2, total: '15000.00' }],
      divida: async () => ({ em_atraso: '5000', pendente: '20000' }),
      totaisDosMeses: async () => [{ mes: '2027-03', pagamentos: 2, total: '15000' }, { mes: '2027-02', pagamentos: 1, total: '10000' }],
      itensPagos: async () => [
        { classe: '10.ª', ordem: 10, rubrica: 'Propina', valor: '10000', multa: '0' },
        { classe: '7.ª', ordem: 7, rubrica: 'Propina', valor: '4500', multa: '500' },
        { classe: '7.ª', ordem: 7, rubrica: 'Declaração', valor: '500', multa: '0' },
      ],
      anulados: async () => ({ n: 1, total: '2000' }),
      devolvido: async () => ({ notas: 1, total: '750.50' }),
      alunosEmDivida: async () => 3,
    });
    const r = await new RelatorioDoMes(deps).executar(secretaria, {});
    expect([r.mes, r.mesAnterior, r.totalRecebido, r.variacao, r.multas, r.alunosEmDivida]).toEqual(['2027-03', '2027-02', 15000, 50, 500, 3]);
    expect(r.porClasse).toEqual([{ nome: '7.ª', total: 5000 }, { nome: '10.ª', total: 10000 }]);
    expect(r.porRubrica).toEqual([{ nome: 'Propina', total: 14500 }, { nome: 'Declaração', total: 500 }]);
    expect(r.anulados).toEqual({ recibos: 1, total: 2000 });
    expect(r.devolvido).toEqual({ notas: 1, total: 750.5 });
  });
});

describe('Recibo', () => {
  const pagamento = { aluno_id: 'a2', numero: 12, ano: 2027, data_pagamento: '2027-03-10', metodo: 'numerario', valor_total: '5000', estado: 'valido', aluno_nome: 'Bia', numero_processo: '2' };

  it('no portal só se vê o recibo dos próprios alunos; com permissão, sai o PDF com o nome do ficheiro', async () => {
    const consultas = { pagamento: async () => pagamento, itensDoPagamento: async () => [{ descricao: 'Propina', valor: '5000', multa: '0' }],
      turmaDoAluno: async () => '10.ª A', encarregadoPrincipal: async () => undefined };
    expect((await erro(new ReciboPdfDoPortal(tesourariaFalsa(consultas).deps).executar(secretaria, 'p1'))).codigo).toBe('NAO_ENCONTRADO');
    const { deps, registo } = tesourariaFalsa(consultas);
    deps.portal.alunosPermitidos = async () => [{ id: 'a2' }];
    expect(await new ReciboPdfDoPortal(deps).executar(secretaria, 'p1')).toEqual({ nome: 'recibo-12-2027.pdf', pdf: 'PDF' });
    expect(registo.pdf[0]).toMatchObject({ numeroTexto: '12/2027', pagador: 'Bia', valorTotal: 5000, aluno: { turma: '10.ª A' }, escola: { nome: 'Liceu' } });
  });

  it('o professor e o coordenador não vêem recibos', () => {
    expect(() => RelatorioFinanceiro.exigirPodeVerRecibo({ perfil: 'professor' }, pagamento, null)).toThrow();
  });
});
