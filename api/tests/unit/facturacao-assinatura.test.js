import { createPrivateKey, generateKeyPairSync } from 'node:crypto';
import { inspect } from 'node:util';
import { describe, it, expect, beforeAll } from 'vitest';
import jwt from 'jsonwebtoken';
import { ProgramaFiscal } from '../../src/dominio/facturacao/index.js';
import { Assinador } from '../../src/infra/facturacao/Assinador.js';
import { ChavePrivada } from '../../src/infra/facturacao/ChavePrivada.js';
import { CofreAberto } from '../../src/infra/facturacao/CofreAberto.js';
import { CofreFechado } from '../../src/infra/facturacao/CofreFechado.js';
import { assinarJws, lerJws } from '../../src/infra/facturacao/jws.js';
import { camposDoDocumento, camposDoPrograma } from '../../src/infra/facturacao/camposAgt.js';
import { lerAmbiente, problemasFacturacao } from '../../src/config/ambiente.js';

// Facturação electrónica, entrega 7: o cofre das chaves e as assinaturas da AGT, sem base de dados. Todas as chaves são de
// ensaio e nascem aqui, em cada corrida: nenhuma está no repositório.

const par = (bits = 2048) => generateKeyPairSync('rsa', { modulusLength: bits });
const pem = (chave, type = 'pkcs8') => chave.export({ type, format: 'pem' });
const spki = (chave) => chave.export({ type: 'spki', format: 'der' }).toString('base64');
const miolo = (texto) => texto.replace(/-----[A-Z ]+-----/g, '').trim();

let escola, outra, cofre;
beforeAll(() => { escola = par(); outra = par(); cofre = par(3072); });

describe('Ler a chave que o director colou', () => {
  it('aceita-a como o portal a dá e como chega depois de copiada', () => {
    const certa = ChavePrivada.ler(pem(escola.privateKey));
    expect(certa.publica).toBe(spki(escola.publicKey));
    const p = pem(escola.privateKey);
    for (const [como, texto] of [['com texto à volta', `Chave Privada:\n${p}\nCopiar`], ['PKCS#1', pem(escola.privateKey, 'pkcs1')], ['só o miolo', miolo(p)],
      ['numa linha só', p.replace(/\n/g, ' ')], ['com as quebras escritas', p.replace(/\n/g, '\\n')], ['do Windows', p.replace(/\n/g, '\r\n')], ['com a pública a seguir', p + escola.publicKey.export({ type: 'spki', format: 'pem' })]]) {
      expect(ChavePrivada.ler(texto).impressaoDigital, como).toBe(certa.impressaoDigital);
    }
  });

  it('recusa o que não serve, diz porquê e nunca repete o que foi colado', () => {
    const p = pem(escola.privateKey);
    const cifrada = escola.privateKey.export({ type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase: 'x' });
    const curva = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
    for (const [texto, erro] of [['olá', /completa/], [p.slice(0, 900), /completa/], [miolo(p).slice(0, -40), /completa/], [escola.publicKey.export({ type: 'spki', format: 'pem' }), /chave pública/],
      [cifrada, /palavra-passe/], [pem(curva), /RSA/], [pem(par(1024).privateKey), /1024 bits/]]) {
      let apanhado;
      try { ChavePrivada.ler(texto); } catch (e) { apanhado = e; }
      expect(apanhado?.message).toMatch(erro);
      expect(apanhado.codigo).toBe('REGRA');
      expect(inspect(apanhado)).not.toContain(miolo(texto).slice(0, 30).replace(/\s/g, '') || texto);
    }
  });

  it('com um carácter trocado, ou é recusada ou assina bem: nunca se guarda uma que assine mal', () => {
    const corpo = miolo(pem(escola.privateKey)).replace(/\s/g, '');
    for (let onde = 30; onde < corpo.length - 4; onde += 25) {
      const estragada = corpo.slice(0, onde) + (corpo[onde] === 'A' ? 'B' : 'A') + corpo.slice(onde + 1);
      let lida;
      try { lida = ChavePrivada.ler(estragada); } catch { continue; }
      // Há números na chave que não entram na conta: a assinatura tem de continuar a ser a da escola
      expect(lerJws(assinarJws({ a: 1 }, lida), spki(escola.publicKey)), `posição ${onde}`).toEqual({ a: 1 });
    }
    // O módulo da chave entra sempre: trocado, nunca passa
    expect(() => ChavePrivada.ler(corpo.slice(0, 200) + (corpo[200] === 'A' ? 'B' : 'A') + corpo.slice(201))).toThrow(/completa/);
  });

  it('escrita num registo, em JSON ou num texto, não mostra nada', () => {
    const chave = ChavePrivada.ler(pem(escola.privateKey));
    const segredo = createPrivateKey(pem(escola.privateKey)).export({ format: 'jwk' }).d;
    const corpo = miolo(pem(escola.privateKey)).replace(/\s/g, '');
    for (const t of [inspect(chave, { depth: 9, showHidden: true }), JSON.stringify({ chave }), `${chave}`]) {
      expect(t).not.toContain(segredo.slice(0, 20));
      expect(t).not.toContain(corpo.slice(40, 60));
    }
  });
});

