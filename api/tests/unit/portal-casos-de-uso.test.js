import { describe, it, expect } from 'vitest';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import { DarAcessoEncarregado, DarAcessoAluno, Educandos, ResumoAluno, BoletimPdf, resumoMatricula } from '../../src/aplicacao/portal/index.js';
import { Portal } from '../../src/dominio/portal/index.js';
import { PortalController } from '../../src/controladores/PortalController.js';

// Fase 3: os casos de uso do portal com um repositório falso (sem base de dados). Os testes de integração
// (portal, portal-aluno, boletim…) continuam a provar que só se mostra o que a escola publicou.

const secretaria = { id: 'u2', perfil: 'secretaria', escolaId: 'e1' };
const encarregado = { id: 'ue', perfil: 'encarregado', escolaId: 'e1' };
const aluno = { id: 'ua', perfil: 'aluno', escolaId: 'e1' };
const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };
const TURMA = { id: 't1', designacao_curta: '7.ª A', turno: 'manha', director_turma: 'Lurdes', escala_maxima: 20, nota_minima_aprovacao: '10',
  minimo_negativa: '7', max_negativas: 2, classe_de_exame: false, avaliacao_qualitativa: false, apenas_estagio: false, ramo_classe: 'geral',
  classe_id: 'c7', curso_id: null };

function portalFalso(consultas = {}, extra = {}) {
  const registo = { contas: [], ligados: [], auditoria: [], pdfs: [] };
  const uow = {
    cliente: 'cliente-da-transaccao',
    encarregadoParaAlterar: async () => ({ id: 'ee1', nome: 'Rosa', utilizador_id: null }),
    alunoParaAlterar: async () => ({ id: 'a1', nome: 'Ana', utilizador_id: null }),
    inserirConta: async (d) => { registo.contas.push(d); return { id: 'u9', nome: d.nome, email: d.email, perfil: d.perfil, estado: 'activo' }; },
    ligarEncarregadoAConta: async (...a) => registo.ligados.push(a),
    ligarAlunoAConta: async (...a) => registo.ligados.push(a),
    alunosDaConta: async () => [{ id: 'a1', nome: 'Ana', numero_processo: 'ESC-0001' }],
    matriculaActiva: async () => ({ id: 'm1', turma_id: 't1', ano: '2026/2027', ano_id: 'al1' }),
    faltasUmaAUma: async () => [{ id: 'f1', data: '2026-12-01', sigla: 'MAT' }],
    escolaDoPortal: async () => ({ nome: 'Escola', telefone: '9', email_contacto: 'e@x', morada: 'R', horario_atendimento: 'H', instrucoes_pagamento: 'I',
      propinas_no_portal_aluno: false, limite_aviso_faltas: 5 }),
    propinasNoPortalAluno: async () => false,
    trimestresDoAno: async () => [{ numero: 1, comecou: true, por_acabar: false }, { numero: 2, comecou: true, por_acabar: true }, { numero: 3, comecou: false, por_acabar: true }],
    turmaDoResumo: async () => ({ ...TURMA }),
    trimestresPublicados: async () => [1],
    faltasPorDisciplina: async () => [{ sigla: 'MAT', nome: 'Matemática', trimestre: 2, justificadas: 0, injustificadas: 4, disciplinares: 0 }],
    notasPublicadas: async () => [{ disciplina_id: 'd1', trimestre: 1, ac1: '12', ac2: null, ac3: null, ac4: null, ac5: null, mac: '12', npp: '11', npt: '13', mt: 12, so_mac: false }],
    resultadosFinais: async () => [],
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
    ligacao: { query: async (sql) => { if (/plano_disciplinas/.test(sql)) return { rows: [{ id: 'd1', sigla: 'MAT', nome: 'Matemática', chave: true }] }; return { rows: [] }; } },
    credenciais: { gerarHash: async (t) => `hash:${t}`, gerarPalavraPasseProvisoria: () => 'Provisoria1' },
    avaliacao: { notaNecessaria: () => ({ precisa: 8 }) },
    provas: { proximas: async () => [{ data: '2027-01-10', sigla: 'MAT' }] },
    financas: { fichaFinanceira: async () => ({ totais: { divida: 100 }, cobrancas: [{ estado: 'pendente' }, { estado: 'paga' }],
      pagamentos: [{ id: 'p1', estado: 'valido', numeroTexto: '1/2026', dataPagamento: 'd', valorTotal: 1, itens: [], extra: 'x' }] }) },
    cabecalho: { dadosEscola: async () => ({ nome: 'Escola' }) },
    pdf: { boletim: async (d) => { registo.pdfs.push(d); return 'PDF'; } },
    ...extra,
  };
  return { deps, registo, uow };
}

