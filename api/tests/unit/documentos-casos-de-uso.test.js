import { describe, it, expect } from 'vitest';
import { EventosDaOperacao } from '../../src/dominio/partilhado/eventos.js';
import {
  PautaPdf, TermoPdf, PreviaCertificado, EmitirCertificado, EmitirDeclaracao, DocumentoPdf, ListarDocumentos, MiniPautaTrimestre,
} from '../../src/aplicacao/documentos/index.js';
import { Certificado, DocumentoEmitido } from '../../src/dominio/documentos/index.js';
import { DocumentosController } from '../../src/controladores/DocumentosController.js';

// Fase 3: os casos de uso dos documentos com um repositório falso (sem base de dados) e as regras do
// certificado no domínio. Os testes de integração (documentos, certificados, declaracoes…) continuam a
// provar que o comportamento visto de fora não mudou.

const director = { id: 'u1', perfil: 'director', escolaId: 'e1' };
const professor = { id: 'u3', perfil: 'professor', escolaId: 'e1' };
const erro = async (p) => { try { await p; } catch (e) { return e; } throw new Error('Não lançou erro.'); };
const ALUNO = {
  id: 'a1', nome: 'Ana', nomePai: 'P', nomeMae: 'M', naturalidade: 'Luanda', municipioNaturalidade: 'Luanda',
  provinciaNaturalidade: 'Luanda', documentoNumero: '1', documentoEmissaoLocal: 'Luanda', documentoEmissaoData: '2020-01-01',
  encarregados: [{ principal: true, encarregado: { nome: 'Rosa' } }],
};

function documentosFalsos(consultas = {}, extra = {}) {
  const registo = { inseridos: [], auditoria: [], bloqueios: 0, pdfs: [] };
  const uow = {
    cliente: 'cliente-da-transaccao',
    matriculasDoCiclo: async () => [
      { codigo: '7', matricula: 'm7', ano: '2022', turma_id: 't7' },
      { codigo: '8', matricula: 'm8', ano: '2023', turma_id: 't8' },
      { codigo: '9', matricula: 'm9', ano: '2024', turma_id: 't9' },
    ],
    notasFinaisDaMatricula: async (m) => [{ id: 'd1', nome: 'Matemática', nota_final: { m7: 10, m8: 12, m9: 13 }[m] }],
    classeECursoDaTurma: async (t) => ({ classe_id: `c-${t}`, curso_id: null }),
    bloquearNumeracao: async () => { registo.bloqueios += 1; },
    proximoNumero: async () => 7,
    inserirDocumento: async (d) => { registo.inseridos.push(d); return 'doc1'; },
    documento: async (id) => ({ id, tipo: 'certificado', numero_texto: '7/2026', emitido_por: 'Director' }),
    documentosDoAluno: async () => [{ id: 'doc1', numero_texto: '7/2026' }],
    dadosDoDocumento: async () => ({ tipo: 'declaracao_notas', dados: { numeroTexto: '3/2026' } }),
    matriculaDoAno: async () => ({ id: 'm9', turma_id: 't9', estado: 'activa', ano: '2026', activo: true }),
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
    alunos: { obterAluno: async () => ALUNO },
    turmas: {
      obterTurmaAcessivel: async () => ({ id: 't9', designacao_curta: '9.ª A', avaliacao_qualitativa: false }),
      disciplinasDaTurma: async () => [{ id: 'd1', nome: 'Matemática', chave: true }],
    },
    notas: {
      obterGrelha: async () => ({}),
      pautaTrimestral: async () => 'pauta-t', pautaFinal: async () => 'pauta-f',
      apresentarPauta: () => ({ disciplinas: [], turma: { notaMinimaAprovacao: 10, classeDeExame: false },
        linhas: [{ aluno: { nome: 'Ana' }, notas: { MAT: 12 }, negativas: 0, situacao: 'transita' }] }),
    },
    conselho: { miniPautaModeloPdf: async (...a) => ({ miniPauta: a }) },
    historico: { notasDaClasse: async () => ({ notas: [], ano: null }) },
    portal: { resumoMatricula: async () => ({
      tipo: 'notas', matricula: { classe: '9.ª', curso: 'x' }, trimestresPublicados: [1], disciplinas: [], situacao: null,
    }) },
    transicao: { decidirTransicao: () => ({ situacao: 'transita' }) },
    cabecalho: { contexto: async () => ({ escola: { nome: 'E' } }), dadosEscola: async () => ({ nome: 'Escola' }), hoje: () => '2026-12-21' },
    pdf: {
      pauta: async (d) => { registo.pdfs.push(['pauta', d]); return 'PDF'; },
      termo: async (d) => { registo.pdfs.push(['termo', d]); return 'PDF'; },
      certificado: async (d) => { registo.pdfs.push(['certificado', d]); return 'PDF-C'; },
      declaracao: async (d) => { registo.pdfs.push(['declaracao', d]); return 'PDF-D'; },
    },
    ...extra,
  };
  return { deps, registo };
}

