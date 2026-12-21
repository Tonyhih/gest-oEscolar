import { describe, expect, it } from 'vitest';
import {
  Conflito, ErroDominio, NaoEncontrado, RegraViolada, SemPermissao, conflito, naoEncontrado, proibido, regra,
} from '../../src/dominio/partilhado/erros.js';
import { ErroAplicacao, paraErroAplicacao, tratarErros } from '../../src/middleware/erros.js';

// F0.7: o domínio lança os seus próprios erros, sem HTTP; o tratarErros traduz-os para a mesma resposta de antes.

function responder(erro) {
  const r = { cabecalhos: {}, set(k, v) { this.cabecalhos[k] = v; return this; }, status(s) { this.estado = s; return this; }, json(c) { this.corpo = c; return this; } };
  tratarErros(erro, {}, r, () => {});
  return r;
}

describe('erros do domínio', () => {
  it('cada atalho dá a classe e o código certos, sem código HTTP', () => {
    expect(regra('a')).toBeInstanceOf(RegraViolada);
    expect(conflito('b')).toBeInstanceOf(Conflito);
    expect(proibido()).toBeInstanceOf(SemPermissao);
    expect(naoEncontrado('Turma')).toBeInstanceOf(NaoEncontrado);
    for (const e of [regra('a'), conflito('b'), proibido(), naoEncontrado()]) {
      expect(e).toBeInstanceOf(ErroDominio);
      expect(e).not.toBeInstanceOf(ErroAplicacao);
      expect(e.estado).toBeUndefined();
    }
    expect([regra('a').codigo, conflito('b').codigo, proibido().codigo, naoEncontrado().codigo])
      .toEqual(['REGRA', 'CONFLITO', 'PROIBIDO', 'NAO_ENCONTRADO']);
    expect(proibido().message).toBe('Não tem permissão para esta operação.');
    expect(naoEncontrado('Turma').message).toBe('Turma não encontrado.');
  });

  it('o tratarErros responde com o mesmo código HTTP e o mesmo JSON de antes', () => {
    expect(responder(regra('Regra.'))).toMatchObject({ estado: 422, corpo: { mensagem: 'Regra.', codigo: 'REGRA' } });
    expect(responder(conflito('Cheia.'))).toMatchObject({ estado: 409, corpo: { mensagem: 'Cheia.', codigo: 'CONFLITO' } });
    expect(responder(naoEncontrado('Aluno'))).toMatchObject({ estado: 404, corpo: { mensagem: 'Aluno não encontrado.', codigo: 'NAO_ENCONTRADO' } });
    const comDetalhes = responder(new RegraViolada('Escala.', { codigo: 'ESCALA', detalhes: [{ campo: 'body.0.av1' }] }));
    expect(comDetalhes.estado).toBe(422);
    expect(comDetalhes.corpo).toEqual({ mensagem: 'Escala.', codigo: 'ESCALA', detalhes: [{ campo: 'body.0.av1' }] });
    expect(responder(regra('Sem detalhes.')).corpo).not.toHaveProperty('detalhes');
  });

  it('paraErroAplicacao traduz o acesso negado para 403 e deixa os outros erros como estão', () => {
    expect(paraErroAplicacao(proibido())).toMatchObject({ estado: 403, codigo: 'PROIBIDO' });
    const outro = new Error('x');
    expect(paraErroAplicacao(outro)).toBe(outro);
    const daAplicacao = new ErroAplicacao('y', 400);
    expect(paraErroAplicacao(daAplicacao)).toBe(daAplicacao);
  });
});
