import { describe, it, expect } from 'vitest';
import { ComandoOffline } from '@/offline/ComandoOffline.js';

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