describe('O cofre das chaves', () => {
  const DONO = { escolaId: 'e1', nif: '5000000001', ambiente: 'testes' };
  const fechado = () => CofreFechado.daConfiguracao(spki(cofre.publicKey));
  const guardar = () => { const chave = ChavePrivada.ler(pem(escola.privateKey)); return { chave, envelope: fechado().fechar(chave, DONO), dono: { ...DONO, impressaoDigital: chave.impressaoDigital } }; };

  it('o que a API guarda só o cofre aberto o abre, e a chave sai igual', () => {
    const { chave, envelope, dono } = guardar();
    const aberta = new CofreAberto(cofre.privateKey).abrir(envelope, dono);
    expect(aberta.impressaoDigital).toBe(chave.impressaoDigital);
    expect(pem(createPrivateKey({ key: aberta.paraGuardar(), format: 'der', type: 'pkcs8' }))).toBe(pem(escola.privateKey));
    expect(fechado()).not.toHaveProperty('abrir');
    expect(() => new CofreAberto(outra.privateKey)).toThrow(/3072/);
    expect(() => new CofreAberto(par(3072).privateKey).abrir(envelope, dono)).toThrow(/noutro cofre/);
  });

  it('nada da chave fica à vista, e guardar a mesma duas vezes não dá o mesmo', () => {
    const [a, b] = [guardar(), guardar()];
    const claro = a.chave.paraGuardar();
    const tudo = Buffer.concat([a.envelope.chave_envolvida, a.envelope.vetor, a.envelope.marca, a.envelope.cifrado]);
    for (let i = 0; i + 16 <= claro.length; i += 16) expect(tudo.includes(claro.subarray(i, i + 16))).toBe(false);
    for (const c of ['chave_envolvida', 'vetor', 'marca', 'cifrado']) expect(a.envelope[c].equals(b.envelope[c]), c).toBe(false);
  });

  it('não abre se for de outra escola, NIF, ambiente ou chave, nem com um byte trocado', () => {
    const { envelope, dono } = guardar();
    const aberto = new CofreAberto(cofre.privateKey);
    for (const outro of [{ escolaId: 'e2' }, { nif: '5000000002' }, { ambiente: 'producao' }, { impressaoDigital: 'a'.repeat(64) }]) {
      expect(() => aberto.abrir(envelope, { ...dono, ...outro })).toThrow(/não abre/);
    }
    for (const c of ['chave_envolvida', 'vetor', 'marca', 'cifrado']) {
      const estragado = Buffer.from(envelope[c]);
      estragado[3] ^= 1;
      expect(() => aberto.abrir({ ...envelope, [c]: estragado }, dono), c).toThrow(/não abre/);
    }
    // Uma marca curta facilitava forjá-la
    expect(() => aberto.abrir({ ...envelope, marca: envelope.marca.subarray(0, 4) }, dono)).toThrow(/não abre/);
  });

  it('a configuração aceita a pública em PEM ou numa linha, e recusa a privada', () => {
    const publica = cofre.publicKey.export({ type: 'spki', format: 'pem' });
    const { id } = new CofreFechado(cofre.publicKey);
    for (const t of [publica, publica.replace(/\n/g, '\\n'), spki(cofre.publicKey)]) expect(CofreFechado.daConfiguracao(t).id).toBe(id);
    expect(() => CofreFechado.daConfiguracao(pem(cofre.privateKey))).toThrow(/só pode estar a pública/);
    expect(() => CofreFechado.daConfiguracao(miolo(pem(cofre.privateKey)))).toThrow(/Não é uma chave pública/);
    expect(() => CofreFechado.daConfiguracao(spki(escola.publicKey))).toThrow(/3072/);
  });
});

