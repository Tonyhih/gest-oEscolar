import { describe, it, expect } from 'vitest';
import { MiniPautaModeloPdf } from '../../src/aplicacao/conselho/Vistas.js';

// A classificação final na mini-pauta em PDF: sai na do 3.º trimestre e na final; nas do 1.º e do 2.º fica por preencher.
const tri = (mt) => ({ mac: mt, cpp: mt, cp2: mt, mt });
/** Um aluno fictício com as MT dadas, como sai da consulta (as chaves da base de dados). */
const aluno = (mts, mais = {}) => {
  const completo = mts.every((v) => v !== null);
  const mfd = completo ? (mts[0] + mts[1] + mts[2]) / 3 : null;
  return { matricula: 'm1', aluno: { nome: 'Ana Fictícia', sexo: 'F' }, mts, trimestres: mts.map((v) => (v === null ? null : tri(v))),
    ajuste: null, mfd, exame: null, cf: null, nota_calculada: completo ? Math.round(mfd) : null, votos: 0,
    nota_final: completo ? Math.round(mfd) : null, ...mais };
};

async function miniPauta(linha, ate, turma = {}) {
  let dados;
  const caso = new MiniPautaModeloPdf({
    repositorio: { consultas: {
      miniPautaAnual: async () => [linha], professorDaDisciplina: async () => 'Professor Fictício',
      matriculasPorEstadoESexo: async () => [{ estado: 'activa', sexo: 'F', n: 1 }], cicloDaClasse: async () => 'i_ciclo',
    } },
    turmas: {
      obterTurmaAcessivel: async () => ({ id: 't1', nome: 'A', classe_codigo: '7', ramo: 'geral', classe_de_exame: false,
        nota_minima_aprovacao: 10, escala_maxima: 20, disciplinasDoProfessor: ['d1'], ...turma }),
      disciplinasDaTurma: async () => [{ id: 'd1', sigla: 'MAT', nome: 'Matemática', chave: true }],
    },
    documentos: { contexto: async () => ({}), miniPautaModelo: (d) => { dados = d; return Buffer.from(''); } },
  });
  await caso.executar({ perfil: 'director' }, 't1', 'd1', ate);
  return { ...dados.linhas[0], perfil: dados.perfil.at(-1).linhas.map((l) => l.rotulo), comClassificacao: dados.comClassificacao };
}

describe('Classificação final na mini-pauta em PDF', () => {
  it('a do 3.º trimestre traz a CF = média das três MT, arredondada, e entra no Perfil de Aproveitamento', async () => {
    const r = await miniPauta(aluno([12, 14, 15]), 3); // 41 / 3 = 13,67 → 14
    expect(r).toMatchObject({ media: 14, comClassificacao: true });
    expect(r.perfil).toEqual(['MAC', 'NPP', 'NPT', 'MT', 'CF']);
  });

  it('as do 1.º e do 2.º trimestre deixam-na por preencher, mesmo com o ano já completo', async () => {
    for (const ate of [1, 2]) {
      const r = await miniPauta(aluno([12, 14, 15]), ate);
      expect(r).toMatchObject({ media: null, votos: false, comClassificacao: false });
      expect(r.perfil).not.toContain('CF');
    }
  });

  it('sem um dos trimestres não há CF', async () => {
    expect((await miniPauta(aluno([12, null, 15]), 3)).media).toBeNull();
  });

  it('no técnico chama-se MF', async () => {
    const r = await miniPauta(aluno([9, 10, 11]), 3, { ramo: 'tecnico_profissional', classe_codigo: '10' });
    expect(r.media).toBe(10);
    expect(r.perfil).toEqual(['MAC', 'CP1', 'CP2', 'MT', 'MF']);
  });

  it('na classe de exame, a do 3.º trimestre traz a CAP, a PF e a CF; sem a PF, só a CAP', async () => {
    const exame = { classe_de_exame: true, classe_codigo: '9' };
    expect(await miniPauta(aluno([12, 12, 12], { exame: 15, cf: 13.8, nota_calculada: 14, nota_final: 14 }), 3, exame))
      .toMatchObject({ media: 12, pf: 15, cf: 14 });
    expect(await miniPauta(aluno([12, 12, 12], { nota_calculada: null, nota_final: null }), 3, exame))
      .toMatchObject({ media: 12, pf: null, cf: null });
  });

  it('com voto do conselho, a CF é a nota final e vai marcada; as notas do trimestre são as do professor', async () => {
    const ajuste = { acrescimo: 4.5, mfd: 9.5, cf: null, trimestres: [9.5, 9.5, 9.5].map(tri) };
    const linha = aluno([8, 8, 8], { votos: 2, nota_final: 10, ajuste });
    const trimestre = await miniPauta(linha, 3);
    expect(trimestre).toMatchObject({ media: 10, votos: true });
    expect(trimestre.trimestres.map((t) => t.mt)).toEqual([8, 8, 8]);
    expect((await miniPauta(linha)).trimestres.map((t) => t.mt)).toEqual([9.5, 9.5, 9.5]);
  });
});
