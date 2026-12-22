import { describe, it, expect } from 'vitest';
import { FichaDiploma } from '../../src/dominio/documentos/index.js';
import { finalistasDiploma } from '../../src/pdf/documentos/finalistasDiploma.js';
import { semEspacos, textoPdf } from './apoio/textoPdf.js';

// Diplomas (assinados pelo Ministro): a escola prepara a lista dos finalistas e a ficha de dados de cada um.

const previa = (over = {}) => ({
  ciclo: 'ii_ciclo_tecnico', curso: { nome: 'Técnico de Informática' }, anoConclusao: '2026/2027', mediaGeral: 13, completo: true,
  emFalta: [], dadosEmFalta: [],
  aluno: { nome: 'Zacarias Mbumba', numeroProcesso: 'HBO-7', nomePai: 'Paulo', nomeMae: 'Rosa', naturalidade: 'Lubango',
    municipioNaturalidade: 'Lubango', provinciaNaturalidade: 'Huíla', documentoNumero: '00123', documentoEmissaoLocal: 'Lubango',
    documentoEmissaoData: '2022-01-15' },
  ...over,
});

describe('Ciclo do diploma de uma turma', () => {
  it('12.ª do geral, 12.ª ou 13.ª do técnico médio, 9.ª do técnico básico; as outras não têm diploma', () => {
    expect(FichaDiploma.cicloDaTurma({ classe: '12', ramo: 'geral' })).toBe('ii_ciclo_geral');
    expect(FichaDiploma.cicloDaTurma({ classe: '13', ramo: 'tecnico_profissional' })).toBe('ii_ciclo_tecnico');
    expect(FichaDiploma.cicloDaTurma({ classe: '12', ramo: 'tecnico_profissional' })).toBe('ii_ciclo_tecnico');
    expect(FichaDiploma.cicloDaTurma({ classe: '9', ramo: 'tecnico_profissional' })).toBe('i_ciclo_tecnico');
    expect(FichaDiploma.cicloDaTurma({ classe: '9', ramo: 'geral' })).toBeNull();
    expect(FichaDiploma.cicloDaTurma({ classe: '10', ramo: 'geral' })).toBeNull();
  });
});

describe('Linha de um finalista', () => {
  it('pronto com os dados completos e o certificado emitido; nível 5 do QNQ no técnico médio', () => {
    const l = FichaDiploma.linha(previa(), { numeroTexto: '4/2026', livroRegisto: '5', folhaRegisto: '18' });
    expect(l).toMatchObject({ pronto: true, mediaFinal: 13, nivelQnq: '5 (Técnico Médio)', curso: 'Técnico de Informática', emFalta: [] });
    expect(l.aluno.documentoEmissaoEntidade).toBe('Arquivo de Identificação');
  });
  it('sem certificado ou com dados em falta, diz o que falta e não dá a média', () => {
    const l = FichaDiploma.linha(previa({ completo: false, dadosEmFalta: ['nome do pai'] }), null);
    expect(l.pronto).toBe(false);
    expect(l.mediaFinal).toBeNull();
    expect(l.emFalta).toEqual(['nome do pai', 'certificado emitido']);
  });
});

describe('PDF do pedido de diplomas', () => {
  it('a lista e uma ficha por aluno', async () => {
    const pdf = await finalistasDiploma({
      ciclo: 'ii_ciclo_tecnico', turma: '13.ª A', anoLectivo: '2026/2027', curso: 'Técnico de Informática', prontos: 1, hoje: '2026-12-22',
      escola: { nome: 'Instituto Politécnico do Lubango', provincia: 'Huíla', director: 'Ana Director' },
      finalistas: [FichaDiploma.linha(previa(), { numeroTexto: '4/2026', livroRegisto: '5', folhaRegisto: '18' }),
        FichaDiploma.linha(previa({ aluno: { ...previa().aluno, nome: 'Outro Aluno' } }), null)],
    });
    expect((pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length).toBe(3);
    const t = semEspacos(textoPdf(pdf));
    expect(t).toContain(semEspacos('LISTA DOS FINALISTAS PARA O PEDIDO DE DIPLOMAS'));
    expect(t).toContain(semEspacos('1 de 2 com os dados completos e o certificado emitido'));
    expect(t).toContain(semEspacos('FICHA DE DADOS PARA O DIPLOMA'));
    expect(t).toContain(semEspacos('Nível do QNQ'));
    expect(t).toContain(semEspacos('N.º 4/2026, livro 5, folha 18'));
  });
});
