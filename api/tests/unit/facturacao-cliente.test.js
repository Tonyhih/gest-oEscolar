import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ClientePJFacturacao } from '../../src/infra/facturacao/index.js';
import { assinar, confere, lerPrivada, lerPublica } from '../../src/infra/facturacao/assinatura.js';
import { lerAmbiente, problemasProducao } from '../../src/config/ambiente.js';

const par = () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return { publica: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'), privada: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64') };
};
const [nosso, dela] = [par(), par()];
const PROGRAMA = '11111111-1111-4111-8111-111111111111';
const LIGACAO = '22222222-2222-4222-8222-222222222222';
const AGORA = new Date('2027-01-15T10:00:00.000Z');

/** Um cliente cuja rede é uma função. */
const cliente = (responder) => {
  const vistos = [];
  const c = new ClientePJFacturacao({ endereco: 'https://facturacao.exemplo/', programa: PROGRAMA, privada: nosso.privada, avisosPublica: dela.publica },
    { agora: () => AGORA, fetch: async (url, opcoes) => { vistos.push({ url: String(url), ...opcoes }); return responder(); } });
  return { c, vistos };
};
const json = (estado, corpo) => () => new Response(JSON.stringify(corpo), { status: estado });

describe('O cliente da PJ Facturação (RF122)', () => {
  it('assina o caminho com os filtros, a ligação, a hora e o corpo', async () => {
    const { c, vistos } = cliente(json(200, { itens: [], depois: '7', ha: false }));
    await c.novidades(LIGACAO, '7');
    const { url, headers, method, redirect } = vistos[0];
    expect(url).toBe('https://facturacao.exemplo/ligacao/v1/novidades?depois=7&limite=500');
    expect(redirect).toBe('error');
    const pedido = { metodo: method, caminho: '/ligacao/v1/novidades?depois=7&limite=500', quem: LIGACAO, instante: AGORA.toISOString() };
    expect(headers).toMatchObject({ 'PJF-Ligacao': LIGACAO, 'PJF-Instante': AGORA.toISOString() });
    expect(confere(lerPublica(nosso.publica), headers['PJF-Assinatura'], pedido, AGORA.getTime())).toBe(true);
    for (const mudado of [{ caminho: '/ligacao/v1/novidades?depois=0&limite=500' }, { quem: PROGRAMA }, { metodo: 'POST' }, { corpo: '{}' }]) {
      expect(confere(lerPublica(nosso.publica), headers['PJF-Assinatura'], { ...pedido, ...mudado }, AGORA.getTime())).toBe(false);
    }
  });

  it('ao ligar, quem se apresenta é o programa', async () => {
    const { c, vistos } = cliente(json(201, { ligacao: LIGACAO }));
    expect(await c.associar({ codigo: 'K7QF-2MXA', referencia: 'e', nome: 'Escola' })).toBe(LIGACAO);
    expect(vistos[0].headers).toMatchObject({ 'PJF-Programa': PROGRAMA });
    expect(vistos[0].headers).not.toHaveProperty('PJF-Ligacao');
  });

  it('sem rede, com lixo ou com 500, diz que não responde; e é da ligação, não do pedido', async () => {
    for (const responder of [() => { throw new TypeError('fetch failed'); }, () => new Response('<html>', { status: 200 }), () => new Response('<html>', { status: 502 }), json(503, { mensagem: 'Parado.', codigo: 'FISCAL_PARADO' })]) {
      const falha = await cliente(responder).c.estado(LIGACAO).catch((e) => e);
      expect(falha).toMatchObject({ name: 'FalhaDaFacturacao', doPedido: false, desligada: false });
    }
  });

  it('uma recusa traz a mensagem e diz se é só deste pedido', async () => {
    const falha = (estado, codigo) => cliente(json(estado, { mensagem: 'Porque sim.', codigo })).c.facturar(LIGACAO, {}).catch((e) => e);
    expect(await falha(422, 'ARTIGO_SEM_IVA')).toMatchObject({ message: 'Porque sim.', doPedido: true });
    expect(await falha(401, 'LIGACAO_DESLIGADA')).toMatchObject({ doPedido: false, desligada: true });
    expect(await falha(429, 'LIMITE')).toMatchObject({ doPedido: false });
    expect(await cliente(json(404, { mensagem: 'Não há.' })).c.pedido(LIGACAO, 'pagamento:1')).toBeNull();
  });

  it('um aviso só confere com a chave dela, a hora certa e o corpo igual', () => {
    const { c } = cliente(json(200, {}));
    const aviso = { metodo: 'POST', caminho: '/api/v1/facturacao/avisos', quem: LIGACAO, instante: AGORA.toISOString(), corpo: Buffer.from('{"tipo":"ha_novidades"}') };
    const assinatura = assinar(lerPrivada(dela.privada), aviso);
    expect(c.avisoConfere({ ...aviso, assinatura })).toBe(true);
    expect(c.avisoConfere({ ...aviso, assinatura: assinar(lerPrivada(nosso.privada), aviso) })).toBe(false);
    expect(c.avisoConfere({ ...aviso, assinatura, corpo: Buffer.from('{}') })).toBe(false);
    const velho = { ...aviso, instante: '2027-01-15T09:54:59.000Z' };
    expect(c.avisoConfere({ ...velho, assinatura: assinar(lerPrivada(dela.privada), velho) })).toBe(false);
    for (const lixo of ['', 'x', 'a'.repeat(86)]) expect(c.avisoConfere({ ...aviso, assinatura: lixo })).toBe(false);
  });
});

describe('As variáveis PJF_*', () => {
  const base = { DATABASE_URL: 'postgresql://x', JWT_SECRET: 'x'.repeat(40) };
  const todas = { PJF_ENDERECO: 'https://facturacao.exemplo', PJF_PROGRAMA: PROGRAMA, PJF_PRIVADA: nosso.privada, PJF_AVISOS_PUBLICA: dela.publica };
  const recusa = (env) => {
    const [sair, erro, ditos] = [process.exit, console.error, []];
    process.exit = () => { throw new Error('saiu'); };
    console.error = (...a) => ditos.push(a.join(' '));
    try { expect(() => lerAmbiente({ ...base, ...env })).toThrow('saiu'); } finally { process.exit = sair; console.error = erro; }
    return ditos.join();
  };

  it('sem nenhuma (ou vazias) não há facturação; com as quatro, há', () => {
    expect(lerAmbiente(base).facturacao).toBeNull();
    expect(lerAmbiente({ ...base, PJF_ENDERECO: '', PJF_PROGRAMA: '', PJF_PRIVADA: '', PJF_AVISOS_PUBLICA: '' }).facturacao).toBeNull();
    expect(lerAmbiente({ ...base, ...todas }).facturacao).toEqual({ endereco: todas.PJF_ENDERECO, programa: PROGRAMA, privada: nosso.privada, avisosPublica: dela.publica });
  });

  it('com só algumas, ou com uma chave estragada, o servidor não arranca e não mostra a chave', () => {
    expect(recusa({ ...todas, PJF_PROGRAMA: '' })).toMatch(/PJF_PROGRAMA/);
    const dito = recusa({ ...todas, PJF_PRIVADA: nosso.publica });
    expect(dito).toMatch(/PJF_PRIVADA/);
    expect(dito).not.toContain(nosso.publica);
  });

  it('em produção, só com HTTPS', () => {
    expect(problemasProducao({ NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(40), CORS_ORIGENS: 'https://a.b', PJF_ENDERECO: 'http://facturacao.exemplo' })).toEqual(['PJF_ENDERECO: use um endereço https://']);
  });
});
