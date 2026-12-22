import { describe, it, expect } from 'vitest';
import { CertificadoFormacaoContinua } from '../../src/dominio/documentos/index.js';
import { certificado } from '../../src/pdf/documentos/certificado.js';
import { semEspacos, textoPdf } from './apoio/textoPdf.js';

// Certificado de formação contínua (DE 479/18, págs. 5025–5026; decisão 5): módulos e horas escritos pela secretaria.

const aluno = {
  nome: 'Joana Kiala', nomePai: 'Paulo Kiala', nomeMae: 'Rosa Kiala', naturalidade: 'Luanda', municipioNaturalidade: 'Luanda',
  provinciaNaturalidade: 'Luanda', documentoNumero: '00123', documentoEmissaoLocal: 'Luanda', documentoEmissaoData: '2022-01-15',
};
const formacao = {
  curso: 'Agregação Pedagógica em Ensino da Matemática', dataConclusao: '2026-07-15', horas: 480, creditos: 24,
  formador: 'Marta Formadora', certidaoFormador: '123/2020',
  modulos: [{ nome: 'Prática Pedagógica', classificacao: 15 }, { nome: 'Complemento de Matemática', modalidade: 'À distância', classificacao: 12.4 }],
};

describe('Formação contínua: prévia', () => {
  it('sem o formulário diz que faltam os módulos', () => {
    const p = CertificadoFormacaoContinua.previa({ aluno });
    expect(p.completo).toBe(false);
    expect(p.emFalta).toEqual(['módulos e classificações da formação (escreva-os no formulário)']);
  });

  it('média final = média dos módulos, arredondada à unidade; modalidade por omissão «Presencial»', () => {
    const p = CertificadoFormacaoContinua.previa({ aluno, formacao });
    // (15 + 12,4) / 2 = 13,7 → 14
    expect(p.mediaGeral).toBe(14);
    expect(p.formacao.modulos.map((m) => m.modalidade)).toEqual(['Presencial', 'À distância']);
    expect(p.anoConclusao).toBe('2026-07-15');
    expect(p.completo).toBe(true);
  });

  it('pede os dados pessoais que faltam', () => {
    const p = CertificadoFormacaoContinua.previa({ aluno: { ...aluno, nomePai: null }, formacao });
    expect(p.dadosEmFalta).toEqual(['nome do pai']);
    expect(p.completo).toBe(false);
  });
});

describe('Formação contínua: PDF', () => {
  it('texto do modelo, horas e créditos, módulos no verso e as três assinaturas', async () => {
    const p = CertificadoFormacaoContinua.previa({ aluno, formacao });
    const t = semEspacos(textoPdf(await certificado({
      ...p, escola: { nome: 'Escola de Formação de Professores', municipio: 'Cazenga', director: 'Ana Director' },
      numeroTexto: '1/2026', dataEmissao: '2026-12-22', modelo: 2,
    })));
    for (const frase of ['CURSO DE FORMAÇÃO CONTÍNUA', 'a formação em Agregação Pedagógica em Ensino da Matemática',
      'n.os 1 e 2 do artigo 47.º', 'com 480 Horas equivalente a 24 Créditos', 'Média final de 14 (Catorze) valores',
      'Perfil de saída profissional e/ou competências', 'Modalidade de Ensino', 'Complemento de Matemática', 'Classificação Final',
      'O(A) Coordenador(a) Pedagógico(a)', 'Certidão de Aptidão n.º 123/2020', 'Acção Formativa n.º']) {
      expect(t, frase).toContain(semEspacos(frase));
    }
    expect(t).not.toContain('nascido(a)');
  });
});
