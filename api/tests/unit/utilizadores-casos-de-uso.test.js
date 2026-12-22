import { describe, it, expect } from 'vitest';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import { CriarUtilizador, ImportarEquipa, ActualizarUtilizador, ReporPalavraPasse, ListaDeAcessosPdf } from '../../src/aplicacao/utilizadores/index.js';
import { Equipa } from '../../src/dominio/equipa/index.js';
import { UtilizadoresController } from '../../src/controladores/UtilizadoresController.js';

// Fase 3: os casos de uso da equipa da escola com um repositório falso (sem base de dados). Os testes de
// integração (utilizadores, director-mestre, importar…) continuam a provar o comportamento visto de fora.

const director = { id: 'u1', perfil: 'director', escolaId: 'e1', nome: 'Dir' };
const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };

function equipaFalsa(consultas = {}) {
  const registo = { utilizadores: [], professores: [], auditoria: [], pdfs: [] };
  let n = 0;
  const uow = {
    cliente: 'cliente-da-transaccao',
    inserirUtilizador: async (l) => { n += 1; const u = { id: `n${n}`, estado: 'activo', nome_utilizador: `PJ00000${n}`, ...l }; registo.utilizadores.push(u); return u; },
    inserirProfessor: async (l) => registo.professores.push(l),
    numerosDeAgente: async () => ['a-1'],
    emailsComConta: async () => ['usado@x.ao'],
    telefonesOcupados: async () => ['244923000111'],
    utilizador: async (id) => ({ id, nome: 'Antigo', perfil: 'director', estado: 'inactivo', email: null, palavra_passe_hash: 'h' }),
    outroDirectorActivo: async () => true,
    actualizarNomeEstado: async (id, e, d) => ({ id, nome: d.nome ?? 'Antigo', perfil: 'director', estado: d.estado ?? 'inactivo', palavra_passe_hash: 'h' }),
    reporPalavraPasse: async (id) => (id === 'zz' ? null : { id, nome_utilizador: 'PJ123456' }),
    equipaParaAcessos: async () => [
      { nome: 'Sec', email: null, perfil: 'secretaria', estado: 'activo', nome_utilizador: 'PJ1', senha_gerida: true, trocar_palavra_passe: false },
      { nome: 'Prof', email: null, perfil: 'professor', estado: 'activo', nome_utilizador: '4827', senha_gerida: false, trocar_palavra_passe: true },
    ],
    ...consultas,
  };
  const deps = {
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
    ligacao: 'ligacao-do-pedido',
    credenciais: { gerarSenha: () => 'Senha12345', gerarHash: async (t) => `hash:${t}` },
    cabecalho: { dadosEscola: async () => ({ nome: 'Escola' }) },
    pdf: { listaCredenciais: async (d) => { registo.pdfs.push(d); return 'PDF'; } },
    relogio: { hoje: () => '2026-12-21' },
  };
  return { deps, registo };
}

describe('Equipa (domínio)', () => {
  it('separa a importação: n.º de agente em falta, já registado ou repetido, email já com conta ou repetido', () => {
    const { aCriar, recusadas } = Equipa.separarImportacao([
      { nome: 'A', perfil: 'professor' },
      { nome: 'B', perfil: 'professor', numeroAgente: 'A-1' },
      { nome: 'C', perfil: 'professor', numeroAgente: 'A-2' },
      { nome: 'D', perfil: 'professor', numeroAgente: 'a-2' },
      { nome: 'E', perfil: 'secretaria', email: 'usado@x.ao' },
      { nome: 'F', perfil: 'secretaria', email: 'novo@x.ao' },
      { nome: 'G', perfil: 'secretaria', email: 'NOVO@x.ao' },
    ], { agentes: ['a-1'], emails: ['usado@x.ao'] });
    expect(aCriar.map((l) => [l.linha, l.nome])).toEqual([[3, 'C'], [6, 'F']]);
    expect(recusadas.map((r) => r.motivo)).toEqual([
      'Falta o n.º de agente.', 'O n.º de agente A-1 já está registado.', 'O n.º de agente a-2 repete-se no ficheiro.',
      'O email usado@x.ao já tem conta.', 'O email NOVO@x.ao repete-se no ficheiro.',
    ]);
  });
});