describe('Certificado (domínio)', () => {
  const base = (over = {}) => ({
    ciclo: 'i_ciclo', aluno: ALUNO,
    porClasse: new Map([['7', { ano: '2022' }], ['8', { ano: '2023' }], ['9', { ano: '2024' }]]), doHistorico: new Map(),
    ordem: new Map([['d1', 'Matemática']]), existe: new Set(['d1|7', 'd1|8', 'd1|9']),
    notas: new Map([['d1|7', 10], ['d1|8', 12], ['d1|9', 13]]), componentes: new Map(), curso: null, ...over,
  });

  it('média da disciplina e média geral arredondadas; completo quando não falta nada', () => {
    const p = Certificado.previa(base());
    expect(p.disciplinas[0]).toMatchObject({ media: 12, notas: [10, 12, 13], existe: [true, true, true] });
    expect(p).toMatchObject({ mediaGeral: 12, completo: true, emFalta: [], anoConclusao: '2024' });
  });

  it('diz que classe falta e que dados pessoais faltam', () => {
    const p = Certificado.previa(base({ porClasse: new Map([['7', { ano: '2022' }]]), aluno: { ...ALUNO, nomePai: null } }));
    expect(p.emFalta).toEqual(['notas da 8.ª classe (matrícula no sistema ou histórico escolar)', 'notas da 9.ª classe (matrícula no sistema ou histórico escolar)']);
    expect(p.dadosEmFalta).toEqual(['nome do pai']);
    expect(p.completo).toBe(false);
  });

  it('técnico-profissional: CFC = (4×MA + PAP + NEC) / 6 e curso do ramo certo', () => {
    const p = Certificado.previa(base({
      ciclo: 'ii_ciclo_tecnico',
      porClasse: new Map([['10', { ano: '2022' }], ['11', { ano: '2023' }], ['12', { ano: '2024' }]]),
      existe: new Set(['d1|10', 'd1|11', 'd1|12']), notas: new Map([['d1|10', 12], ['d1|11', 12], ['d1|12', 12]]),
      curso: { nome: 'Informática', ramo: 'tecnico_profissional' }, estagio: { nota: 18, tfc_nota: 18, ano: '2025' },
    }));
    expect(p.tecnico).toEqual({ ma: 12, pap: 18, nec: 18, cfc: 14, formula: '4ma_pap_nec' });
    expect(p.mediaGeral).toBe(14);
    expect(p.anoConclusao).toBe('2025');
  });

  it('técnico-profissional com a fórmula do modelo oficial: CFC = (2 × PC + PAP) / 3, sem pedir a nota do estágio', () => {
    const p = Certificado.previa(base({
      ciclo: 'ii_ciclo_tecnico', formula: '2pc_pap',
      porClasse: new Map([['10', { ano: '2022' }], ['11', { ano: '2023' }], ['12', { ano: '2024' }]]),
      existe: new Set(['d1|10', 'd1|11', 'd1|12']), notas: new Map([['d1|10', 12], ['d1|11', 12], ['d1|12', 12]]),
      curso: { nome: 'Informática', ramo: 'tecnico_profissional' }, estagio: { nota: null, tfc_nota: 15, ano: '2025' },
    }));
    // (2 × 12 + 15) / 3 = 13
    expect(p.tecnico).toEqual({ ma: 12, pap: 15, nec: null, cfc: 13, formula: '2pc_pap' });
    expect(p.mediaGeral).toBe(13);
    expect(p.emFalta).not.toContain('nota do estágio curricular (NEC)');
  });

  it('Formação Profissional Básica: 7.ª a 9.ª, componentes do catálogo e CFC = (2 × PC + PAT) / 3', () => {
    const p = Certificado.previa(base({
      ciclo: 'i_ciclo_tecnico',
      porClasse: new Map([['7', { ano: '2022' }], ['8', { ano: '2023' }], ['9', { ano: '2024' }]]),
      existe: new Set(['d1|7', 'd1|8', 'd1|9']), notas: new Map([['d1|7', 11], ['d1|8', 12], ['d1|9', 13]]),
      componentes: new Map([['d1', 'tecnica']]),
      curso: { nome: 'Operador de Informática', ramo: 'tecnico_profissional' }, estagio: { nota: null, tfc_nota: 15, ano: '2024' },
    }));
    // PC = 12; (2 × 12 + 15) / 3 = 13
    expect(p.tecnico).toEqual({ ma: 12, pap: 15, nec: null, cfc: 13, formula: '2pc_pap' });
    expect(p.mediaGeral).toBe(13);
    expect(p.componentes.map((c) => c.chave)).toEqual(['geral', 'especifica', 'tecnica']);
    expect(p.emFalta).toEqual([]);
    const semCurso = Certificado.previa(base({ ciclo: 'i_ciclo_tecnico', porClasse: new Map(), curso: null }));
    expect(semCurso.emFalta).toContain('curso do aluno (matrícula no sistema numa classe do I Ciclo)');
    expect(semCurso.emFalta).toContain('nota da prova de aptidão técnica (PAT: nota do TFC)');
    const geral = Certificado.previa(base({ ciclo: 'i_ciclo_tecnico', porClasse: new Map(), curso: { nome: 'Ensino geral', ramo: 'geral' } }));
    expect(geral.emFalta).toContain('o curso Ensino geral é do ensino geral: escolha o certificado do I Ciclo geral');
  });

  it('curso do ensino geral no certificado técnico: pede o certificado certo', () => {
    const p = Certificado.previa(base({ ciclo: 'ii_ciclo_tecnico', porClasse: new Map(), curso: { nome: 'CFB', ramo: 'geral' } }));
    expect(p.emFalta).toContain('o curso CFB é do ensino geral: escolha o certificado do II Ciclo geral');
  });

  it('numeração e nome do ficheiro', () => {
    expect(DocumentoEmitido.numeroTexto(3, 2026)).toBe('3/2026');
    expect(DocumentoEmitido.numeroTexto(null, 2026)).toBe('RASCUNHO');
    expect(DocumentoEmitido.nomeFicheiro('declaracao_frequencia', '3/2026')).toBe('declaracao-frequencia-3-2026.pdf');
  });
});

