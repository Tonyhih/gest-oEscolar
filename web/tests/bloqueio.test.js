import { describe, it, expect, beforeEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import {
  SEM_USO_MS, TENTATIVAS, apagarBloqueio, definirPin, marcarActividade, pinFraco, semUsoHaMuito, temPin,
  tentativasRestantes, verificarPin,
} from '@/util/bloqueio.js';

const tokenDe = (sub, extra = {}) => `x.${btoa(JSON.stringify({ sub, ...extra })).replace(/=+$/, '')}.y`;

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('PIN do aparelho', () => {
  it('guarda só um verificador (nunca o PIN) e confirma o PIN certo', async () => {
    await definirPin('u1', '470918');
    expect(temPin('u1')).toBe(true);
    expect(localStorage.getItem('pjschool.bloqueio.u1')).not.toContain('470918');
    expect(await verificarPin('u1', '470918')).toEqual({ ok: true, restantes: TENTATIVAS });
    expect(temPin('u2')).toBe(false);
  });

  it('recusa PIN que não tem 6 algarismos ou é fácil de adivinhar', async () => {
    await expect(definirPin('u1', '12345')).rejects.toThrow('6 algarismos');
    await expect(definirPin('u1', '12a456')).rejects.toThrow('6 algarismos');
    for (const p of ['111111', '123456', '654321']) {
      expect(pinFraco(p)).toBe(true);
      await expect(definirPin('u1', p)).rejects.toThrow('fácil de adivinhar');
    }
    expect(pinFraco('470918')).toBe(false);
  });

  it('conta as tentativas erradas; o PIN certo volta a pô-las a zero; ao fim de 5 esgota', async () => {
    await definirPin('u1', '470918');
    expect(await verificarPin('u1', '000001')).toEqual({ ok: false, restantes: 4 });
    expect(tentativasRestantes('u1')).toBe(4);
    await verificarPin('u1', '470918');
    expect(tentativasRestantes('u1')).toBe(5);
    let r;
    for (let i = 0; i < TENTATIVAS; i += 1) r = await verificarPin('u1', '999990');
    expect(r).toEqual({ ok: false, restantes: 0 });
  });

  it('sem PIN definido nunca desbloqueia; apagar remove o PIN', async () => {
    expect(await verificarPin('u1', '470918')).toEqual({ ok: false, restantes: 0 });
    await definirPin('u1', '470918');
    apagarBloqueio('u1');
    expect(temPin('u1')).toBe(false);
  });
});

describe('Tempo sem uso', () => {
  it('passados 5 minutos sem actividade, bloqueia', () => {
    const agora = Date.now();
    expect(semUsoHaMuito(agora)).toBe(true); // nunca usada
    marcarActividade(agora);
    expect(semUsoHaMuito(agora + SEM_USO_MS - 1000)).toBe(false);
    expect(semUsoHaMuito(agora + SEM_USO_MS + 1000)).toBe(true);
  });
});

describe('Sessão e bloqueio (store)', () => {
  async function store({ token = tokenDe('u1'), actividadeHa = 0, pin = true } = {}) {
    vi.resetModules();
    localStorage.clear();
    localStorage.setItem('gestao-escolar.token', JSON.stringify({ token, em: Date.now() }));
    if (pin) await definirPin('u1', '470918');
    if (actividadeHa !== null) marcarActividade(Date.now() - actividadeHa);
    const { useAutenticacao } = await import('@/stores/autenticacao.js');
    setActivePinia(createPinia());
    const auth = useAutenticacao();
    auth.utilizador = { id: 'u1', nome: 'Ana', perfil: 'professor' };
    return auth;
  }

  it('ao abrir depois de mais de 5 minutos, pede o PIN', async () => {
    const auth = await store({ actividadeHa: SEM_USO_MS + 60_000 });
    expect(auth.ecraBloqueio).toBe('desbloquear');
    auth.desbloquear();
    expect(auth.ecraBloqueio).toBe(null);
  });

  it('ao abrir pouco depois de usar, não pede; 5 minutos parada bloqueia', async () => {
    const auth = await store({ actividadeHa: 60_000 });
    expect(auth.ecraBloqueio).toBe(null);
    marcarActividade(Date.now() - SEM_USO_MS - 1000);
    expect(auth.avaliarBloqueio()).toBe('bloqueada');
    expect(auth.ecraBloqueio).toBe('desbloquear');
    // Enquanto bloqueada, mexer no ecrã não conta como uso (recarregar não a desbloqueia)
    auth.tocar();
    expect(semUsoHaMuito()).toBe(true);
  });

  it('sessão guardada sem PIN e parada há muito: termina (é preciso a palavra-passe)', async () => {
    const auth = await store({ pin: false, actividadeHa: SEM_USO_MS + 60_000 });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, status: 204, json: async () => ({}) });
    await auth.iniciar();
    expect(auth.token).toBe(null);
    expect(localStorage.getItem('gestao-escolar.token')).toBe(null);
  });

  it('logo depois de entrar, sem PIN neste aparelho, pede para o criar', async () => {
    const auth = await store({ pin: false, actividadeHa: 10_000 });
    expect(auth.ecraBloqueio).toBe('criar');
    auth.utilizador.trocarPalavraPasse = true;
    expect(auth.ecraBloqueio).toBe(null); // primeiro troca a palavra-passe
  });

  it('esquecer o PIN termina a sessão e apaga o PIN deste aparelho', async () => {
    const auth = await store({ actividadeHa: SEM_USO_MS + 60_000 });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, status: 204, json: async () => ({}) });
    auth.terminarNoAparelho();
    expect(auth.token).toBe(null);
    expect(temPin('u1')).toBe(false);
  });

  it('um token já expirado não abre a sessão, mesmo sem internet', async () => {
    const auth = await store({ token: tokenDe('u1', { exp: Math.floor(Date.now() / 1000) - 60 }), actividadeHa: 1000 });
    expect(auth.token).toBe(null);
  });
});
