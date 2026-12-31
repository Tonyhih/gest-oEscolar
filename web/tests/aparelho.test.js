// «Este aparelho»: browser, sistema e o que funciona (util/aparelho.js).
import { describe, it, expect } from 'vitest';
import { contarAparelhoHoje, identificarBrowser, textoAparelho, verificarAparelho } from '@/util/aparelho.js';

const UA = {
  chromeAndroidAntigo: 'Mozilla/5.0 (Linux; Android 8.1.0; Tecno KB7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/69.0.3497.100 Mobile Safari/537.36',
  samsung: 'Mozilla/5.0 (Linux; Android 10; SM-A105F) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/12.1 Chrome/79.0.3945.136 Mobile Safari/537.36',
  iphone12: 'Mozilla/5.0 (iPhone; CPU iPhone OS 12_5_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1.2 Mobile/15E148 Safari/604.1',
  iphone14: 'Mozilla/5.0 (iPhone; CPU iPhone OS 14_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/14.0 Mobile/15E148 Safari/604.1',
  chromeIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.2210.91',
  firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:115.0) Gecko/20100101 Firefox/115.0',
  opera: 'Mozilla/5.0 (Linux; Android 9; itel L6005) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.120 Mobile Safari/537.36 OPR/64.2.3282.60128',
};

describe('identificarBrowser', () => {
  it('os browsers e os sistemas dos telemóveis antigos, só com a versão principal', () => {
    expect(identificarBrowser(UA.chromeAndroidAntigo)).toEqual({ browser: 'Chrome', versao: '69', sistema: 'Android', versaoSistema: '8', movel: true });
    expect(identificarBrowser(UA.samsung)).toMatchObject({ browser: 'Samsung Internet', versao: '12', sistema: 'Android', versaoSistema: '10' });
    expect(identificarBrowser(UA.opera)).toMatchObject({ browser: 'Opera', versao: '64', sistema: 'Android' });
  });

  it('no Safari conta também a versão secundária (14.0 não tem gap em flex, 14.1 tem)', () => {
    expect(identificarBrowser(UA.iphone12)).toMatchObject({ browser: 'Safari', versao: '12.1', sistema: 'iOS', versaoSistema: '12' });
    expect(identificarBrowser(UA.iphone14)).toMatchObject({ browser: 'Safari', versao: '14.0', sistema: 'iOS', versaoSistema: '14' });
    expect(identificarBrowser(UA.chromeIphone)).toMatchObject({ browser: 'Chrome', versao: '120', sistema: 'iOS' });
  });

  it('computadores e user agents desconhecidos', () => {
    expect(identificarBrowser(UA.edge)).toMatchObject({ browser: 'Edge', versao: '120', sistema: 'Windows', movel: false });
    expect(identificarBrowser(UA.firefox)).toMatchObject({ browser: 'Firefox', versao: '115', sistema: 'Linux' });
    expect(identificarBrowser('')).toEqual({ browser: 'Outro', versao: '', sistema: 'Outro', versaoSistema: '', movel: false });
  });
});

describe('verificarAparelho e o texto para o suporte', () => {
  it('junta o browser, o ecrã e o que funciona, num texto sem dados da pessoa', async () => {
    const a = await verificarAparelho(window);
    expect(a).toMatchObject({ serviceWorker: expect.any(String), polyfills: [] });
    const texto = textoAparelho({ ...a, browser: 'Chrome', versao: '69', sistema: 'Android', versaoSistema: '8', gapFlex: false, polyfills: ['array/at'] });
    expect(texto).toContain('Browser: Chrome 69');
    expect(texto).toContain('Sistema: Android 8');
    expect(texto).toContain('gap em flex): não, com alternativa');
    expect(texto).toContain('(polyfills): array/at');
  });
});

describe('estatística anónima: uma vez por dia', () => {
  const janela = (ua = UA.chromeAndroidAntigo) => {
    const guardado = new Map();
    return {
      navigator: { userAgent: ua, onLine: true },
      document: { documentElement: { classList: { contains: (c) => c === 'sem-gap-flex' } } },
      localStorage: { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v) },
    };
  };

  it('envia só o browser, o sistema e as alternativas usadas, e não repete no mesmo dia', async () => {
    const w = janela();
    const enviados = [];
    const enviar = async (d) => { enviados.push(d); };
    expect(await contarAparelhoHoje({ enviar, w, hoje: '2026-12-23' })).toBe(true);
    expect(await contarAparelhoHoje({ enviar, w, hoje: '2026-12-23' })).toBe(false);
    expect(await contarAparelhoHoje({ enviar, w, hoje: '2026-12-24' })).toBe(true);
    expect(enviados).toHaveLength(2);
    expect(enviados[0]).toEqual({ browser: 'Chrome', versao: '69', sistema: 'Android', versaoSistema: '8', movel: true, semGapFlex: true, comPolyfills: false });
  });

  it('sem internet não envia; uma falha de rede tenta outra vez; uma recusa da API não insiste', async () => {
    const w = janela();
    w.navigator.onLine = false;
    expect(await contarAparelhoHoje({ enviar: async () => {}, w, hoje: '2026-12-23' })).toBe(false);
    w.navigator.onLine = true;
    expect(await contarAparelhoHoje({ enviar: async () => { throw Object.assign(new Error('rede'), { estado: 0 }); }, w, hoje: '2026-12-23' })).toBe(false);
    expect(await contarAparelhoHoje({ enviar: async () => { throw Object.assign(new Error('recusado'), { estado: 400 }); }, w, hoje: '2026-12-23' })).toBe(true);
    expect(await contarAparelhoHoje({ enviar: async () => {}, w, hoje: '2026-12-23' })).toBe(false);
  });
});
