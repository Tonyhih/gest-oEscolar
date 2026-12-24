import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { api, configurarCliente, chaveConsulta, descreverEnvio } from '@/api/cliente.js';
import { ligacao } from '@/offline/estado.js';
import * as armazem from '@/offline/armazem.js';
import { sincronizar, contarFila, tentarDeNovo, gravarPorCima } from '@/offline/fila.js';
import { versaoDaGrelha } from '@/util/versaoGrelha.js';
import { useAccao } from '@/composables/usePedido.js';

const tokenDe = (sub) => `x.${btoa(JSON.stringify({ sub })).replace(/=+$/, '')}.y`;
let token = tokenDe('u1');
configurarCliente({ token: () => token, sessaoInvalida: () => {} });

const resposta = (corpo, status = 200) => ({ ok: status < 400, status, json: async () => corpo });
const semRede = () => Promise.reject(new TypeError('Failed to fetch'));

beforeEach(async () => {
  token = tokenDe('u1');
  await armazem.apagarUtilizador('u1');
  await armazem.apagarUtilizador('u2');
  Object.assign(ligacao, { semLigacao: false, dadosDe: null, pendentes: 0, comErro: 0 });
  vi.restoreAllMocks();
});

describe('consultas sem internet', () => {
  it('a última resposta fica guardada e é mostrada sem rede, com o aviso', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(resposta([{ id: 't1', designacao: '7.ª A' }]));
    expect(await api.get('/turmas', { ano: 'x' })).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 20));
    globalThis.fetch.mockImplementation(semRede);
    expect(await api.get('/turmas', { ano: 'x' })).toEqual([{ id: 't1', designacao: '7.ª A' }]);
    expect(ligacao.semLigacao).toBe(true);
    expect(ligacao.dadosDe).toBeGreaterThan(0);
  });

  it('sem rede e sem nada guardado, explica que a página nunca foi aberta com internet', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(semRede);
    await expect(api.get('/turmas/nunca')).rejects.toThrow(/ainda não foi aberta neste telemóvel/);
  });

  it('os dados de uma conta não aparecem a outra', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(resposta({ nome: 'Um' }));
    await api.get('/auth/eu');
    await new Promise((r) => setTimeout(r, 20));
    token = tokenDe('u2');
    globalThis.fetch.mockImplementation(semRede);
    await expect(api.get('/auth/eu')).rejects.toThrow(/Sem internet/);
  });

  it('a pesquisa de alunos funciona sem rede nas listas guardadas (palavras e n.º de processo)', async () => {
    await armazem.guardarResposta('u1', chaveConsulta('/alunos', { limite: 100, pagina: 1 }), { dados: [
      { id: 'a1', nome: 'Bruno Manuel Kiala', numeroProcesso: 'LDA-0001' },
      { id: 'a2', nome: 'Graça Lukeny', numeroProcesso: 'LDA-0002' }], total: 2 });
    vi.spyOn(globalThis, 'fetch').mockImplementation(semRede);
    expect((await api.get('/alunos', { pesquisa: 'kiala bruno', limite: 10 })).dados.map((a) => a.id)).toEqual(['a1']);
    expect((await api.get('/alunos', { pesquisa: 'graca' })).dados.map((a) => a.id)).toEqual(['a2']);
    expect((await api.get('/alunos', { pesquisa: 'lda-0002' })).total).toBe(1);
  });

  it('o filtro por turma funciona sem rede nas listas guardadas, com a pesquisa e por páginas', async () => {
    await armazem.guardarResposta('u1', chaveConsulta('/alunos', { limite: 100, pagina: 1 }), { dados: [
      { id: 'a1', nome: 'Bruno Kiala', numeroProcesso: 'LDA-0001', turmaId: 't7' },
      { id: 'a2', nome: 'Graça Lukeny', numeroProcesso: 'LDA-0002', turmaId: 't7' },
      { id: 'a3', nome: 'Graça Neto', numeroProcesso: 'LDA-0003', turmaId: 't9' },
      { id: 'a4', nome: 'Zeca Paulo', numeroProcesso: 'LDA-0004', turmaId: null }], total: 4 });
    vi.spyOn(globalThis, 'fetch').mockImplementation(semRede);
    expect((await api.get('/alunos', { turma: 't7' })).dados.map((a) => a.id)).toEqual(['a1', 'a2']);
    expect((await api.get('/alunos', { turma: 't7', pesquisa: 'graca' })).dados.map((a) => a.id)).toEqual(['a2']);
    expect(await api.get('/alunos', { turma: 't7', limite: 1, pagina: 2 })).toMatchObject({ dados: [{ id: 'a2' }], pagina: 2, total: 2 });
    expect((await api.get('/alunos', { turma: 't8' })).total).toBe(0);
  });

  it('listas guardadas por uma versão antiga, sem a turma, não dão uma turma vazia por engano', async () => {
    await armazem.guardarResposta('u1', chaveConsulta('/alunos', { limite: 100, pagina: 1 }), { dados: [
      { id: 'a1', nome: 'Bruno Kiala', numeroProcesso: 'LDA-0001', turma: '7.ª A' }], total: 1 });
    vi.spyOn(globalThis, 'fetch').mockImplementation(semRede);
    await expect(api.get('/alunos', { turma: 't7' })).rejects.toThrow(/Sem internet/);
  });
});