describe('A configuração da API', () => {
  const env = (d = {}) => ({ DATABASE_URL: 'x', JWT_SECRET: 'x'.repeat(32), ...d });
  it('sem nada configurado, tudo como antes', () => {
    expect(lerAmbiente(env()).facturacao).toEqual({ cofrePublico: null, programa: null });
    expect(lerAmbiente(env({ FACTURACAO_COFRE_PUBLICA: ' ' })).facturacao).toEqual({ cofrePublico: null, programa: null });
    expect(lerAmbiente(env({ FACTURACAO_PROGRAMA_NOME: 'Nome', FACTURACAO_PROGRAMA_VALIDACAO: 'N/1' })).facturacao.programa).toEqual({ nome: 'Nome', validacao: 'N/1' });
  });
  it('recusa os segredos do enviador e uma chave do cofre que não serve, sem os escrever', () => {
    const privada = pem(cofre.privateKey);
    expect(problemasFacturacao({ FACTURACAO_COFRE_PUBLICA: spki(cofre.publicKey) }, {})).toEqual([]);
    const p = problemasFacturacao({ FACTURACAO_COFRE_PUBLICA: privada }, { FACTURACAO_COFRE_PRIVADA: privada, FACTURACAO_PROGRAMA_PRIVADA: privada });
    expect(p.map((x) => x.split(':')[0])).toEqual(['FACTURACAO_COFRE_PRIVADA', 'FACTURACAO_PROGRAMA_PRIVADA', 'FACTURACAO_COFRE_PUBLICA']);
    expect(p.join()).not.toContain(miolo(privada).slice(0, 20));
  });
});