describe('Equipa da escola', () => {
  it('cria com palavra-passe provisória (troca no 1.º acesso); o professor recebe a ficha', async () => {
    const { deps, registo } = equipaFalsa();
    const r = await new CriarUtilizador(deps).executar(director, { nome: 'Prof', perfil: 'professor' });
    expect(r).toMatchObject({ palavraPasse: 'Senha12345', utilizador: { nome: 'Prof', perfil: 'professor', nomeUtilizador: 'PJ000001' } });
    expect(registo.utilizadores[0]).toMatchObject({ palavra_passe_hash: 'hash:Senha12345', senha_gerida: false, trocar_palavra_passe: true });
    expect(registo.professores).toEqual([{ escola_id: 'e1', utilizador_id: 'n1' }]);
  });

  it('importa só as linhas válidas, com uma entrada na auditoria', async () => {
    const { deps, registo } = equipaFalsa();
    const r = await new ImportarEquipa(deps).executar(director, [
      { nome: 'C', perfil: 'professor', numeroAgente: 'A-2' }, { nome: 'B', perfil: 'professor', numeroAgente: 'A-1' }]);
    expect(r.criados).toEqual([expect.objectContaining({ linha: 1, numeroAgente: 'A-2', palavraPasse: 'Senha12345' })]);
    expect(r.recusadas).toEqual([{ linha: 2, nome: 'B', motivo: 'O n.º de agente A-1 já está registado.' }]);
    expect(registo.professores[0]).toMatchObject({ numero_agente: 'A-2' });
    expect(registo.auditoria).toEqual([expect.objectContaining({ accao: 'importar', depois: { contas: 1, recusadas: 1 } })]);
  });

  it('telemóvel: recusa o que já está noutra conta da equipa (na criação, na importação e na edição)', async () => {
    const { deps } = equipaFalsa();
    expect((await erro(new CriarUtilizador(deps).executar(director, { nome: 'Nova', perfil: 'professor', telefone: '244923000111' }))).message)
      .toBe('O telemóvel 923 000 111 já está noutra conta da equipa.');
    const r = await new ImportarEquipa(deps).executar(director, [
      { nome: 'C', perfil: 'secretaria', telefone: '244923000111' }, { nome: 'D', perfil: 'secretaria', telefone: '244923000222' },
      { nome: 'E', perfil: 'secretaria', telefone: '244923000222' }]);
    expect(r.recusadas.map((x) => [x.linha, x.motivo])).toEqual([
      [1, 'O telemóvel 923 000 111 já está noutra conta da equipa.'], [3, 'O telemóvel 923 000 222 repete-se no ficheiro.']]);
    expect(r.criados[0].utilizador.telefone).toBe('244923000222');
    expect((await erro(new ActualizarUtilizador(deps).executar(director, 'u7', { telefone: '244923000111' }))).codigo).toBe('CONFLITO');
  });

  it('não se desactiva a si próprio; um director antigo não volta com outro activo', async () => {
    const { deps } = equipaFalsa();
    expect((await erro(new ActualizarUtilizador(deps).executar(director, 'u1', { estado: 'inactivo' }))).message).toMatch(/própria conta/);
    expect((await erro(new ActualizarUtilizador(deps).executar(director, 'd0', { estado: 'activo' }))).message).toMatch(/já tem um director activo/);
  });

  it('repor: não a do próprio director; conta do portal ou de outra escola dá 404', async () => {
    const { deps, registo } = equipaFalsa();
    expect((await erro(new ReporPalavraPasse(deps).executar(director, 'u1'))).message).toMatch(/não é gerida/);
    expect((await erro(new ReporPalavraPasse(deps).executar(director, 'zz'))).estado).toBe(404);
    expect(await new ReporPalavraPasse(deps).executar(director, 'u7')).toEqual({ nomeUtilizador: 'PJ123456', palavraPasse: 'Senha12345' });
    expect(registo.auditoria.at(-1)).toMatchObject({ accao: 'repor_palavra_passe', entidadeId: 'u7' });
  });

  it('a lista de acessos é só do director e fica na auditoria', async () => {
    const { deps, registo } = equipaFalsa();
    expect((await erro(new ListaDeAcessosPdf(deps).executar({ ...director, perfil: 'secretaria' }))).codigo).toBe('PROIBIDO');
    expect(await new ListaDeAcessosPdf(deps).executar(director)).toBe('PDF');
    expect(registo.pdfs[0].linhas).toEqual([
      { nome: 'Sec', perfil: 'Secretaria', utilizador: 'PJ1', telefone: null, email: null, senha: 'Gerada', gerida: true, activo: true },
      { nome: 'Prof', perfil: 'Professor(a)', utilizador: '4827', telefone: null, email: null, senha: 'Provisória', gerida: true, activo: true },
    ]);
    expect(registo.auditoria[0]).toMatchObject({ executor: 'transaccao-propria', accao: 'exportar_credenciais', depois: { contas: 2 } });
  });
});

describe('UtilizadoresController', () => {
  it('importar responde 201 com as linhas do corpo', async () => {
    let recebido;
    const c = new UtilizadoresController({ casosDeUso: () => ({ importar: { executar: async (u, l) => { recebido = l; return { criados: [] }; } } }) });
    const res = { status(s) { this.s = s; return this; }, json(x) { this.x = x; } };
    await c.importar({ bd: {}, utilizador: director, dados: { body: { linhas: [1] } } }, res);
    expect([res.s, res.x, recebido]).toEqual([201, { criados: [] }, [1]]);
  });
});
