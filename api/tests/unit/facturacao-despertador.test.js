import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Despertador } from '../../src/aplicacao/facturacao/Despertador.js';
import { ObservadorFacturacao } from '../../src/aplicacao/observadores/ObservadorFacturacao.js';
import { PagamentoRegistado, PublicadorEventos } from '../../src/dominio/partilhado/eventos.js';

beforeEach(() => { vi.useFakeTimers({ now: new Date('2027-01-15T10:00:00Z') }); });
afterEach(() => { vi.useRealTimers(); });

const daquiA = (ms) => new Date(Date.now() + ms);
/** Um trabalhador que responde por ordem com estas esperas (ms; null: nada a fazer; Error: falha). */
function novo(respostas) {
  const vezes = [];
  const erros = [];
  const trabalhador = { correr: async ({ avisadas }) => {
    vezes.push([...avisadas]);
    const r = respostas.shift() ?? null;
    if (r instanceof Error) throw r;
    return r === null ? null : daquiA(r);
  } };
  return { d: new Despertador({ trabalhador, registo: { error: (...a) => erros.push(a) } }), vezes, erros };
}

describe('Quando a facturação trabalha (RF122)', () => {
  it('parado, não faz nada', async () => {
    const { d, vezes } = novo([]);
    d.acordar();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(vezes).toEqual([]);
  });

  it('sem escolas ligadas olha uma vez e não volta à base', async () => {
    const { d, vezes } = novo([null]);
    d.iniciar();
    await vi.advanceTimersByTimeAsync(24 * 3600_000);
    expect(vezes).toHaveLength(1);
  });

  it('volta à hora do pedido seguinte, e já se alguém o acordar', async () => {
    const { d, vezes } = novo([60_000, 60_000, null]);
    d.iniciar();
    await vi.advanceTimersByTimeAsync(59_000);
    expect(vezes).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(vezes).toHaveLength(2);
    d.acordar({ ligacao: 'l1' });
    await vi.advanceTimersByTimeAsync(0);
    expect(vezes).toEqual([[], [], ['l1']]);
  });

  it('se a base falhar, tenta daí a um minuto e não perde os avisos', async () => {
    const { d, vezes, erros } = novo([null, new Error('base em baixo'), null]);
    d.iniciar();
    await vi.advanceTimersByTimeAsync(0);
    d.acordar({ ligacao: 'l1' });
    await vi.advanceTimersByTimeAsync(59_000);
    expect(vezes).toHaveLength(2);
    expect(erros).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(vezes[2]).toEqual(['l1']);
  });

  it('parar acaba o que está a meio e não volta a começar', async () => {
    const { d, vezes } = novo([1_000, 1_000]);
    d.iniciar();
    await vi.advanceTimersByTimeAsync(0);
    await d.parar();
    d.acordar();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(vezes).toHaveLength(1);
  });
});

describe('ObservadorFacturacao', () => {
  it('usa o cliente da transacção do pagamento; se falhar, o pagamento volta atrás', async () => {
    const vistos = [];
    const p = new PublicadorEventos();
    new ObservadorFacturacao((cliente) => ({ registado: async (...a) => { vistos.push([cliente, ...a]); throw new Error('não gravou'); } })).subscreverEm(p);
    const evento = new PagamentoRegistado({ id: 'u1', escolaId: 'e1' }, { alunoId: 'a1', pagamentoId: 'p1', numeroTexto: '1/2027', total: 1, metodo: 'outro' });
    await expect(p.publicar(evento, { cliente: 'transaccao' })).rejects.toThrow('não gravou');
    expect(vistos).toEqual([['transaccao', 'e1', 'p1']]);
    expect(() => new ObservadorFacturacao(null)).toThrow(TypeError);
  });
});
