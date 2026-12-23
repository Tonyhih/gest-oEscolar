import { describe, it, expect } from 'vitest';
import { corpoMudanca, podeMudar, textoConfirmacao, OPCOES_ANTERIOR } from '../src/util/mudarDirector.js';

const form = (extra) => ({ modo: 'equipa', utilizadorId: '', nome: '', email: '', anterior: 'desactivar', ...extra });

describe('Mudar de director', () => {
  it('pessoa da equipa: envia só o id', () => {
    expect(corpoMudanca(form({ utilizadorId: 'abc', nome: 'Ignorado' }))).toEqual({ novo: { utilizadorId: 'abc' }, anterior: 'desactivar' });
  });

  it('conta nova: envia o nome e o email sem espaços a mais', () => {
    expect(corpoMudanca(form({ modo: 'nova', nome: ' Ana Lima ', email: ' ana@escola.ao ', anterior: 'professor' })))
      .toEqual({ novo: { nome: 'Ana Lima', email: 'ana@escola.ao' }, anterior: 'professor' });
    // Com o telemóvel (opcional), vai também
    expect(corpoMudanca(form({ modo: 'nova', nome: 'Ana Lima', email: 'ana@escola.ao', telefone: ' 923 456 789 ' })).novo)
      .toEqual({ nome: 'Ana Lima', email: 'ana@escola.ao', telefone: '923 456 789' });
  });

  it('só deixa enviar com a pessoa escolhida ou com nome e email', () => {
    expect(podeMudar(form())).toBe(false);
    expect(podeMudar(form({ utilizadorId: 'abc' }))).toBe(true);
    expect(podeMudar(form({ modo: 'nova', nome: 'Ana', email: 'ana' }))).toBe(false);
    expect(podeMudar(form({ modo: 'nova', nome: 'Ana', email: 'ana@escola.ao' }))).toBe(true);
  });

  it('a primeira opção para o director anterior é desactivar a conta', () => {
    expect(OPCOES_ANTERIOR[0].valor).toBe('desactivar');
    expect(OPCOES_ANTERIOR.map((o) => o.valor)).toContain('professor');
  });

  it('a confirmação diz o que acontece a cada um', () => {
    const t = textoConfirmacao({ escola: 'Escola 101', actuais: [{ nome: 'João' }], novoNome: 'Ana', anterior: 'desactivar' });
    expect(t).toContain('Novo director: Ana');
    expect(t).toContain('João perde o acesso de director e a conta fica desactivada');
    const p = textoConfirmacao({ escola: 'Escola 101', actuais: [{ nome: 'João' }], novoNome: 'Ana', anterior: 'professor' });
    expect(p).toContain('fica na escola como Professor(a)');
    const sem = textoConfirmacao({ escola: 'Escola 101', actuais: [], novoNome: 'Ana', anterior: 'desactivar' });
    expect(sem).not.toContain('perde o acesso');
  });
});

describe('Redefinir a palavra-passe do director', () => {
  it('a confirmação diz quem, de que escola, e o que acontece', async () => {
    const { textoConfirmacaoPalavraPasse } = await import('../src/util/mudarDirector.js');
    const t = textoConfirmacaoPalavraPasse({ escola: 'Escola 101', director: 'João' });
    expect(t).toContain('João');
    expect(t).toContain('"Escola 101"');
    expect(t).toContain('sessões abertas terminam');
    expect(t).toContain('Sem pedido assinado');
    expect(textoConfirmacaoPalavraPasse({ escola: 'Escola 101', director: 'João', comPedido: true })).toContain('que anexou fica guardado');
    expect(t).toContain('pode mudar depois no Perfil');
  });
});
