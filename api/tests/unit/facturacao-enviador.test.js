import { createPrivateKey, generateKeyPairSync } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { setTimeout as esperar } from 'node:timers/promises';
import { describe, it, expect } from 'vitest';
import { Enviador } from '../../src/aplicacao/facturacao/envio/Enviador.js';
import { Espera, MotivoDeParagem } from '../../src/dominio/facturacao/index.js';
import { lerAmbienteEnviador } from '../../src/config/ambienteEnviador.js';
import { problemasFacturacao } from '../../src/config/ambiente.js';
import { ultimaVezQueForam } from '../../src/util/relogio.js';

const nada = async () => [];
function criar(mudar = {}, fila = {}) {
  const registos = [];
  const guardar = (t) => registos.push(t);
  return { registos, enviador: new Enviador({ fila: { porAssinar: nada, porPreparar: nada, porTratar: nada, atrasados: nada, porPedirSeries: nada, porConfirmar: nada, porConferir: nada, porRegularizar: nada, ...fila },
    assinar: async () => ({ assinados: 0, alterados: [] }), preparar: async () => ({ envioId: null, documentos: 0, alterados: [] }), tratar: async () => null, verificar: nada,
    pedirSeries: async () => ({ concedidas: [], avisos: [] }), confirmarReposicao: async () => null, conferir: async () => ({ novas: 0, fechou: false }), facturarMeses: nada,
    registo: { log: guardar, warn: guardar, error: guardar }, ...mudar }) };
}

describe('Espera', () => {
  it('dobra de cada vez, até meia hora', () => {
    expect([0, 1, 2, 3, 8, 9, 10, 500].map((n) => Espera.entrega.depoisDe(n))).toEqual([5, 5, 10, 20, 640, 1280, 1800, 1800]);
    expect(Espera.consulta.depoisDe(1)).toBe(10);
    expect(() => new Espera(0)).toThrow(TypeError);
  });
});

describe('MotivoDeParagem', () => {
  it('diz quem o resolve e o que pára', () => {
    expect(MotivoDeParagem.valores.filter((v) => MotivoDeParagem.de(v).resolve === 'escola')).toEqual(['chave', 'adesao']);
    expect(MotivoDeParagem.valores.filter((v) => MotivoDeParagem.de(v).soASerie)).toEqual(['serie']);
    expect(MotivoDeParagem.valores.filter((v) => MotivoDeParagem.de(v).todasAsEscolas)).toEqual(['programa']);
    expect(() => MotivoDeParagem.de('outro')).toThrow(TypeError);
  });
  it('a base de dados aceita os mesmos', () => {
    const pasta = new URL('../../migrations/', import.meta.url);
    const sql = readFileSync(new URL(readdirSync(pasta).find((f) => f.startsWith('067')), pasta), 'utf8');
    const lista = /motivo IN \(([^)]+)\)/.exec(sql)[1].match(/\w+/g);
    expect(lista.sort()).toEqual([...MotivoDeParagem.valores].sort());
  });
});

describe('A hora da verificação', () => {
  it('é a última vez que foram 2 da manhã em Angola', () => {
    const as = (t) => ultimaVezQueForam(2, Date.parse(t)).toISOString();
    expect(as('2026-12-27T00:59:59Z')).toBe('2026-12-26T01:00:00.000Z'); // 1:59 em Luanda
    expect(as('2026-12-27T01:00:00Z')).toBe('2026-12-27T01:00:00.000Z');
    expect(as('2026-12-27T23:30:00Z')).toBe('2026-12-27T01:00:00.000Z'); // já dia 28 em Luanda
  });
});

describe('O enviador a trabalhar', () => {
  it('a AGT parada não atrasa as assinaturas, e o sinal para parar deixa acabar o que está em mãos', async () => {
    let assinadas = 0;
    let acabou = false;
    const { enviador } = criar({
      assinar: async () => { assinadas += 1; return { assinados: 1, alterados: [] }; },
      tratar: async () => { await esperar(150); acabou = true; return { estado: 'aceite', avisos: [] }; },
    }, { porAssinar: async () => [{ id: 'e', codigo: 'E' }], porTratar: async () => (acabou ? [] : [{ id: 'v', escola_id: 'e', codigo: 'E' }]) });
    const parar = new AbortController();
    const fim = enviador.correr(parar.signal, { pausa: 5 });
    await esperar(60);
    expect(assinadas).toBeGreaterThan(5);
    parar.abort();
    expect(acabou).toBe(false);
    await fim;
    expect(acabou).toBe(true);
  });

  it('com a base de dados em baixo, diz e continua', async () => {
    const { enviador, registos } = criar({}, { porAssinar: async () => { throw new Error('ligação recusada'); } });
    const parar = new AbortController();
    const fim = enviador.correr(parar.signal, { pausa: 5 });
    await esperar(40);
    parar.abort();
    await fim;
    expect(registos).toEqual(['Não foi possível assinar: ligação recusada.']);
  });

  it('volta à escola que falhou um minuto depois', async () => {
    let agora = 0;
    let vezes = 0;
    const { enviador, registos } = criar({ agora: () => agora, assinar: async () => { vezes += 1; throw new Error('x'); } }, { porAssinar: async () => [{ id: 'e', codigo: 'E' }] });
    for (const t of [0, 1000, 59_000, 60_000]) { agora = t; await enviador.assinar(); }
    expect(vezes).toBe(2);
    expect(registos).toHaveLength(2);
  });
});

