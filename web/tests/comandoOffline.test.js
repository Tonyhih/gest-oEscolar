import { describe, it, expect } from 'vitest';
import {
  ComandoOffline, ComandoGravarGrelha, ComandoRegistarPagamento, ComandoAnularPagamento, ComandoLancarExame,
} from '@/offline/comandos.js';

// F1.6: o registo da fila sem rede como objecto, lendo e gravando o mesmo formato de sempre no IndexedDB.

const antigo = {
  id: 'k1', uid: 'u1', metodo: 'POST', caminho: '/alunos/a1/pagamentos', query: null, corpo: { valor: 1000 },
  assinatura: JSON.stringify(['POST', '/alunos/a1/pagamentos', null, { valor: 1000 }]), descricao: 'Pagamento',
  criadoEm: 1766318400000, estado: 'pendente', erro: null,
};

describe('ComandoOffline', () => {
  it('lê um registo gravado antes desta versão (sem código) e volta a gravá-lo igual', () => {
    const c = ComandoOffline.doRegisto(antigo);
    expect(c.paraRegisto()).toEqual({ ...antigo, codigo: null });
    expect(c.chave).toBe('k1');
    expect(c.descricao).toBe('Pagamento');
  });

  it('um registo novo copia os dados (formulários reactivos) e tem a assinatura de sempre', () => {
    const corpo = { matricula: 'm1', notas: [1, 2] };
    const c = ComandoOffline.novo({ id: 'k2', uid: 'u1', metodo: 'PUT', caminho: '/turmas/t1/disciplinas/d1/notas', query: { trimestre: 1 }, corpo, criadoEm: 1 });
    corpo.notas.push(3);
    expect(c.paraRegisto().corpo).toEqual({ matricula: 'm1', notas: [1, 2] });
    expect(c.assinatura).toBe(JSON.stringify(['PUT', '/turmas/t1/disciplinas/d1/notas', { trimestre: 1 }, { matricula: 'm1', notas: [1, 2] }]));
    expect(c.paraRegisto()).toMatchObject({ estado: 'pendente', erro: null, codigo: null, descricao: 'Notas' });
  });

  it('opções de envio com a chave de envio e sem voltar à fila', () => {
    expect(ComandoOffline.doRegisto(antigo).opcoesDeEnvio())
      .toEqual({ metodo: 'POST', corpo: { valor: 1000 }, query: undefined, chaveEnvio: 'k1', fila: false });
  });

  it('recusado com o motivo e o código; por enviar outra vez; gravar por cima sem a versão', () => {
    const notas = ComandoOffline.novo({ id: 'k3', uid: 'u1', metodo: 'PUT', caminho: '/turmas/t1/disciplinas/d1/notas',
      query: { trimestre: 1, versao: '2026-12-21T10:00:00.000Z' }, corpo: [], criadoEm: 2 });
    const recusado = notas.recusar({ message: 'Outra pessoa gravou estas notas.', codigo: 'CONFLITO_VERSAO' });
    expect(recusado.recusado).toBe(true);
    expect(recusado.paraRegisto()).toMatchObject({ estado: 'erro', erro: 'Outra pessoa gravou estas notas.', codigo: 'CONFLITO_VERSAO' });
    expect(notas.recusado).toBe(false); // o original não muda
    expect(recusado.porEnviar().paraRegisto()).toMatchObject({ estado: 'pendente', erro: null, codigo: null });
    expect(recusado.semVersao().porEnviar().paraRegisto().query).toEqual({ trimestre: 1 });
  });

  it('descreve os registos e recusa dados inválidos', () => {
    expect(ComandoOffline.descrever('POST', '/matriculas/novas')).toBe('Matrícula de um aluno novo');
    expect(ComandoOffline.descrever('POST', '/outra-coisa')).toBe('Novo registo');
    expect(ComandoOffline.descrever('PATCH', '/outra-coisa')).toBe('Alteração');
    expect(() => ComandoOffline.doRegisto({ ...antigo, id: undefined })).toThrow(TypeError);
    expect(() => ComandoOffline.doRegisto({ ...antigo, metodo: 'GET' })).toThrow(TypeError);
    expect(() => ComandoOffline.doRegisto({ ...antigo, estado: 'enviado' })).toThrow(TypeError);
  });
});

