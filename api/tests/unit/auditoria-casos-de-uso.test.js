import { describe, it, expect } from 'vitest';
import { ListarAuditoria } from '../../src/aplicacao/auditoria/index.js';
import { filtrosAuditoria, ConsultasAuditoria } from '../../src/repositorios/RepositorioAuditoria.js';

// Fase 3: a consulta da auditoria com consultas falsas (sem base de dados).

describe('Filtros da auditoria', () => {
  it('a escola é sempre $1; cada filtro acrescenta um parâmetro pela ordem', () => {
    expect(filtrosAuditoria('e1')).toEqual({ where: 'a.escola_id = $1', parametros: ['e1'] });
    const f = filtrosAuditoria('e1', { utilizador: 'u1', entidade: 'nota', de: '2026-12-01', ate: '2026-12-21' });
    expect(f.parametros).toEqual(['e1', 'u1', 'nota', '2026-12-01', '2026-12-21']);
    expect(f.where).toBe('a.escola_id = $1 AND a.utilizador_id = $2 AND a.entidade = $3 AND a.criado_em >= $4::date AND a.criado_em < $5::date + 1');
  });

  it('com turma procura também as notas, as matrículas e o conselho dessa turma', () => {
    const f = filtrosAuditoria('e1', { turma: 't1' });
    expect(f.parametros).toEqual(['e1', 't1']);
    expect(f.where.includes("a.entidade = 'nota'") && f.where.includes("a.entidade = 'conselho_notas'")).toBe(true);
  });
});

describe('Listar a auditoria', () => {
  it('conta, pagina com LIMIT e OFFSET e devolve as linhas em camelCase', async () => {
    const pedidos = [];
    const consultas = new ConsultasAuditoria(async (sql, p) => {
      pedidos.push(p);
      return sql.startsWith('SELECT count') ? [{ n: 45 }] : [{ entidade_id: 'x', accao: 'lancar' }];
    });
    const camel = (linhas) => linhas.map((l) => ({ entidadeId: l.entidade_id, accao: l.accao }));
    const r = await new ListarAuditoria({ repositorio: { consultas }, camel }).executar({ escolaId: 'e1' }, { pagina: 3, limite: 20, entidade: 'nota' });
    expect(r).toEqual({ dados: [{ entidadeId: 'x', accao: 'lancar' }], pagina: 3, limite: 20, total: 45 });
    expect(pedidos).toEqual([['e1', 'nota'], ['e1', 'nota', 20, 40]]);
  });
});