describe('A configuração do enviador', () => {
  const pem = (bits) => generateKeyPairSync('rsa', { modulusLength: bits }).privateKey.export({ type: 'pkcs8', format: 'pem' });
  const miolo = (t) => t.replace(/-----[A-Z ]+-----|\s/g, '');
  const certa = { DATABASE_URL: 'postgresql://x', FACTURACAO_COFRE_PRIVADA: miolo(pem(3072)), FACTURACAO_PROGRAMA_PRIVADA: pem(2048), FACTURACAO_PROGRAMA_NOME: 'PJschool', FACTURACAO_PROGRAMA_VALIDACAO: '0' };

  it('aceita as chaves em PEM ou numa linha', () => {
    const c = lerAmbienteEnviador(certa);
    expect(c).toMatchObject({ databaseUrl: 'postgresql://x', pausa: 500, producao: false });
    expect(c.programa.nome).toBe('PJschool');
    // O openssl 3.0 dá o miolo em PKCS#1
    const pkcs1 = createPrivateKey({ key: Buffer.from(certa.FACTURACAO_COFRE_PRIVADA, 'base64'), format: 'der', type: 'pkcs8' }).export({ type: 'pkcs1', format: 'der' }).toString('base64');
    expect(lerAmbienteEnviador({ ...certa, FACTURACAO_COFRE_PRIVADA: pkcs1 }).cofre.id).toBe(c.cofre.id);
  });

  it('diz o que falta ou não serve, sem repetir o que lá está', () => {
    expect(() => lerAmbienteEnviador({ DATABASE_URL: 'x' })).toThrow(/COFRE_PRIVADA, FACTURACAO_PROGRAMA_PRIVADA, FACTURACAO_PROGRAMA_NOME, FACTURACAO_PROGRAMA_VALIDACAO$/);
    const fraca = miolo(pem(2048));
    for (const valor of [fraca, 'segredo-colado-por-engano']) {
      let erro;
      try { lerAmbienteEnviador({ ...certa, FACTURACAO_COFRE_PRIVADA: valor }); } catch (e) { erro = e; }
      expect(erro.message).toBe('Configuração do enviador: FACTURACAO_COFRE_PRIVADA não é uma chave que sirva.');
    }
  });

  it('a API recusa arrancar com os segredos dele', () => {
    expect(problemasFacturacao({}, certa)).toHaveLength(2);
  });
});

describe('Juntar o código não liga o enviador no servidor', () => {
  const ler = (f) => readFileSync(new URL(`../../../${f}`, import.meta.url), 'utf8');
  it('o que se publica não o conhece: nem o compose, nem a publicação, nem o arranque da API', () => {
    const publicados = ['deploy/docker-compose.yml', 'deploy/publicar.mjs', '.github/workflows/vps.yml', 'api/Dockerfile', 'api/docker-arranque.sh', 'api/src/servidor.js'];
    for (const f of publicados) expect(ler(f), f).not.toMatch(/enviador|FACTURACAO_/i);
  });
  it('no ficheiro à parte, só ele recebe as chaves privadas', () => {
    const [, doEnviador] = ler('deploy/docker-compose.enviador.yml').split(/^ {2}enviador:$/m);
    const [antes] = ler('deploy/docker-compose.enviador.yml').split(/^ {2}enviador:$/m);
    expect(doEnviador).toMatch(/FACTURACAO_COFRE_PRIVADA:[\s\S]*FACTURACAO_PROGRAMA_PRIVADA:/);
    expect(antes.replace(/^#.*$/gm, '')).not.toMatch(/PRIVADA/);
    expect(antes).toMatch(/FACTURACAO_COFRE_PUBLICA/);
    expect(doEnviador).toMatch(/command: \["node", "src\/enviador\.js"\]/);
  });
});