describe('Certificados e declarações', () => {
  it('a prévia junta as notas das três classes do sistema', async () => {
    const { deps } = documentosFalsos();
    const p = await new PreviaCertificado(deps).executar(director, 'a1', 'i_ciclo');
    expect(p.disciplinas).toEqual([expect.objectContaining({ id: 'd1', notas: [10, 12, 13], media: 12 })]);
    expect(p.completo).toBe(true);
  });

  it('emitir: bloqueia a numeração, grava o N.º 7/2026 e regista na transacção', async () => {
    const { deps, registo } = documentosFalsos();
    const r = await new EmitirCertificado(deps).executar(director, 'a1', { ciclo: 'i_ciclo' });
    expect(registo.bloqueios).toBe(1);
    expect(registo.inseridos[0]).toMatchObject({ tipo: 'certificado', ciclo: 'i_ciclo', numero: 7, ano: 2026, rascunho: false });
    expect(registo.inseridos[0].dados).toMatchObject({ numeroTexto: '7/2026', escola: { nome: 'Escola' }, mediaGeral: 12 });
    expect(registo.auditoria[0]).toMatchObject({ executor: 'cliente-da-transaccao', accao: 'emitir_certificado', depois: { documento: 'doc1' } });
    expect(r).toMatchObject({ id: 'doc1', numeroTexto: '7/2026' });
  });

  it('incompleto: 422 com o que falta; o rascunho passa sem número', async () => {
    const { deps, registo } = documentosFalsos({ matriculasDoCiclo: async () => [] });
    const e = await erro(new EmitirCertificado(deps).executar(director, 'a1', { ciclo: 'i_ciclo' }));
    expect(e).toMatchObject({ estado: 422, codigo: 'CERTIFICADO_INCOMPLETO' });
    await new EmitirCertificado(deps).executar(director, 'a1', { ciclo: 'i_ciclo', rascunho: true });
    expect(registo.bloqueios).toBe(0);
    expect(registo.inseridos[0]).toMatchObject({ numero: null, rascunho: true, dados: { numeroTexto: 'RASCUNHO' } });
  });

  it('declaração de frequência exige matrícula activa no ano activo', async () => {
    const { deps } = documentosFalsos({ matriculaDoAno: async () => ({ id: 'm', estado: 'concluida', activo: true }) });
    expect((await erro(new EmitirDeclaracao(deps).executar(director, 'a1', { tipo: 'frequencia' }))).message)
      .toMatch(/matrícula activa/);
  });

  it('declaração de notas numerada pelo seu tipo', async () => {
    const { deps, registo } = documentosFalsos();
    await new EmitirDeclaracao(deps).executar(director, 'a1', { tipo: 'notas', finalidade: 'Bolsa' });
    expect(registo.inseridos[0]).toMatchObject({ tipo: 'declaracao_notas', numero: 7, dados: { finalidade: 'Bolsa', matricula: { curso: null } } });
    expect(registo.auditoria[0]).toMatchObject({ accao: 'emitir_declaracao_notas' });
  });
});

