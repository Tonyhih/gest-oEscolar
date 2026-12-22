import { describe, it, expect } from 'vitest';
import { ListarPedidosDocumentos, CriarPedidoDocumento, MudarEstadoPedidoDocumento } from '../../src/aplicacao/pedidosDocumentos/index.js';
import { PedidoDocumento, EstadoPedidoDocumento, ESTADOS } from '../../src/dominio/pedidosDocumentos/index.js';
import { apresentarPedido } from '../../src/vistas/pedidosDocumentos/apresentador.js';

// Fase 3: os pedidos de documentos à secretaria com um repositório falso (sem base de dados).

const sec = { id: 's1', perfil: 'secretaria', escolaId: 'e1' };
const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };

function pedidosFalsos({ estado = 'pendente', aluno = { id: 'a1' } } = {}) {
  const registo = { filtros: [], inseridos: [], estados: [], auditoria: [] };
  const linha = { id: 'p1', tipo: 'certificado', estado, prazo: new Date('2027-01-15T00:00:00Z'), aluno_id: 'a1', aluno_nome: 'Ana', numero_processo: '12' };
  const consultas = {
    listar: async (e, f) => { registo.filtros.push(f); return [linha]; },
    contagemPorEstado: async () => [{ estado: 'pendente', n: 2 }],
    pedido: async (id) => (id === 'p1' ? linha : undefined),
    alunoDaEscola: async () => aluno,
    inserir: async (e, d) => { registo.inseridos.push(d); return 'p1'; },
    mudarEstado: async (...a) => registo.estados.push(a),
  };
  return {
    deps: {
      // publicar guarda o que o observador da auditoria gravaria
      repositorio: { consultas, publicar: async (...eventos) => registo.auditoria.push(...eventos.map((e) => ({ executor: 'transaccao-propria', ...e.registoAuditoria() }))) },
      apresentar: apresentarPedido,
    },
    registo,
  };
}

describe('EstadoPedidoDocumento (State, F4.6)', () => {
  it('só estas quatro mudanças são permitidas; entregue e cancelado são finais', () => {
    const permitidas = [];
    for (const de of ESTADOS) {
      for (const para of ESTADOS) {
        let resultado;
        try { resultado = EstadoPedidoDocumento.de(de).passarA(para); } catch (e) {
          expect(e.message).toBe(`Um pedido ${de} não pode passar a ${para}.`);
          continue;
        }
        expect(resultado.valor).toBe(para);
        permitidas.push(`${de}>${para}`);
      }
    }
    expect(permitidas).toEqual(['pendente>pronto', 'pendente>cancelado', 'pronto>pendente', 'pronto>entregue']);
  });
  it('a fila: pendente e pronto estão abertos; um estado desconhecido é erro de programação', () => {
    expect(ESTADOS.filter((e) => EstadoPedidoDocumento.de(e).aberto)).toEqual(['pendente', 'pronto']);
    expect(ESTADOS).toEqual(['pendente', 'pronto', 'entregue', 'cancelado']);
    expect(() => EstadoPedidoDocumento.de('perdido')).toThrow(/desconhecido/);
    expect(() => EstadoPedidoDocumento.de('pendente').passarA('perdido')).toThrow('Um pedido pendente não pode passar a perdido.');
  });
});

describe('PedidoDocumento (domínio)', () => {
  it('transições, filtro por omissão e contagem com zeros', () => {
    expect(() => PedidoDocumento.exigirTransicao('entregue', 'pendente')).toThrow('Um pedido entregue não pode passar a pendente.');
    expect(() => PedidoDocumento.exigirTransicao('pronto', 'pendente')).not.toThrow();
    expect([PedidoDocumento.filtroDeEstado(), PedidoDocumento.filtroDeEstado('todos'), PedidoDocumento.filtroDeEstado('pronto')])
      .toEqual([{ abertos: true }, {}, { estado: 'pronto' }]);
    expect(PedidoDocumento.contagem([{ estado: 'pronto', n: 3 }])).toEqual({ pendente: 0, pronto: 3, entregue: 0, cancelado: 0 });
  });
});

describe('Pedidos de documentos', () => {
  it('lista com o nome do tipo, o prazo como data e o aluno num objecto', async () => {
    const { deps, registo } = pedidosFalsos();
    const r = await new ListarPedidosDocumentos(deps).executar(sec, { aluno: 'a1' });
    expect(registo.filtros).toEqual([{ abertos: true, aluno: 'a1' }]);
    expect(r.pedidos[0]).toMatchObject({ tipoNome: 'Certificado', prazo: String(new Date('2027-01-15T00:00:00Z')).slice(0, 10), aluno: { id: 'a1', nome: 'Ana', numeroProcesso: '12' } });
    expect(r.contagem).toEqual({ pendente: 2, pronto: 0, entregue: 0, cancelado: 0 });
  });

  it('criar: aluno da escola; «outro» precisa de descrição; o texto é limpo', async () => {
    expect((await erro(new CriarPedidoDocumento(pedidosFalsos({ aluno: null }).deps).executar(sec, { aluno: 'x', tipo: 'termo' }))).codigo).toBe('NAO_ENCONTRADO');
    expect((await erro(new CriarPedidoDocumento(pedidosFalsos().deps).executar(sec, { aluno: 'a1', tipo: 'outro', descricao: ' a ' }))).message)
      .toBe('Diga que documento foi pedido.');
    const { deps, registo } = pedidosFalsos();
    await new CriarPedidoDocumento(deps).executar(sec, { aluno: 'a1', tipo: 'termo', requerente: '  Mãe ', telefone: '' });
    expect(registo.inseridos[0]).toMatchObject({ descricao: null, requerente: 'Mãe', telefone: null, prazo: null });
    expect(registo.auditoria[0]).toMatchObject({ executor: 'transaccao-propria', accao: 'criar', depois: { tipo: 'termo', aluno: 'a1' } });
  });

  it('mudar estado respeita as transições e fica na auditoria', async () => {
    expect((await erro(new MudarEstadoPedidoDocumento(pedidosFalsos({ estado: 'cancelado' }).deps).executar(sec, 'p1', { estado: 'pronto' }))).codigo).toBe('REGRA');
    const { deps, registo } = pedidosFalsos();
    await new MudarEstadoPedidoDocumento(deps).executar(sec, 'p1', { estado: 'pronto' });
    expect(registo.estados).toEqual([['p1', 'pronto']]);
    expect(registo.auditoria[0]).toMatchObject({ accao: 'mudar_estado', antes: { estado: 'pendente' }, depois: { estado: 'pronto' } });
  });
});
