import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { configurarCliente, chaveConsulta } from '@/api/cliente.js';
import * as armazem from '@/offline/armazem.js';
import { prepararSemRede, preparacao, trimestresParaGuardar, MAX_GRELHAS } from '@/offline/preparar.js';
import { dizRespeito, faltasPorEnviar, notasPorEnviar, ultimoNaFila } from '@/offline/porEnviar.js';
import { codigoProvisorio, cobrancasPorEnviar, dadosReciboProvisorio } from '@/util/reciboProvisorio.js';
import { AVISAR_ANTES, quandoAcaba, textoAvisoSessao } from '@/util/avisoSessao.js';
import { fimDaSessao, DURACAO_SESSAO } from '@/stores/autenticacao.js';
import { resumirGuardados } from '@/util/guardados.js';
import { abrirArmazem, CHAVE_ENVIO, enviarFilaGuardada, tentarMaisTarde } from '@/offline/envioFila.js';
import { armazenamento, pedirArmazenamentoPersistente } from '@/offline/persistente.js';

const tokenDe = (sub, exp) => `x.${btoa(JSON.stringify({ sub, ...(exp ? { exp } : {}) })).replace(/=+$/, '')}.y`;
let token = tokenDe('u1');
configurarCliente({ token: () => token, sessaoInvalida: () => {} });
const resposta = (corpo, status = 200) => ({ ok: status < 400, status, json: async () => corpo });
const esperar = () => new Promise((r) => setTimeout(r, 30));

beforeEach(async () => {
  token = tokenDe('u1');
  await armazem.apagarUtilizador('u1');
  vi.restoreAllMocks();
});

describe('1. o professor fica preparado para a sala sem rede', () => {
  const AREA = { turmas: [
    { id: 't1', designacao: '7.ª A', avaliacao: 'numerica', ehDirectorTurma: true, disciplinas: [{ id: 'mat' }, { id: 'por' }] },
    { id: 't2', designacao: '1.ª B', avaliacao: 'descritiva', ehDirectorTurma: false, disciplinas: [{ id: 'mat' }] },
  ] };
  const ANOS = [{ id: 'a1', activo: true, trimestres: [{ numero: 1, aberto: false }, { numero: 2, aberto: true }, { numero: 3, aberto: false }] }];

  it('guarda a área, as turmas, os alunos, as faltas e as grelhas do trimestre aberto, com as chaves das páginas', async () => {
    const pedidos = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const u = new URL(url);
      pedidos.push(`${u.pathname.replace(/^.*\/api\/v1/, '')}${u.search}`);
      if (u.pathname.endsWith('/professores/eu')) return resposta(AREA);
      if (u.pathname.endsWith('/anos-lectivos')) return resposta(ANOS);
      return resposta([]);
    });
    expect(await prepararSemRede({ utilizador: { id: 'u1', perfil: 'professor' } }, { forcar: true })).toBe(true);
    // Grelhas: só a turma de avaliação numérica, uma por disciplina, do 2.º trimestre (o aberto)
    expect(pedidos).toEqual(expect.arrayContaining([
      '/turmas?anoLectivo=a1', '/turmas/t1', '/turmas/t1/atribuicoes', '/turmas/t1/faltas', '/turmas/t1/faltas?trimestre=2',
      '/turmas/t1/disciplinas/mat/notas?trimestre=2', '/turmas/t1/disciplinas/por/notas?trimestre=2', '/turmas/t2', '/turmas/t2/faltas']));
    expect(pedidos.filter((p) => p.includes('/notas'))).toHaveLength(2);
    expect(preparacao).toMatchObject({ aCorrer: false, falhas: 0 });
    expect(preparacao.feitos).toBe(preparacao.total);
    await esperar();
    // Fica guardado com a mesma chave que a grelha usa ao abrir (notas.grelha(t, d, trimestre))
    expect(await armazem.lerResposta('u1', chaveConsulta('/turmas/t1/disciplinas/mat/notas', { trimestre: 2 }))).toBeTruthy();
  });

  it('sem trimestre aberto guarda o último; o número de grelhas tem limite', () => {
    expect(trimestresParaGuardar([{ activo: true, trimestres: [{ numero: 1 }, { numero: 2 }, { numero: 3 }] }])).toEqual([3]);
    expect(trimestresParaGuardar([])).toEqual([]);
    expect(MAX_GRELHAS).toBeGreaterThan(10);
  });

  it('sem rede não faz nada (e tenta na próxima vez)', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const f = vi.spyOn(globalThis, 'fetch');
    expect(await prepararSemRede({ utilizador: { id: 'u1', perfil: 'professor' } }, { forcar: true })).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
});