describe('Os tipos de registo da fila (Command, F4.4)', () => {
  const novo = (metodo, caminho, query = null) => ComandoOffline.novo({ id: 'k', uid: 'u1', metodo, caminho, query, corpo: {}, criadoEm: 1 });

  it('cada registo é do seu tipo, pelo caminho, e descreve-se com o nome de sempre', () => {
    expect(novo('PUT', '/turmas/t1/disciplinas/d1/notas')).toBeInstanceOf(ComandoGravarGrelha);
    expect(novo('POST', '/alunos/a1/pagamentos')).toBeInstanceOf(ComandoRegistarPagamento);
    expect(novo('POST', '/alunos/a1/pagamentos/p1/anular')).toBeInstanceOf(ComandoAnularPagamento);
    expect(novo('PUT', '/turmas/t1/disciplinas/d1/exame')).toBeInstanceOf(ComandoLancarExame);
    expect(ComandoOffline.doRegisto(antigo)).toBeInstanceOf(ComandoRegistarPagamento);
    const nomes = [
      ['/alunos/a1/pagamentos/p1/anular', 'Anulação de um pagamento'], ['/alunos/a1/pagamentos', 'Pagamento'],
      ['/matriculas/importacao', 'Importação de uma lista de alunos'], ['/matriculas/novas', 'Matrícula de um aluno novo'],
      ['/matriculas/m1/turma', 'Matrícula'], ['/turmas/t1/disciplinas/d1/faltas', 'Faltas'], ['/turmas/t1/disciplinas/d1/exame', 'Notas de exame'],
      ['/turmas/t1/disciplinas/d1/notas', 'Notas'], ['/turmas/t1/descritiva', 'Avaliação descritiva'],
      ['/alunos/a1/encarregados', 'Encarregados de um aluno'], ['/alunos', 'Novo aluno'], ['/alunos/a1', 'Ficha de um aluno'],
      ['/encarregados/e1', 'Encarregado'], ['/pedidos-documentos', 'Pedido de documento'], ['/financas/rubricas', 'Finanças'],
      ['/turmas/t1', 'Turma'], ['/professores/p1', 'Professor'], ['/utilizadores/u1', 'Utilizador'],
    ];
    for (const [caminho, nome] of nomes) {
      expect(ComandoOffline.descrever('POST', caminho)).toBe(nome);
      expect(novo('POST', caminho).descricao).toBe(nome);
    }
    expect(novo('POST', '/outra-coisa')).toBeInstanceOf(ComandoOffline);
    expect(novo('PATCH', '/outra-coisa').descricao).toBe('Alteração');
  });

  it('o tipo mantém-se ao recusar, voltar a enviar e gravar por cima', () => {
    const grelha = novo('PUT', '/turmas/t1/disciplinas/d1/notas', { trimestre: 1, versao: 'v1' });
    const recusada = grelha.recusar({ message: 'Outra pessoa gravou estas notas.', codigo: 'CONFLITO_VERSAO' });
    expect(recusada).toBeInstanceOf(ComandoGravarGrelha);
    expect(recusada.porEnviar()).toBeInstanceOf(ComandoGravarGrelha);
    expect(recusada.semVersao()).toBeInstanceOf(ComandoGravarGrelha);
  });

  it('reagir a uma falha: sem rede, em curso, sessão expirada, limite e servidor em baixo ficam para mais tarde', () => {
    const c = novo('POST', '/alunos/a1/pagamentos');
    for (const e of [{ codigo: 'SEM_LIGACAO', estado: 0 }, { codigo: 'EM_CURSO', estado: 409 }, { estado: 401 }, { estado: 429 }, { estado: 500 }, { estado: 503 }]) {
      expect(c.reagirA(e)).toBe('mais_tarde');
    }
    for (const e of [{ estado: 422, codigo: 'REGRA' }, { estado: 409, codigo: 'CONFLITO' }, { estado: 404 }, { estado: 403 }]) {
      expect(c.reagirA(e)).toBe('recusar');
    }
  });

  it('a 409: só a grelha de notas com conflito de versão se pode gravar por cima', () => {
    const conflito = { message: 'Outra pessoa gravou estas notas.', codigo: 'CONFLITO_VERSAO', estado: 409 };
    const grelha = novo('PUT', '/turmas/t1/disciplinas/d1/notas', { trimestre: 1, versao: 'v1' });
    expect(grelha.reagirA(conflito)).toBe('recusar');
    expect(grelha.podeGravarPorCima).toBe(false); // ainda não foi recusada
    expect(grelha.recusar(conflito).podeGravarPorCima).toBe(true);
    expect(grelha.recusar({ ...conflito, codigo: 'CONFLITO' }).podeGravarPorCima).toBe(false);
    const pagamento = novo('POST', '/alunos/a1/pagamentos');
    expect(pagamento.reagirA({ ...conflito, codigo: 'CONFLITO' })).toBe('recusar');
    expect(pagamento.recusar(conflito).podeGravarPorCima).toBe(false);
  });
});