describe('registos sem internet (fila)', () => {
  const pagamento = { cobrancas: ['c1'], metodo: 'numerario', dataPagamento: '2026-12-17' };

  it('fica na fila (mensagem a verde) e um registo igual não se repete', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(semRede);
    const accao = useAccao();
    expect(await accao.correr(() => api.post('/alunos/a1/pagamentos', pagamento))).toBeUndefined();
    expect(accao.erro.value).toBeNull();
    expect(accao.sucesso.value).toMatch(/guardado neste telemóvel/);
    await accao.correr(() => api.post('/alunos/a1/pagamentos', pagamento));
    const fila = await contarFila();
    expect(fila).toHaveLength(1);
    expect(fila[0]).toMatchObject({ descricao: 'Pagamento', metodo: 'POST', estado: 'pendente' });
    expect(ligacao.pendentes).toBe(1);
  });

  it('guarda dados de formulários reactivos do Vue (cópia simples)', async () => {
    const { reactive } = await import('vue');
    vi.spyOn(globalThis, 'fetch').mockImplementation(semRede);
    await expect(api.post('/alunos/a1/pagamentos', reactive({ cobrancas: reactive(['c9']), metodo: 'numerario' })))
      .rejects.toMatchObject({ codigo: 'PENDENTE' });
    expect((await contarFila())[0].corpo).toEqual({ cobrancas: ['c9'], metodo: 'numerario' });
  });

  it('o login, apagar e as páginas com rascunho próprio não vão para a fila', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(semRede);
    await expect(api.post('/auth/login', {})).rejects.toMatchObject({ codigo: 'SEM_LIGACAO' });
    await expect(api.put('/turmas/t/disciplinas/d/notas', [], { trimestre: 1 }, { fila: false })).rejects.toMatchObject({ codigo: 'SEM_LIGACAO' });
    // Apagar precisa de resposta já (pode ser recusado com o motivo): nunca fica à espera
    await expect(api.delete('/turmas/t9')).rejects.toMatchObject({ codigo: 'SEM_LIGACAO' });
    expect(await contarFila()).toHaveLength(0);
  });

  it('com rede, envia pela ordem, com a mesma chave de envio, e tira da fila', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(semRede);
    await api.post('/alunos/a1/pagamentos', pagamento).catch(() => {});
    await api.post('/alunos/a2/pagamentos', pagamento).catch(() => {});
    const [primeiro] = await contarFila();
    f.mockReset().mockResolvedValue(resposta({ id: 'p' }, 201));
    expect(await sincronizar()).toBe(2);
    expect(f.mock.calls.map(([url]) => String(url))).toEqual([expect.stringMatching(/a1\/pagamentos$/), expect.stringMatching(/a2\/pagamentos$/)]);
    expect(f.mock.calls[0][1].headers['Idempotency-Key']).toBe(primeiro.id);
    expect(await contarFila()).toHaveLength(0);
  });

  it('um registo recusado fica marcado com o motivo; os outros seguem; sem rede pára', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(semRede);
    await api.post('/matriculas', { aluno: 'a1', turma: 't' }).catch(() => {});
    await api.post('/alunos/a2/pagamentos', pagamento).catch(() => {});
    f.mockReset()
      .mockResolvedValueOnce(resposta({ mensagem: 'A turma está cheia.' }, 422))
      .mockResolvedValueOnce(resposta({ id: 'p' }, 201));
    expect(await sincronizar()).toBe(1);
    const [recusado] = await contarFila();
    expect(recusado).toMatchObject({ estado: 'erro', erro: 'A turma está cheia.', descricao: 'Matrícula' });
    expect(ligacao.comErro).toBe(1);
    // «Tentar de novo» sem rede: continua na fila, por enviar
    f.mockReset().mockImplementation(semRede);
    await tentarDeNovo(recusado);
    expect((await contarFila())[0].estado).toBe('pendente');
  });

  it('conflito de versão nas notas (F0.10): fica recusado com o código; «Gravar por cima» reenvia sem a versão', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(semRede);
    const notas = [{ matricula: 'm1', ac: [12, 12, 12, 12, 12], npp: 12, npt: 12 }];
    await api.put('/turmas/t1/disciplinas/d1/notas', notas, { trimestre: 1, versao: '2026-12-21T10:00:00.000Z' }).catch(() => {});
    f.mockReset().mockResolvedValue(resposta({ codigo: 'CONFLITO_VERSAO', mensagem: 'Outra pessoa gravou estas notas.' }, 409));
    expect(await sincronizar()).toBe(0);
    const [recusado] = await contarFila();
    expect(recusado).toMatchObject({ estado: 'erro', codigo: 'CONFLITO_VERSAO', erro: 'Outra pessoa gravou estas notas.' });
    expect(String(f.mock.calls[0][0])).toMatch(/versao=2026-12-21T10%3A00%3A00.000Z/);
    f.mockReset().mockResolvedValue(resposta([], 200));
    await gravarPorCima(recusado);
    expect(String(f.mock.calls[0][0])).not.toMatch(/versao=/);
    expect(String(f.mock.calls[0][0])).toMatch(/trimestre=1/);
    expect(await contarFila()).toHaveLength(0);
  });

  it('a versão da grelha é o maior actualizadoEm das linhas', () => {
    expect(versaoDaGrelha([{ actualizadoEm: '2026-12-21T10:00:00.000Z' }, { actualizadoEm: null }, { actualizadoEm: '2026-12-21T10:00:00.500Z' }]))
      .toBe('2026-12-21T10:00:00.500Z');
    expect(versaoDaGrelha([{ actualizadoEm: null }])).toBeNull();
    expect(versaoDaGrelha(undefined)).toBeNull();
  });

  it('com o servidor em baixo (5xx) não marca como recusado: tenta mais tarde', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(semRede);
    await api.post('/alunos/a1/pagamentos', pagamento).catch(() => {});
    f.mockReset().mockResolvedValue(resposta({ mensagem: 'Erro' }, 503));
    expect(await sincronizar()).toBe(0);
    expect((await contarFila())[0].estado).toBe('pendente');
  });

  it('registos feitos no mesmo milissegundo seguem pela ordem em que foram feitos', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_900_000_000_000);
    vi.spyOn(globalThis, 'fetch').mockImplementation(semRede);
    for (const a of ['a1', 'a2', 'a3', 'a4']) await api.post(`/alunos/${a}/pagamentos`, pagamento).catch(() => {});
    expect((await contarFila()).map((i) => i.caminho)).toEqual(['a1', 'a2', 'a3', 'a4'].map((a) => `/alunos/${a}/pagamentos`));
  });

  it('dá nomes claros aos registos', () => {
    expect(descreverEnvio('POST', '/pagamentos/p1/anular')).toBe('Anulação de um pagamento');
    expect(descreverEnvio('POST', '/matriculas/novas')).toBe('Matrícula de um aluno novo');
    expect(descreverEnvio('PUT', '/turmas/t/faltas')).toBe('Faltas');
  });
});