describe('2. o que está por enviar aparece na própria página', () => {
  const fila = [
    { id: 'a', metodo: 'PUT', caminho: '/turmas/t1/disciplinas/mat/faltas', query: { data: '2026-12-20' }, corpo: ['m1'], criadoEm: 1 },
    { id: 'b', metodo: 'PUT', caminho: '/turmas/t1/disciplinas/mat/faltas', query: { data: '2026-12-20' }, corpo: ['m1', 'm2'], criadoEm: 2 },
    { id: 'c', metodo: 'POST', caminho: '/turmas/t1/disciplinas/mat/faltas-disciplinares', corpo: { matricula: 'm3', data: '2026-12-20', ocorrencia: 'X' }, criadoEm: 3 },
    { id: 'd', metodo: 'PUT', caminho: '/turmas/t1/disciplinas/mat/notas', query: { trimestre: 2, versao: 'v' }, corpo: [{ matricula: 'm1', ac: [12, 14], npp: 13, npt: null }], criadoEm: 4 },
    { id: 'e', metodo: 'POST', caminho: '/alunos/al1/pagamentos', corpo: { cobrancas: ['c1'] }, criadoEm: 5, estado: 'erro' },
  ];

  it('as faltas da aula: a última lista gravada e as faltas vermelhas por enviar', () => {
    const r = faltasPorEnviar(fila, 't1', 'mat', '2026-12-20');
    expect([...r.faltaram]).toEqual(['m1', 'm2']);
    expect(r.vermelhas).toEqual([{ matricula: 'm3', ocorrencia: 'X', porEnviar: true }]);
    expect(faltasPorEnviar(fila, 't1', 'mat', '2026-12-21')).toEqual({ faltaram: null, vermelhas: [] });
  });

  it('as notas por enviar ficam por cima das do servidor, só no mesmo trimestre', () => {
    const servidor = [{ matricula: 'm1', ac: [10], npp: null, npt: null }, { matricula: 'm2', ac: [9], npp: 8, npt: null }];
    const r = notasPorEnviar(fila, 't1', 'mat', 2, servidor);
    expect(r.linhas[0]).toMatchObject({ ac: [12, 14], npp: 13, porEnviar: true });
    expect(r.linhas[1]).toBe(servidor[1]);
    expect(notasPorEnviar(fila, 't1', 'mat', 1, servidor).linhas).toBe(servidor);
  });

  it('cada página vê só o que lhe diz respeito', () => {
    expect(fila.filter((i) => dizRespeito(i, ['/turmas/t1'])).map((i) => i.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(fila.filter((i) => dizRespeito(i, ['/turmas/t'])).length).toBe(0);
    expect(fila.filter((i) => dizRespeito(i, ['/alunos/al1'])).map((i) => i.id)).toEqual(['e']);
    expect(ultimoNaFila(fila, 'PUT', '/turmas/t1/disciplinas/mat/faltas', { data: '2026-12-20' }).id).toBe('b');
  });
});

describe('3. armazenamento persistente', () => {
  it('pede a protecção ao browser e mostra o espaço usado', async () => {
    const persist = vi.fn().mockResolvedValue(true);
    // O jsdom não tem navigator.storage
    Object.defineProperty(navigator, 'storage', { configurable: true, value: {
      persisted: vi.fn().mockResolvedValue(false), persist, estimate: vi.fn().mockResolvedValue({ usage: 5 * 1024 * 1024, quota: 1024 ** 3 }),
    } });
    expect(await pedirArmazenamentoPersistente()).toBe(true);
    expect(persist).toHaveBeenCalledOnce();
    expect(armazenamento).toMatchObject({ persistente: true, usadoMB: 5, quotaMB: 1024 });
    delete navigator.storage;
  });
});

describe('4. recibo provisório', () => {
  it('com as cobranças da ficha guardada, a multa na data do pagamento e um código para o encontrar', () => {
    const item = { id: 'ab12cd34-ef56', criadoEm: 1, corpo: { cobrancas: ['c1', 'c2'], metodo: 'numerario', dataPagamento: '2026-03-15' } };
    const cobrancas = [{ id: 'c1', descricao: 'Propina de Março', valor: 5000, multaPrevista: 500, vencimento: '2026-03-10' },
      { id: 'c2', descricao: 'Cartão', valor: 1000, multaPrevista: 0, vencimento: '2026-04-10' }];
    const r = dadosReciboProvisorio(item, cobrancas, { escola: 'Escola Fictícia', aluno: 'Aluno Fictício' });
    expect(r).toMatchObject({ codigo: 'P-AB12CD34', total: 6500, metodo: 'numerario', data: '2026-03-15' });
    expect(r.itens).toEqual([{ descricao: 'Propina de Março', valor: 5000, multa: 500 }, { descricao: 'Cartão', valor: 1000, multa: 0 }]);
    // Uma cobrança que não está no telemóvel: o total fica por confirmar
    expect(dadosReciboProvisorio({ ...item, corpo: { cobrancas: ['x'] } }, cobrancas).total).toBeNull();
    expect(codigoProvisorio('1234')).toBe('P-1234');
    // Numa escola que factura pelo PJschool, diz que não serve de factura
    expect([r.naoServeDeFactura, dadosReciboProvisorio(item, cobrancas, { naoServeDeFactura: true }).naoServeDeFactura]).toEqual([false, true]);
  });

  it('as cobranças de um pagamento por enviar não se pagam outra vez (as recusadas sim)', () => {
    expect([...cobrancasPorEnviar([{ corpo: { cobrancas: ['c1'] } }, { estado: 'erro', corpo: { cobrancas: ['c2'] } }])]).toEqual(['c1']);
  });
});

describe('5. aviso antes de a sessão acabar', () => {
  const agora = new Date('2026-12-21T10:00:00').getTime();
  it('só nos últimos 2 dias, e mais forte com registos por enviar', () => {
    expect(textoAvisoSessao(agora + AVISAR_ANTES + 1000, agora)).toBeNull();
    expect(textoAvisoSessao(agora - 1, agora)).toBeNull();
    const fraco = textoAvisoSessao(agora + 26 * 3600e3, agora);
    expect(fraco).toMatchObject({ forte: false, titulo: 'A sessão neste telemóvel acaba amanhã às 12:00.' });
    const forte = textoAvisoSessao(agora + 3 * 3600e3, agora, 2);
    expect(forte.forte).toBe(true);
    expect(forte.titulo).toContain('hoje às 13:00');
    expect(forte.texto).toContain('2 registos por enviar');
    expect(quandoAcaba(new Date('2026-12-24T09:30:00').getTime(), agora)).toBe('quinta-feira às 09:30');
  });

  it('o fim é o que vier primeiro: o token (7 dias desde a palavra-passe) ou 7 dias sem renovar', () => {
    const em = Date.now();
    const exp = Math.floor(em / 1000) + 3600;
    expect(fimDaSessao({ token: tokenDe('u1', exp), em })).toBe(exp * 1000);
    expect(fimDaSessao({ token: tokenDe('u1'), em })).toBe(em + DURACAO_SESSAO);
    expect(fimDaSessao(null)).toBeNull();
  });
});

describe('6. disponível sem internet', () => {
  it('resume por turma (com o nome) e por tipo, com a data mais antiga', () => {
    const r = resumirGuardados([
      { url: '/professores/eu', dados: { turmas: [{ id: 't1', designacao: '7.ª A' }] }, em: 5 },
      { url: '/turmas/t1', dados: { designacao: '7.ª A' }, em: 3 },
      { url: '/turmas/t1/faltas', dados: [], em: 4 },
      { url: '/turmas/t1/disciplinas/mat/notas?trimestre=2', dados: [], em: 6 },
      { url: '/alunos?limite=100&pagina=1', dados: { dados: [{ id: 'a1' }, { id: 'a2' }] }, em: 7 },
      { url: '/alunos?limite=100&pagina=2', dados: { dados: [{ id: 'a2' }, { id: 'a3' }] }, em: 8 },
    ]);
    expect(r.turmas).toEqual([{ id: 't1', nome: '7.ª A', partes: ['Alunos', 'Faltas', 'Notas do 2.º trimestre'], em: 3 }]);
    expect(r.grupos).toEqual(expect.arrayContaining([{ titulo: 'Alunos da escola (pesquisa)', detalhe: '3 alunos', em: 7 }]));
    expect([r.maisAntigo, r.total]).toEqual([3, 6]);
  });

  it('o registo do envio em segundo plano não aparece entre as respostas guardadas', async () => {
    await armazem.guardarResposta('u1', CHAVE_ENVIO, { token: 'x', base: 'https://api.test/api/v1' });
    await armazem.guardarResposta('u1', '/turmas', []);
    expect((await armazem.respostasDe('u1')).map((r) => r.url)).toEqual(['/turmas']);
  });
});

describe('7. envio da fila com a aplicação fechada (service worker)', () => {
  async function preparar(itens) {
    await armazem.guardarResposta('u1', CHAVE_ENVIO, { token: 'tok', base: 'https://api.test/api/v1' });
    for (const i of itens) await armazem.porNaFila({ uid: 'u1', estado: 'pendente', ...i });
    return abrirArmazem(indexedDB);
  }

  it('envia pela ordem, com o token e a chave de envio; um recusado fica com o motivo e os seguintes seguem', async () => {
    const bd = await preparar([
      { id: 'i2', metodo: 'POST', caminho: '/alunos/a/pagamentos', corpo: { cobrancas: ['c'] }, criadoEm: 2 },
      { id: 'i1', metodo: 'PUT', caminho: '/turmas/t/disciplinas/d/faltas', query: { data: '2026-12-20' }, corpo: ['m'], criadoEm: 1 },
      { id: 'i3', metodo: 'POST', caminho: '/matriculas', corpo: { turma: 't' }, criadoEm: 3 },
    ]);
    const pedidos = [];
    const http = vi.fn(async (url, o) => {
      pedidos.push([url, o.method, o.headers['Idempotency-Key'], o.headers.Authorization]);
      return url.endsWith('/pagamentos') ? resposta({ mensagem: 'Turma cheia.', codigo: 'TURMA_CHEIA' }, 409) : resposta({});
    });
    expect(await enviarFilaGuardada(bd, http)).toBe(2);
    expect(pedidos).toEqual([
      ['https://api.test/api/v1/turmas/t/disciplinas/d/faltas?data=2026-12-20', 'PUT', 'i1', 'Bearer tok'],
      ['https://api.test/api/v1/alunos/a/pagamentos', 'POST', 'i2', 'Bearer tok'],
      ['https://api.test/api/v1/matriculas', 'POST', 'i3', 'Bearer tok']]);
    const fila = await armazem.filaDe('u1');
    expect(fila).toHaveLength(1);
    expect(fila[0]).toMatchObject({ id: 'i2', estado: 'erro', erro: 'Turma cheia.', codigo: 'TURMA_CHEIA' });
    bd.close();
  });

  it('sem rede, sessão expirada ou servidor em baixo: pára e o browser volta a tentar', async () => {
    const bd = await preparar([{ id: 'j1', metodo: 'POST', caminho: '/x', corpo: {}, criadoEm: 1 }, { id: 'j2', metodo: 'POST', caminho: '/y', corpo: {}, criadoEm: 2 }]);
    const http = vi.fn().mockResolvedValue(resposta({}, 503));
    await expect(enviarFilaGuardada(bd, http)).rejects.toThrow(/volta a tentar/);
    expect(http).toHaveBeenCalledOnce();
    expect(await armazem.filaDe('u1')).toHaveLength(2);
    expect([tentarMaisTarde(0), tentarMaisTarde(401), tentarMaisTarde(409, 'EM_CURSO'), tentarMaisTarde(409, 'TURMA_CHEIA')]).toEqual([true, true, true, false]);
    bd.close();
  });
});
