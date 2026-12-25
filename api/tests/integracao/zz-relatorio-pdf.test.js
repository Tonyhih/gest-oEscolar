import { it, expect } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { criarContexto, A, turmaDe, disciplinaDe, alunoPorNome } from './contexto.js';
import { hojeEmAngola } from '../../src/util/relogio.js';
import { relatorioConselho } from '../../src/pdf/documentos/relatorioConselho.js';

it('gera o relatório do conselho em PDF (dados inventados)', async () => {
  const ctx = await criarContexto();
  const t7 = await turmaDe(ctx, 'LDA-101', '7');
  const [fis, mat, lp, geo] = await Promise.all(['FIS', 'MAT', 'LP', 'GEO'].map((s) => disciplinaDe(ctx, 'LDA-101', s)));
  const [isabel, joaquim, graca, helder] = await Promise.all(['Isabel Ndala', 'Joaquim Muteka', 'Graça Lukeny', 'Hélder Cassoma'].map((n) => alunoPorNome(ctx, n)));
  await ctx.bd.query(`INSERT INTO publicacoes (escola_id, turma_id, trimestre, publicado_por)
    SELECT t.escola_id, t.id, 3, u.id FROM turmas t, utilizadores u WHERE t.id = $1 AND u.email = $2`, [t7, A.director]);
  const base = `/turmas/${t7}/conselho`;
  const pdf = async (nome) => {
    const r = await ctx.como(A.adao).get(`${base}/relatorio?formato=pdf`).buffer(true).parse((res, cb) => { const p = []; res.on('data', (c) => p.push(c)); res.on('end', () => cb(null, Buffer.concat(p))); });
    expect(r.status).toBe(200);
    mkdirSync('saida', { recursive: true }); writeFileSync(`saida/${nome}.pdf`, r.body);
  };
  const lib = await ctx.como('subpedagogico@lda101.test').post(`${base}/libertar`).send({ dia: hojeEmAngola() });
  expect(lib.status).toBe(200);
  expect((await ctx.como(A.adao).patch(base).send({ data: hojeEmAngola(), presentes: lib.body.professores.map((p) => p.id), observacoes: 'O conselho reconheceu o esforço dos alunos e recomendou acompanhamento a Matemática e a Física no próximo ano lectivo.' })).status).toBe(200);
  const lancar = await ctx.como(A.adao).put(`/turmas/${t7}/disciplinas/${lp}/notas?trimestre=3&justificacao=${encodeURIComponent('Decisão do conselho de notas')}`).send([{ matricula: graca.matricula, ac: [14, 14, 14, 14, 14], npp: 14, npt: 16 }]);
  expect(lancar.status).toBe(200);
  const v = await ctx.como(A.adao).put(`${base}/votos`).send([
    { matricula: isabel.matricula, disciplina: fis, valores: 3, justificacao: 'Esforço e assiduidade' },
    { matricula: joaquim.matricula, disciplina: mat, valores: 1 },
    { matricula: helder.matricula, disciplina: geo, valores: 2, justificacao: 'Melhorou no 3.º trimestre; participação nas aulas' }]);
  expect(v.status).toBe(200);
  await pdf('1-provisorio');
  expect((await ctx.como(A.adao).post(`${base}/fechar`)).status).toBe(200);
  await pdf('2-definitivo');

  // Turma grande: nomes compridos, muitos votos e muitas alterações
  const nomes = ['Conceição Esperança dos Santos Ngunza', 'João Baptista Muhongo da Silva', 'Ângela Mbala', 'Domingos António Fernandes Tchikuteny Kapitango', 'Inês Lourenço'];
  const m = (n) => ({ total: n, M: Math.floor(n / 2), F: Math.ceil(n / 2) });
  const muitos = Array.from({ length: 34 }, (_, i) => ({ aluno: `${nomes[i % 5]} ${i + 1}`, sigla: ['FIS', 'MAT', 'EVP', 'L.EST'][i % 4], notaCalculada: 7 + (i % 3), valores: 3 - (i % 3), acrescimo: [7.5, 4.5, 1.5][i % 3], notaFinal: 10, justificacao: i % 2 ? 'Assiduidade, participação e esforço reconhecidos por todos os professores da turma' : '' }));
  writeFileSync('saida/3-turma-grande.pdf', await relatorioConselho({
    escola: { nome: 'Complexo Escolar Fictício n.º 101', director: 'Ana Conceição Directora', provincia: 'Huíla', municipio: 'Lubango' }, anoLectivo: '2026/2027', turma: '8.ª A', turno: 'Manhã', directorTurma: 'Beto Fictício',
    estado: 'fechado', conselho: { data: '2026-12-25', fechadoPor: 'Beto Fictício', fechadoEm: '2026-12-25T15:30:00Z', observacoes: null },
    autorizacao: { por: 'Maria da Conceição Subdirectora Pedagógica', perfil: 'subdirector_pedagogico', em: '2026-12-25T07:05:00Z', dia: '2026-12-25' },
    notasAlteradas: muitos.slice(0, 24).map((x, i) => ({ aluno: x.aluno, sigla: x.sigla, trimestre: (i % 3) + 1, campo: ['AV1', 'NPP', 'NPT', 'PF'][i % 4], de: i % 5 ? 8.5 : null, para: 11, justificacao: 'Decisão do conselho de notas: erro de transcrição confirmado pelo professor' })),
    presentes: nomes, movimento: { matriculados: m(48), desistentes: m(2), transferidos: m(1), avaliados: m(45), anuladas: 1 },
    aproveitamento: { aprovados: m(40), reprovados: m(4), pendentes: m(1), percentagemAprovados: 88.9 },
    votos: { alunosVotados: 34, disciplinasVotadas: 34, valoresVotados: 67, aprovadosPorVoto: muitos.slice(0, 12).map((x) => x.aluno), lista: muitos },
    porDisciplina: ['Língua Portuguesa', 'Matemática', 'Física', 'Educação Visual e Plástica'].map((nome, i) => ({ nome, sigla: nome, chave: i < 2, avaliados: 45, positivas: 40, negativas: 5, percentagemPositivas: 88.9, alunosVotados: 8, valoresVotados: 15 })),
    reprovados: [{ aluno: nomes[1], motivos: ['Mais de 2 negativas.'] }], desistentes: [{ aluno: nomes[2], motivo: 'Mudança de província' }], transferidos: [nomes[4]], pendentes: [nomes[0]], emitidoPor: 'Beto Fictício', emitidoEm: new Date(),
  }));
}, 120000);
