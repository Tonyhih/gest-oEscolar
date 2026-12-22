import { describe, it, expect } from 'vitest';
import { certificado } from '../../src/pdf/documentos/certificado.js';
import { semEspacos, textoPdf } from './apoio/textoPdf.js';

// Certificado em PDF, modelo 2 (DE 479/18 e decisões de 22/12/2026) e reimpressão dos certificados antigos.

const aluno = {
  nome: 'Zacarias Mbumba', nomePai: 'Paulo Mbumba', nomeMae: 'Rosa Mbumba', dataNascimento: '2006-05-04', naturalidade: 'Lubango',
  municipioNaturalidade: 'Lubango', provinciaNaturalidade: 'Huíla', documentoNumero: '00123', documentoEmissaoLocal: 'Lubango',
  documentoEmissaoData: '2022-01-15', numeroProcesso: 'HBO-0007', nacionalidade: 'Angolana',
};
const escola = { nome: 'Instituto Politécnico do Lubango', municipio: 'Lubango', director: 'Ana Director', subdirectorPedagogico: 'Rui Pedagógico' };
const tecnico = (extra = {}) => ({
  ciclo: 'ii_ciclo_tecnico', escola, aluno, numeroTexto: '1/2026', dataEmissao: '2026-12-22', anoConclusao: '2026/2027',
  curso: { nome: 'Técnico de Informática' }, componentes: [{ chave: 'tecnica', nome: 'Componentes Técnica, Tecnológica e Prática' }],
  disciplinas: [{ nome: 'Programação', componente: 'tecnica', notas: [14, 15, 16], media: 15 }],
  classes: [{ codigo: '10' }, { codigo: '11' }, { codigo: '12' }], mediaGeral: 13,
  tecnico: { ma: 13, pap: 14, nec: 15, cfc: 13, formula: '2pc_pap' }, ...extra,
});
// Sem espaços: no texto justificado os espaços não são caracteres
const texto = async (d) => semEspacos(textoPdf(await certificado(d)));

describe('Certificado em PDF (modelo 2)', () => {
  it('técnico: visto provincial, fórmula oficial e as três assinaturas', async () => {
    const t = await texto(tecnico({ modelo: 2, visto: { cargo: 'Director(a)/Secretário(a) Provincial', nome: 'Maria Domingos' } }));
    expect(t).toContain('Visto');
    expect(t).toContain('Secretário(a)Provincial');
    expect(t).toContain('MariaDomingos');
    expect(t).toContain('MédiaporPlanoCurricular(PC)');
    expect(t).toContain('(2×PC+PAP)/3');
    expect(t).not.toContain('EstágioCurricular(NEC)');
    expect(t).toContain('Subdirector(a)Pedagógico(a)');
    expect(t).toContain('RuiPedagógico');
  });

  it('sem a data de nascimento, a não ser que a escola a queira; «passado pelo» com a entidade do aluno', async () => {
    const sem = await texto(tecnico({ modelo: 2, visto: { cargo: null, nome: null } }));
    expect(sem).not.toContain('nascido(a)');
    expect(sem).toContain('passadopeloArquivodeIdentificação');
    const com = await texto(tecnico({ modelo: 2, mostraNascimento: true, aluno: { ...aluno, documentoEmissaoEntidade: 'Direcção Nacional de Identificação' } }));
    expect(com).toContain('nascido(a)');
    expect(com).toContain('passadopeloDirecçãoNacionaldeIdentificação');
  });

  it('com a fórmula (4×MA + PAP + NEC) / 6 mostra a linha do estágio', async () => {
    const t = await texto(tecnico({ modelo: 2, tecnico: { ma: 13, pap: 14, nec: 15, cfc: 14, formula: '4ma_pap_nec' } }));
    expect(t).toContain('EstágioCurricular(NEC)');
    expect(t).toContain('(4×MA+PAP+NEC)/6');
  });

  it('II Ciclo geral: «por disciplinas» e duas assinaturas', async () => {
    const t = await texto({ ...tecnico({ modelo: 2 }), ciclo: 'ii_ciclo_geral', tecnico: null, componentes: null,
      disciplinas: [{ nome: 'Matemática', notas: [12, 13, 14], media: 13 }] });
    expect(t).toContain('pordisciplinas');
    expect(t).not.toContain('Subdirector');
  });
});

describe('Reimpressão de um certificado emitido antes do modelo 2', () => {
  it('sai como foi emitido: sem visto, com a data de nascimento, (4×MA + PAP + NEC) / 6 e duas assinaturas', async () => {
    const t = await texto(tecnico({ tecnico: { ma: 13, pap: 14, nec: 15, cfc: 14 } }));
    expect(t).not.toContain('Visto');
    expect(t).toContain('nascido(a)');
    expect(t).toContain('(4×MA+PAP+NEC)/6');
    expect(t).not.toContain('Subdirector');
  });
});
