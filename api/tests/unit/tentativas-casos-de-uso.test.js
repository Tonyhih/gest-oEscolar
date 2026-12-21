import { describe, it, expect } from 'vitest';
import { BloqueioPorConta, chaveEntrada } from '../../src/aplicacao/tentativas/index.js';
import { BloqueioEntrada, MAX_FALHAS } from '../../src/dominio/autenticacao/index.js';
import { ErroAplicacao } from '../../src/middleware/erros.js';

// Fase 3: o bloqueio por conta (RF05) com um contador falso (sem base de dados). Os testes de integração continuam
// a provar o bloqueio no login, na activação e no acesso restrito.

function contadorFalso({ bloqueada = false, falhas = 1 } = {}) {
  const registo = { bloqueios: 0, limpas: [], antigas: 0 };
  const consultas = {
    algumaBloqueada: async () => bloqueada,
    somarFalha: async () => falhas,
    bloquear: async () => { registo.bloqueios += 1; },
    limparAntigas: async () => { registo.antigas += 1; },
    limpar: async (chaves) => { registo.limpas.push(chaves); },
  };
  return { registo, bloqueio: (aleatorio = () => 0.5) => new BloqueioPorConta({ consultas, aleatorio }) };
}

describe('BloqueioEntrada (domínio)', () => {
  it('o mesmo identificador escrito de outra forma dá a mesma chave', () => {
    expect(BloqueioEntrada.identificador('email', ' Ana@Escola.AO ')).toBe('email:ana@escola.ao');
    expect(BloqueioEntrada.identificador('processo', 'pj-0012/26')).toBe('processo:PJ001226');
    expect(chaveEntrada('email', 'ANA@escola.ao')).toBe(chaveEntrada('email', 'ana@escola.ao'));
    expect([BloqueioEntrada.deveBloquear(MAX_FALHAS - 1), BloqueioEntrada.deveBloquear(MAX_FALHAS)]).toEqual([false, true]);
  });
});

describe('Bloqueio por conta', () => {
  it('bloqueado: recusa com 429 sem correr a tentativa e guarda só o início da chave', async () => {
    const { bloqueio } = contadorFalso({ bloqueada: true });
    let correu = false;
    const e = await bloqueio().comBloqueio('a'.repeat(64), async () => { correu = true; }).catch((x) => x);
    expect([e.estado, e.codigo, correu, e.chaveEntrada]).toEqual([429, 'BLOQUEADO', false, 'a'.repeat(12)]);
  });

  it('um 401 soma uma falha e, na décima, bloqueia; outros erros não contam', async () => {
    const { bloqueio, registo } = contadorFalso({ falhas: MAX_FALHAS });
    const e = await bloqueio().comBloqueio('c', async () => { throw new ErroAplicacao('Errado', 401); }).catch((x) => x);
    expect([e.bloqueou, registo.bloqueios]).toEqual([true, 1]);
    const outro = await bloqueio().comBloqueio('c', async () => { throw new ErroAplicacao('Proibido', 403); }).catch((x) => x);
    expect([outro.bloqueou, registo.bloqueios]).toEqual([undefined, 1]);
  });

  it('no êxito limpa o contador; a limpeza das linhas antigas é só ocasional', async () => {
    const { bloqueio, registo } = contadorFalso({ falhas: 2 });
    expect(await bloqueio().comBloqueio('c', async () => 'ok')).toBe('ok');
    expect(registo.limpas).toEqual([['c']]);
    expect(await bloqueio(() => 0.01).registarFalha('c')).toBe(false);
    expect(registo.antigas).toBe(1);
  });
});