describe('As assinaturas da AGT', () => {
  const DOCUMENTO = { numero: 'FT FT6325S2C/10006', emissor_nif: '5001636863', tipo: 'FT', data: '2025-11-04', cliente_nif: '5000000009', cliente_nome: 'Cliente Exemplo Lda',
    liquido: '500', imposto: '70', total: '570' };
  const chave = (p) => ChavePrivada.ler(pem(p.privateKey));
  const corpo = (jws) => Buffer.from(jws.split('.')[1], 'base64url').toString('utf8');

  it('o documento: os oito campos da AGT, por ordem, sem espaços e com os totais em número', () => {
    const jws = new Assinador().documento(DOCUMENTO, chave(escola));
    expect(corpo(jws)).toBe('{"documentNo":"FT FT6325S2C/10006","taxRegistrationNumber":"5001636863","documentType":"FT","documentDate":"2025-11-04","customerTaxID":"5000000009",'
      + '"customerCountry":"AO","companyName":"Cliente Exemplo Lda","documentTotals":{"taxPayable":70,"netTotal":500,"grossTotal":570}}');
    expect(Buffer.from(jws.split('.')[0], 'base64url').toString()).toBe('{"alg":"RS256","typ":"JWT"}');
    expect(jws).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/); // sem enchimento
    expect(jws.length).toBeGreaterThan(256); // o limite da tabela da AGT não se aplica
    expect(corpo(new Assinador({ typ: 'JOSE' }).documento(DOCUMENTO, chave(escola)))).toBe(corpo(jws));
    expect(Buffer.from(new Assinador({ typ: 'JOSE' }).documento(DOCUMENTO, chave(escola)).split('.')[0], 'base64url').toString()).toBe('{"alg":"RS256","typ":"JOSE"}');
  });

  it('sem NIF é consumidor final; os cêntimos e os acentos saem como se escrevem em JSON', () => {
    const c = camposDoDocumento({ ...DOCUMENTO, cliente_nif: null, cliente_nome: 'João «Zé» Conceição', liquido: '1499.5', imposto: '0', total: '999999999999.99' });
    expect(c.customerTaxID).toBe('999999999');
    expect(JSON.stringify(c)).toContain('"companyName":"João «Zé» Conceição","documentTotals":{"taxPayable":0,"netTotal":1499.5,"grossTotal":999999999999.99}');
  });

  it('o programa: o mesmo conteúdo, byte a byte, que o exemplo publicado pela AGT', () => {
    // O corpo de jwsSoftwareSignature no exemplo de «Registar Factura», versão 2 da documentação (lida a 27 dez 2026)
    const DA_AGT = 'eyJwcm9kdWN0SWQiOiJNZXUgRVJQIENFUlRPIiwicHJvZHVjdFZlcnNpb24iOiIxLjAuMSIsInNvZnR3YXJlVmFsaWRhdGlvbk51bWJlciI6IkNfMTM0In0';
    const jws = assinarJws({ ...camposDoPrograma(new ProgramaFiscal({ nome: 'Meu ERP CERTO', validacao: 'C_134' })), productVersion: '1.0.1' }, chave(escola));
    expect(jws.split('.')[1]).toBe(DA_AGT);
    expect(camposDoPrograma(new ProgramaFiscal({ nome: 'X', validacao: 'Y', versaoAssinatura: 2 }))).toEqual({ productId: 'X', productVersion: ProgramaFiscal.VERSAO, softwareValidationNumber: 'Y', signatureVersion: 2 });
    expect(() => new ProgramaFiscal({ nome: 'X', validacao: '' })).toThrow(/validação/);
  });

  it('outra biblioteca confirma-as, com chaves de 2048 e de 4096 bits', () => {
    for (const p of [escola, par(4096)]) {
      const lido = jwt.verify(new Assinador().documento(DOCUMENTO, chave(p)), p.publicKey, { algorithms: ['RS256'] });
      expect(lido).toEqual(camposDoDocumento(DOCUMENTO));
      expect(() => jwt.verify(new Assinador().documento(DOCUMENTO, chave(p)), outra.publicKey, { algorithms: ['RS256'] })).toThrow();
    }
    expect(jwt.verify(new Assinador().pedido({ taxRegistrationNumber: '5000000001', requestID: 'x' }, chave(escola)), escola.publicKey, { algorithms: ['RS256'] })).toEqual({ taxRegistrationNumber: '5000000001', requestID: 'x' });
  });

  it('confere só com a chave e o conteúdo certos', () => {
    const assinado = { ...DOCUMENTO, assinatura: new Assinador().documento(DOCUMENTO, chave(escola)), chave_publica: spki(escola.publicKey) };
    expect(Assinador.confere(assinado)).toBe(true);
    for (const mudanca of [{ total: '571' }, { cliente_nome: 'Outro' }, { data: '2025-11-05' }, { chave_publica: spki(outra.publicKey) }, { chave_publica: null }, { chave_publica: 'x' },
      { assinatura: 'a.b.c' }, { assinatura: `${assinado.assinatura}.x` }]) {
      expect(Assinador.confere({ ...assinado, ...mudanca }), JSON.stringify(Object.keys(mudanca))).toBe(false);
    }
  });

  it('não aceita outro algoritmo, mesmo que o cabeçalho o peça', () => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const publica = spki(escola.publicKey);
    expect(lerJws(`${b64({ alg: 'none' })}.${b64({ a: 1 })}.x`, publica)).toBeNull();
    expect(lerJws(jwt.sign({ a: 1 }, publica, { algorithm: 'HS256', noTimestamp: true }), publica)).toBeNull();
    expect(lerJws(assinarJws({ a: 1 }, chave(escola)), publica)).toEqual({ a: 1 });
  });
});