describe('Regras do portal (domínio)', () => {
  it('trimestre em curso, alertas de faltas e nome do boletim', () => {
    expect(Portal.trimestreEmCurso([{ numero: 1, comecou: false, por_acabar: true }])).toBe(1);
    expect(Portal.trimestreEmCurso([{ numero: 1, comecou: true, por_acabar: false }, { numero: 2, comecou: true, por_acabar: false }])).toBe(2);
    expect(Portal.alertasFaltas([{ sigla: 'MAT', nome: 'M', trimestre: 2, injustificadas: 4 }], 2, 5))
      .toEqual([{ sigla: 'MAT', nome: 'M', injustificadas: 4, limite: 5, faltam: 1 }]);
    expect(Portal.nomeDoBoletim(1, 'Ana Lúcia')).toBe('boletim-1-trimestre-ana-lucia.pdf');
    expect(() => Portal.trimestreDoBoletim(2, [1])).toThrow(/ainda não foi publicado/);
  });
});

describe('«Não transita» espera pelo conselho de notas', () => {
  const nao = { situacao: 'nao_transita', negativas: 3, motivos: ['Mais de 2 negativas.'] };
  const notas = (mt) => ({
    trimestresPublicados: async () => [1, 2, 3],
    notasPublicadas: async () => [1, 2, 3].map((trimestre) => ({ disciplina_id: 'd1', trimestre, mt })),
    resultadosFinais: async () => [{ disciplina_id: 'd1', nota_final: mt, exame: null }],
    matriculaActiva: async () => ({ id: 'm1', turma_id: 't1', ano: '2026/2027', ano_id: 'al1', ano_activo: true }),
    conselhoFechado: async () => false,
  });

  it('até a acta fechar é pendente, sem o motivo; depois, ou noutro ano lectivo, vale', () => {
    const espera = Portal.situacaoVisivel(nao, { conselhoFechado: false, anoActivo: true });
    expect(espera).toEqual({ situacao: 'pendente', negativas: 0, motivos: ['O resultado sai depois do conselho de notas.'], aguarda: 'conselho' });
    expect(Portal.situacaoVisivel(nao, { conselhoFechado: true, anoActivo: true })).toBe(nao);
    expect(Portal.situacaoVisivel(nao, { conselhoFechado: false, anoActivo: false })).toBe(nao);
    const transita = { situacao: 'transita', negativas: 0, motivos: [] };
    expect(Portal.situacaoVisivel(transita, { conselhoFechado: false, anoActivo: true })).toBe(transita);
    expect(Portal.situacaoVisivel(null, { conselhoFechado: false, anoActivo: true })).toBeNull();
  });

  it('o resumo e o boletim do portal não dizem «não transita» antes do fim do conselho', async () => {
    const antes = portalFalso(notas(5));
    expect((await new ResumoAluno(antes.deps).executar(aluno, 'a1')).situacao).toMatchObject({ situacao: 'pendente', aguarda: 'conselho' });
    await new BoletimPdf(antes.deps).executar(aluno, 'a1', { trimestre: 3 });
    expect(antes.registo.pdfs[0].situacao.situacao).toBe('pendente');
    const depois = portalFalso({ ...notas(5), conselhoFechado: async () => true });
    expect((await new ResumoAluno(depois.deps).executar(encarregado, 'a1')).situacao.situacao).toBe('nao_transita');
    expect((await new ResumoAluno(portalFalso(notas(14)).deps).executar(aluno, 'a1')).situacao.situacao).toBe('transita');
  });
});

describe('Contas do portal', () => {
  it('dá acesso ao encarregado com palavra-passe provisória e liga a conta', async () => {
    const { deps, registo } = portalFalso();
    const r = await new DarAcessoEncarregado(deps).executar(secretaria, 'ee1', { email: 'rosa@x.ao' });
    expect(r).toMatchObject({ palavraPasseProvisoria: 'Provisoria1', utilizador: { id: 'u9', perfil: 'encarregado' } });
    expect(registo.contas[0]).toMatchObject({ escolaId: 'e1', nome: 'Rosa', hash: 'hash:Provisoria1' });
    expect(registo.ligados).toEqual([['ee1', 'u9', 'rosa@x.ao']]);
    expect(registo.auditoria[0]).toMatchObject({ executor: 'cliente-da-transaccao', accao: 'acesso_portal_encarregado' });
  });

  it('quem já tem acesso dá 409', async () => {
    const { deps } = portalFalso({ alunoParaAlterar: async () => ({ id: 'a1', utilizador_id: 'ux' }) });
    expect((await erro(new DarAcessoAluno(deps).executar(secretaria, 'a1', { email: 'a@x' }))).estado).toBe(409);
  });
});

