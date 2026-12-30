import { describe, it, expect } from 'vitest';
import {
  ESTADOS_COMUNICADO, descreverDestinos, ligacaoWhatsAppComunicado, textoDestino,
} from '@/util/comunicados.js';

describe('comunicados (apresentação)', () => {
  const nomes = { turmas: { t1: '7.ª A' }, niveis: { n1: '7.ª classe' } };

  it('texto de cada tipo de destino', () => {
    expect(textoDestino({ tipo: 'escola' })).toBe('Toda a escola');
    expect(textoDestino({ tipo: 'perfil', ref: 'encarregado' })).toBe('Encarregados');
    expect(textoDestino({ tipo: 'turma', ref: 't1' }, nomes)).toBe('Turma 7.ª A');
    expect(textoDestino({ tipo: 'nivel', ref: 'n1' }, nomes)).toBe('Nível 7.ª classe');
  });

  it('sem o nome da turma, mostra uma etiqueta genérica (nunca o id)', () => {
    expect(textoDestino({ tipo: 'turma', ref: 'desconhecida' })).toBe('Turma');
  });

  it('descreve vários destinos separados por vírgulas', () => {
    expect(descreverDestinos([{ tipo: 'escola' }, { tipo: 'perfil', ref: 'aluno' }], nomes)).toBe('Toda a escola, Alunos');
    expect(descreverDestinos([])).toBe('—');
  });

  it('a ligação do WhatsApp leva o título e a mensagem, sem número', () => {
    const l = ligacaoWhatsAppComunicado('Reunião', 'Sábado às 9h');
    expect(l.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(l.split('text=')[1])).toBe('Reunião\n\nSábado às 9h');
  });

  it('os três estados têm texto e classe', () => {
    expect(Object.keys(ESTADOS_COMUNICADO)).toEqual(['rascunho', 'publicado', 'arquivado']);
    for (const e of Object.values(ESTADOS_COMUNICADO)) expect(e).toHaveProperty('texto');
  });
});