describe('PDFs e documentos emitidos', () => {
  it('a pauta da Iniciação não tem PDF com notas', async () => {
    const { deps } = documentosFalsos({}, {});
    deps.turmas.obterTurmaAcessivel = async () => ({ avaliacao_qualitativa: true });
    expect((await erro(new PautaPdf(deps).executar(director, 't1', 1))).message).toMatch(/Iniciação/);
  });

  it('a pauta final da Iniciação em PDF leva os textos dos três trimestres e a situação', async () => {
    const { deps, registo } = documentosFalsos();
    const avaliacoes = { 1: 'Suficiente', 2: null, 3: null };
    deps.turmas.obterTurmaAcessivel = async () => ({ avaliacao_qualitativa: true });
    deps.notas.apresentarPauta = () => ({ disciplinas: [], turma: {}, linhas: [{ aluno: { nome: 'Ana' }, avaliacoes, situacao: 'pendente' }] });
    deps.pdf.pautaDescritiva = async (d) => { registo.pdfs.push(['pautaDescritiva', d]); return 'PDF'; };
    expect(await new PautaPdf(deps).executar(director, 't1')).toBe('PDF');
    expect(registo.pdfs).toEqual([['pautaDescritiva', { escola: { nome: 'E' }, linhas: [{ nome: 'Ana', avaliacoes, situacao: 'pendente' }] }]]);
  });

  it('a pauta final passa as linhas ao gerador', async () => {
    const { deps, registo } = documentosFalsos();
    await new PautaPdf(deps).executar(director, 't9');
    expect(registo.pdfs[0][1]).toMatchObject({ final: true, disciplinas: [{ sigla: 'MAT', chave: false }], linhas: [{ nome: 'Ana', votos: {} }] });
  });

  it('a mini-pauta do trimestre verifica o acesso e pede o PDF ao conselho até esse trimestre', async () => {
    const { deps } = documentosFalsos();
    expect(await new MiniPautaTrimestre(deps).executar(director, 't9', 'd1', '2')).toEqual({ miniPauta: [director, 't9', 'd1', 2] });
  });

  it('o termo junta o ano pedido e o anterior e regista na auditoria', async () => {
    const { deps, registo } = documentosFalsos({
      matriculasDoAluno: async () => [{ id: 'm9', turma_id: 't9', ano_lectivo_id: 'al9' }, { id: 'm8', turma_id: 't8', ano_lectivo_id: 'al8' }],
      turmaDoTermo: async (t) => ({ id: t, classe_codigo: t.slice(1), nome: 'A', ano: '2026', dt: 'Lurdes', nota_minima_aprovacao: 10 }),
      numeroNaTurma: async () => 4,
      mtsDaMatricula: async () => [{ disciplina_id: 'd1', trimestre: 1, mt: 11 }],
      faltasDaMatricula: async () => [{ disciplina_id: 'd1', trimestre: 2, n: 3 }],
      resultadosDaMatricula: async () => [{ disciplina_id: 'd1', mfd: 11, exame: null, nota_final: 11 }],
    });
    await new TermoPdf(deps).executar(director, 'a1', {});
    const d = registo.pdfs[0][1];
    expect(d.anos.map((a) => a.classe)).toEqual(['9.ª', '8.ª']);
    expect(d.anos[0].disciplinas[0]).toMatchObject({ ct: [11, null, null], f: [0, 3, 0], cf: 11, obs: 'Aprovado' });
    expect(d.encarregado).toEqual({ nome: 'Rosa' });
    expect(registo.auditoria[0]).toMatchObject({ executor: 'transaccao-propria', accao: 'emitir_termo' });
  });

  it('reimprimir: o professor não pode; a declaração sai com o nome do seu tipo', async () => {
    const { deps } = documentosFalsos();
    expect((await erro(new DocumentoPdf(deps).executar(professor, 'doc1'))).estado).toBe(403);
    expect(await new DocumentoPdf(deps).executar(director, 'doc1')).toEqual({ nome: 'declaracao-notas-3-2026.pdf', pdf: 'PDF-D' });
  });

  it('lista os documentos do aluno em camelCase', async () => {
    const { deps } = documentosFalsos();
    expect(await new ListarDocumentos(deps).executar(director, 'a1')).toEqual([{ id: 'doc1', numeroTexto: '7/2026' }]);
  });
});

describe('DocumentosController', () => {
  it('emitir responde 201 com o documento', async () => {
    const c = new DocumentosController({ casosDeUso: () => ({ emitirCertificado: { executar: async () => ({ id: 'doc1' }) } }) });
    const res = { status(s) { this.s = s; return this; }, json(x) { this.x = x; } };
    await c.emitir({ bd: {}, utilizador: director, dados: { params: { id: 'a1' }, body: {} } }, res);
    expect([res.s, res.x]).toEqual([201, { id: 'doc1' }]);
  });
});
