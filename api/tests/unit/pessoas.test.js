import { describe, expect, it } from 'vitest';
import { Aluno, Encarregado } from '../../src/dominio/pessoas/index.js';
import { RegraViolada, SemPermissao } from '../../src/dominio/partilhado/erros.js';

// F1.2: Aluno e Encarregado no domínio.

const professor = { perfil: 'professor', turmasDirigidas: ['t1'] };
const secretaria = { perfil: 'secretaria', turmasDirigidas: [] };
const erro = (fn) => { try { fn(); } catch (e) { return e; } throw new Error('Não lançou erro.'); };

describe('Aluno', () => {
  it('número de processo seguinte da escola', () => {
    expect(Aluno.numeroProcessoSeguinte('LDA-101', 0)).toBe('LDA-101-0001');
    expect(Aluno.numeroProcessoSeguinte('LDA-101', 41)).toBe('LDA-101-0042');
    expect(Aluno.numeroProcessoSeguinte('LDA-101', 12345)).toBe('LDA-101-12346');
    expect(() => Aluno.numeroProcessoSeguinte('', 1)).toThrow(TypeError);
    expect(() => Aluno.numeroProcessoSeguinte('X', -1)).toThrow(TypeError);
  });

  it('o documento do pedido passa a tipo e número; sem documento, não mexe nesses campos', () => {
    expect(Aluno.camposDoPedido({ nome: 'Ana', documento: { tipo: 'bi', numero: '123' } }))
      .toEqual({ nome: 'Ana', documentoTipo: 'bi', documentoNumero: '123' });
    expect(Aluno.camposDoPedido({ nome: 'Ana', documento: null })).toEqual({ nome: 'Ana', documentoTipo: null, documentoNumero: null });
    expect(Aluno.camposDoPedido({ nome: 'Ana' })).toEqual({ nome: 'Ana', documentoTipo: undefined, documentoNumero: undefined });
  });

  it('o professor só lista e consulta alunos das turmas que dirige', () => {
    expect(() => Aluno.exigirListagemPor(professor, 't1')).not.toThrow();
    expect(erro(() => Aluno.exigirListagemPor(professor, 't2'))).toBeInstanceOf(SemPermissao);
    expect(erro(() => Aluno.exigirListagemPor(professor, undefined))).toBeInstanceOf(SemPermissao);
    expect(() => Aluno.exigirListagemPor(secretaria, undefined)).not.toThrow();
    expect(() => new Aluno({ id: 'a1', turmas: ['t9', 't1'] }).exigirConsultaPor(professor)).not.toThrow();
    expect(erro(() => new Aluno({ id: 'a1', turmas: ['t9'] }).exigirConsultaPor(professor)).message)
      .toBe('Só pode consultar os alunos das turmas que dirige.');
    expect(() => new Aluno({ id: 'a1', turmas: [] }).exigirConsultaPor(secretaria)).not.toThrow();
  });

  it('o professor não vê os campos privados da ficha (Lei 22/11)', () => {
    const ficha = { id: 'a1', nome: 'Ana', morada: 'Rua 1', nomeMae: 'Rosa', documentoNumero: '123', numeroProcesso: 'X-1' };
    expect(Aluno.fichaPara(professor, ficha)).toEqual({ id: 'a1', nome: 'Ana', numeroProcesso: 'X-1' });
    expect(Aluno.fichaPara(secretaria, ficha)).toBe(ficha);
  });

  it('lista de encarregados: no máximo um principal e nenhum repetido', () => {
    expect(() => Aluno.exigirEncarregados([{ encarregado: 'e1', principal: true }, { encarregado: 'e2' }])).not.toThrow();
    expect(erro(() => Aluno.exigirEncarregados([{ encarregado: 'e1', principal: true }, { encarregado: 'e2', principal: true }])))
      .toBeInstanceOf(RegraViolada);
    expect(erro(() => Aluno.exigirEncarregados([{ encarregado: 'e1' }, { encarregado: 'e1' }])).message).toBe('Encarregado repetido.');
  });

  it('não se cria sem identificador e não muda por fora', () => {
    expect(() => new Aluno({})).toThrow(TypeError);
    const a = Aluno.daLinha({ id: 'a1', turmas: ['t1'] });
    expect(() => { a.turmas.push('t2'); }).toThrow();
    expect(a.turmas).toEqual(['t1']);
  });
});

describe('Encarregado', () => {
  it('precisa de escola e de nome', () => {
    expect(() => Encarregado.novo(undefined, { nome: 'Joana' })).toThrow(TypeError);
    expect(erro(() => Encarregado.novo('e1', { nome: '  ' }))).toBeInstanceOf(RegraViolada);
  });

  it('paraLinha dá as colunas com valor (o telefone null fica, para a base de dados)', () => {
    expect(Encarregado.novo('esc', { nome: 'Joana', telefone: null }).paraLinha()).toEqual({ escola_id: 'esc', nome: 'Joana', telefone: null });
    expect(Encarregado.novo('esc', { nome: 'Joana', telefone: '923 456 789', email: 'j@x.ao' }).paraLinha())
      .toEqual({ escola_id: 'esc', nome: 'Joana', telefone: '923 456 789', email: 'j@x.ao' });
  });

  it('o mesmo telemóvel na mesma escola é a mesma pessoa', () => {
    const a = Encarregado.novo('esc', { nome: 'Joana', telefone: '923 456 789' });
    const b = Encarregado.daLinha({ id: 'e2', escola_id: 'esc', nome: 'Joana L.', telefone: '+244923456789', utilizador_id: 'u1' });
    const outraEscola = Encarregado.novo('outra', { nome: 'Joana', telefone: '923456789' });
    const semTelefone = Encarregado.novo('esc', { nome: 'Joana' });
    expect(a.telefoneNormalizado).toBe('244923456789');
    expect(a.mesmaPessoa(b)).toBe(true);
    expect(a.mesmaPessoa(outraEscola)).toBe(false);
    expect(semTelefone.mesmaPessoa(semTelefone)).toBe(false);
    expect(b.temConta).toBe(true);
    expect(a.temConta).toBe(false);
  });
});
