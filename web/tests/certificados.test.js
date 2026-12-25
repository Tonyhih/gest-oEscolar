import { describe, it, expect } from 'vitest';
import { cicloSugerido, textoFalta, textoDadoEmFalta, celulaPrevia } from '../src/util/certificados.js';

describe('Certificados: ciclo sugerido', () => {
  it('pela classe da matrícula mais recente', () => {
    expect(cicloSugerido([{ classe: '6', estado: 'activa' }])).toBe('primario');
    expect(cicloSugerido([{ classe: '9', estado: 'activa' }, { classe: '8', estado: 'concluida' }])).toBe('i_ciclo');
    expect(cicloSugerido([{ classe: '12', ramo: 'geral', estado: 'activa' }])).toBe('ii_ciclo_geral');
    expect(cicloSugerido([{ classe: '13', ramo: 'tecnico_profissional', estado: 'activa' }])).toBe('ii_ciclo_tecnico');
    expect(cicloSugerido([{ classe: '9', ramo: 'tecnico_profissional', estado: 'activa' }])).toBe('i_ciclo_tecnico');
    expect(cicloSugerido([{ classe: '10', estado: 'anulada', ramo: 'geral' }, { classe: '7', estado: 'concluida' }])).toBe('i_ciclo');
    expect(cicloSugerido([])).toBe('i_ciclo');
  });
});

describe('Certificados: o que falta e prévia', () => {
  it('frases completas para cada item em falta', () => {
    expect(textoFalta('notas da 8.ª classe (matrícula no sistema ou histórico escolar)'))
      .toBe('Faltam as notas da 8.ª classe (matrícula no sistema ou histórico escolar).');
    expect(textoFalta('nota do estágio curricular (NEC)')).toBe('Falta a nota do estágio curricular (NEC).');
    expect(textoFalta('curso do aluno (matrícula no sistema numa classe do II Ciclo)')).toBe('Falta o curso do aluno (matrícula no sistema numa classe do II Ciclo).');
    expect(textoFalta('o curso X é do ensino geral: escolha o certificado do II Ciclo geral')).toBe('O curso X é do ensino geral: escolha o certificado do II Ciclo geral.');
  });
  it('dados pessoais em falta, com o artigo certo', () => {
    expect(textoDadoEmFalta('nome do pai')).toBe('Falta o nome do pai');
    expect(textoDadoEmFalta('data de emissão do B.I.')).toBe('Falta a data de emissão do B.I.');
    expect(textoDadoEmFalta('naturalidade')).toBe('Falta a naturalidade');
  });
  it('«—» onde a disciplina não existe; «…» onde falta a nota', () => {
    const d = { notas: [8, null, null], existe: [true, true, false] };
    expect([0, 1, 2].map((i) => celulaPrevia(d, i))).toEqual([8, '…', '—']);
    expect(celulaPrevia({ notas: [null], naoFrequentada: true }, 0)).toBe('—');
  });
});

describe('Certificados: formação contínua', () => {
  it('o formulário vai para a API com números e sem módulos vazios', async () => {
    const { corpoFormacao, formacaoCompleta, formacaoVazia } = await import('../src/util/certificados.js');
    const f = formacaoVazia();
    expect(formacaoCompleta(f)).toBe(false);
    Object.assign(f, { curso: ' Agregação Pedagógica ', dataConclusao: '2026-07-15', horas: '480', creditos: '' });
    f.modulos = [{ nome: 'Prática Pedagógica', modalidade: 'Presencial', classificacao: '15' }, { nome: ' ', modalidade: '', classificacao: '' }];
    expect(corpoFormacao(f)).toMatchObject({
      curso: 'Agregação Pedagógica', horas: 480, creditos: undefined,
      modulos: [{ nome: 'Prática Pedagógica', modalidade: 'Presencial', classificacao: 15 }],
    });
    expect(formacaoCompleta(f)).toBe(true);
    f.modulos[0].classificacao = '21';
    expect(formacaoCompleta(f)).toBe(false);
  });
});
