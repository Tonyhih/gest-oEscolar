import { describe, it, expect } from 'vitest';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import { ListarEstagios, CriarEstagio, ActualizarEstagio, DefinirTfc } from '../../src/aplicacao/estagios/index.js';
import { EstagiosController } from '../../src/controladores/EstagiosController.js';

// Fase 3: os casos de uso dos estágios e do TFC com um repositório falso (sem base de dados).

const coord = { id: 'c1', perfil: 'coordenador', escolaId: 'e1' };
const secretaria = { id: 's1', perfil: 'secretaria', escolaId: 'e1' };
const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };

function estagiosFalsos({ matricula, linha, coordena = true } = {}) {
  const registo = { inseridos: [], actualizados: [], tfc: [], auditoria: [], listar: [] };
  const uow = {
    cliente: 'cliente-da-transaccao',
    estagio: async (id) => ({ id, entidade: 'Sonangol' }),
    listar: async (e, f) => { registo.listar.push(f); return []; },
    coordenaTurma: async () => coordena,
    matricula: async () => matricula,
    linha: async () => linha,
    inserir: async (e, d) => { registo.inseridos.push(d); return 'novo'; },
    actualizar: async (...a) => registo.actualizados.push(a),
    definirTfc: async (...a) => registo.tfc.push(a),
  };
  return {
    deps: {
      // A unidade de trabalho falsa guarda o que o observador da auditoria gravaria com os eventos registados
    repositorio: {
      consultas: uow,
      emTransaccao: async (fn) => {
        const eventos = new EventosDaOperacao();
        const r = await fn(uow, eventos);
        registo.auditoria.push(...eventos.pendentes.map((e) => ({ executor: 'cliente-da-transaccao', ...e.registoAuditoria() })));
        return r;
      },
      publicar: async (...eventos) => registo.auditoria.push(...eventos.map((e) => ({ executor: 'transaccao-propria', ...e.registoAuditoria() }))),
    },
      camel: (x) => x,
    },
    registo,
  };
}

const m13 = { id: 'm1', turma_id: 't1', estado: 'activa', apenas_estagio: true };

describe('Estágios', () => {
  it('o coordenador lista só os dos seus cursos', async () => {
    const { deps, registo } = estagiosFalsos();
    await new ListarEstagios(deps).executar(coord, {});
    await new ListarEstagios(deps).executar(secretaria, { anoLectivo: 'a1' });
    expect(registo.listar).toEqual([{ anoLectivo: undefined, coordenadorId: 'c1' }, { anoLectivo: 'a1', coordenadorId: null }]);
  });

  it('criar: só na 13.ª com matrícula activa, de um curso que coordena, e sem fim antes do início', async () => {
    expect((await erro(new CriarEstagio(estagiosFalsos({ matricula: { ...m13, apenas_estagio: false } }).deps).executar(coord, { matricula: 'm1' }))).message)
      .toMatch(/13\.ª classe/);
    expect((await erro(new CriarEstagio(estagiosFalsos({ matricula: m13, coordena: false }).deps).executar(coord, { matricula: 'm1' }))).codigo)
      .toBe('PROIBIDO');
    expect((await erro(new CriarEstagio(estagiosFalsos({ matricula: m13 }).deps).executar(coord, { matricula: 'm1', inicio: '2027-03-01', fim: '2027-02-01' }))).message)
      .toMatch(/antes de começar/);
    const { deps, registo } = estagiosFalsos({ matricula: m13 });
    expect(await new CriarEstagio(deps).executar(coord, { matricula: 'm1', inicio: '2027-03-01' })).toEqual({ id: 'novo', entidade: 'Sonangol' });
    expect(registo.auditoria[0]).toMatchObject({ executor: 'cliente-da-transaccao', entidade: 'estagio', entidadeId: 'novo', accao: 'criar' });
  });

  it('a nota do estágio não é da secretaria; fim null apaga e undefined mantém', async () => {
    const linha = { id: 'x', turma_id: 't1', inicio: '2027-03-01', fim: '2027-06-01', nota: null, estado: 'em_curso' };
    expect((await erro(new ActualizarEstagio(estagiosFalsos({ linha }).deps).executar(secretaria, 'x', { nota: 15 }))).message).toMatch(/coordenação/);
    const { deps, registo } = estagiosFalsos({ linha });
    await new ActualizarEstagio(deps).executar(coord, 'x', { nota: 15 });
    await new ActualizarEstagio(deps).executar(secretaria, 'x', { fim: null });
    expect(registo.actualizados.map((a) => a[2])).toEqual([{ inicio: '2027-03-01', fim: '2027-06-01' }, { inicio: '2027-03-01', fim: null }]);
    expect(registo.auditoria.map((a) => a.accao)).toEqual(['lancar_nota_estagio', 'actualizar']);
  });

  it('TFC: só a coordenação; a nota exige a data da defesa', async () => {
    const linha = { id: 'x', turma_id: 't1', tfc_data_defesa: null, tfc_nota: null };
    expect((await erro(new DefinirTfc(estagiosFalsos({ linha }).deps).executar(secretaria, 'x', {}))).message).toMatch(/TFC é gerido/);
    expect((await erro(new DefinirTfc(estagiosFalsos({ linha }).deps).executar(coord, 'x', { nota: 14 }))).message).toMatch(/data da defesa/);
    const { deps, registo } = estagiosFalsos({ linha });
    await new DefinirTfc(deps).executar(coord, 'x', { nota: 14, dataDefesa: '2027-07-01' });
    expect(registo.tfc[0][2]).toBe('2027-07-01');
    expect((await erro(new DefinirTfc(estagiosFalsos().deps).executar(coord, 'zz', {}))).codigo).toBe('NAO_ENCONTRADO');
  });

  it('o controller cria com 201', async () => {
    const c = new EstagiosController({ casosDeUso: () => ({ criar: { executar: async () => ({ id: 'n' }) } }) });
    const res = { status(s) { this.s = s; return this; }, json(x) { this.x = x; } };
    await c.criar({ bd: {}, utilizador: coord, dados: { body: {} } }, res);
    expect([res.s, res.x]).toEqual([201, { id: 'n' }]);
  });
});