describe('O que o encarregado e o aluno vêem', () => {
  it('educandos em camelCase', async () => {
    expect(await new Educandos(portalFalso().deps).executar(encarregado)).toEqual([{ id: 'a1', nome: 'Ana', numeroProcesso: 'ESC-0001' }]);
  });

  it('um aluno que não é seu dá 404', async () => {
    expect((await erro(new ResumoAluno(portalFalso().deps).executar(encarregado, 'a9'))).estado).toBe(404);
  });

  it('só as MT dos trimestres publicados; alertas e quanto preciso', async () => {
    const r = await new ResumoAluno(portalFalso().deps).executar(encarregado, 'a1');
    expect(r.disciplinas[0]).toMatchObject({ sigla: 'MAT', trimestres: [12, null, null], alvo: { precisa: 8 }, notaFinal: null });
    expect(r.disciplinas[0].avaliacoes[0]).toMatchObject({ mac: 12, npp: 11, npt: 13, mt: 12 });
    expect(r.trimestreEmCurso).toBe(2);
    expect(r.alertasFaltas).toEqual([{ sigla: 'MAT', nome: 'Matemática', injustificadas: 4, limite: 5, faltam: 1 }]);
    expect(r.escola).toMatchObject({ emailContacto: 'e@x' });
    expect(r.financas.pendentes).toHaveLength(1);
    expect(r.financas.pagamentos[0]).not.toHaveProperty('extra');
  });

  it('o aluno não vê as propinas se a escola não deixar', async () => {
    const r = await new ResumoAluno(portalFalso().deps).executar(aluno, 'a1');
    expect(r.financas).toBeNull();
  });

  it('sem matrícula activa, só o aluno', async () => {
    expect(await new ResumoAluno(portalFalso({ matriculaActiva: async () => null }).deps).executar(encarregado, 'a1'))
      .toEqual({ aluno: { id: 'a1', nome: 'Ana', numeroProcesso: 'ESC-0001' }, matricula: null });
  });

  it('a turma descritiva devolve as descritivas publicadas', async () => {
    const { deps, uow } = portalFalso({ turmaDoResumo: async () => ({ ...TURMA, avaliacao_qualitativa: true }), descritivasPublicadas: async () => [{ trimestre: 1, texto: 'Bom' }] });
    const r = await resumoMatricula(deps.ligacao, encarregado, { id: 'a1' }, { id: 'm1', turma_id: 't1', ano: '2026' }, uow);
    expect(r).toMatchObject({ tipo: 'descritiva', descritivas: [{ trimestre: 1, texto: 'Bom' }] });
  });
});

describe('Boletim', () => {
  it('o último trimestre publicado por omissão, com o nome do aluno no ficheiro', async () => {
    const { deps, registo } = portalFalso();
    expect(await new BoletimPdf(deps).executar(encarregado, 'a1')).toEqual({ nome: 'boletim-1-trimestre-ana.pdf', pdf: 'PDF' });
    expect(registo.pdfs[0]).toMatchObject({ trimestre: 1, trimestres: [1], situacao: null, disciplinas: [{ sigla: 'MAT', mts: [12] }] });
  });

  it('sem notas publicadas não há boletim', async () => {
    const { deps } = portalFalso({ trimestresPublicados: async () => [] });
    expect((await erro(new BoletimPdf(deps).executar(encarregado, 'a1'))).message).toMatch(/Ainda não há notas publicadas/);
  });
});

describe('PortalController', () => {
  it('dar acesso responde 201', async () => {
    const c = new PortalController({ casosDeUso: () => ({ acessoAluno: { executar: async () => ({ ok: 1 }) } }) });
    const res = { status(s) { this.s = s; return this; }, json(x) { this.x = x; } };
    await c.acessoAluno({ bd: {}, utilizador: secretaria, dados: { params: { id: 'a1' }, body: {} } }, res);
    expect([res.s, res.x]).toEqual([201, { ok: 1 }]);
  });
});
