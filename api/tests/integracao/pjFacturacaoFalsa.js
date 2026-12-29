import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomUUID, sign, verify } from 'node:crypto';
import { createServer } from 'node:http';

const par = () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return { publica: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'), privada: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64') };
};
const texto = (metodo, caminho, quem, instante, corpo) => Buffer.from([metodo, caminho, quem, instante, createHash('sha256').update(corpo).digest('hex')].join('\n'));
const FACTURAS = ['FR', 'FA'];

/**
 * Uma PJ Facturação a fazer de conta, atrás de HTTP a sério, só com o que está escrito no API.md dela (secções 10 e 11). A
 * assinatura faz-se aqui de novo, e não com o código do PJschool, para um erro dos dois lados não passar por acerto. As
 * chaves nascem a cada execução.
 */
export class PjFacturacaoFalsa {
  #pjschool = par();
  #nossa = par();
  #servidor;

  programa = randomUUID();
  empresa = { nome: 'Colégio de Ensaio, Lda.', nif: '5000000009' };
  estabelecimentos = [{ id: randomUUID(), nome: 'Sede', pronto: true }];
  codigos = new Set();      // os que o responsável pediu
  ligacoes = new Map();     // id → { referencia, activa, rubricas, pedidos, novidades }
  pedidosFeitos = [];       // tudo o que chegou: { metodo, caminho, corpo }
  semIva = new Set();       // nomes de rubricas por tratar
  aoNascer = 'aceite';      // o estado em que uma factura fica
  /** 'cair': não responde. 'perder': faz e não responde. */
  avaria = null;

  async iniciar() {
    this.#servidor = createServer((req, res) => this.#atender(req, res));
    await new Promise((pronto) => { this.#servidor.listen(0, '127.0.0.1', pronto); });
    return this;
  }

  parar() { this.#servidor.closeAllConnections(); return new Promise((pronto) => { this.#servidor.close(pronto); }); }

  /** O que o PJschool precisa de ter nas variáveis PJF_*. */
  get config() {
    return { endereco: `http://127.0.0.1:${this.#servidor.address().port}`, programa: this.programa, privada: this.#pjschool.privada, avisosPublica: this.#nossa.publica };
  }

  novoCodigo() { const c = randomUUID().slice(0, 8).toUpperCase(); this.codigos.add(c); return c; }

  /** O aviso que ela manda, assinado. @param {{ instante?: string, privada?: string }} [opcoes] */
  aviso(ligacao, { instante = new Date().toISOString(), privada = this.#nossa.privada } = {}) {
    const corpo = JSON.stringify({ tipo: 'ha_novidades', ligacao });
    const caminho = '/api/v1/facturacao/avisos';
    const assinatura = sign(null, texto('POST', caminho, ligacao, instante, corpo), createPrivateKey({ key: Buffer.from(privada, 'base64'), format: 'der', type: 'pkcs8' })).toString('base64url');
    return { caminho, corpo, cabecalhos: { 'Content-Type': 'application/json', 'PJF-Ligacao': ligacao, 'PJF-Instante': instante, 'PJF-Assinatura': assinatura } };
  }

  /** @returns {any[]} todos os documentos de todas as ligações */
  get documentos() { return [...this.ligacoes.values()].flatMap((l) => [...l.pedidos.values()].flatMap((p) => p.documentos)); }

  chamadas(metodo, caminho) { return this.pedidosFeitos.filter((p) => p.metodo === metodo && p.caminho.startsWith(caminho)); }

  /** A AGT respondeu, ou alguém corrigiu lá alguma coisa. */
  mudar(documento, estado) {
    Object.assign(documento, { estado });
    // Só quando a AGT valida a nota de crédito é que a factura fica anulada
    if (documento.codigoDaNota && estado === 'aceite') this.mudar(this.documentos.find((d) => d.id === documento.factura), 'anulado');
    for (const l of this.ligacoes.values()) for (const [codigo, p] of l.pedidos) if (p.documentos.includes(documento)) l.novidades.push({ id: String(l.novidades.length + 1), documentoId: documento.id, estado, codigo });
  }

  /** Um documento que ela faz sozinha: a que substitui uma recusada, ou o mês de um adiantamento que começou. */
  juntar(codigo, dados) {
    const l = [...this.ligacoes.values()].find((x) => x.pedidos.has(codigo));
    const d = this.#documento(dados);
    l.pedidos.get(codigo).documentos.push(d);
    this.mudar(d, d.estado);
    return d;
  }

  #documento({ tipo, total, mes = null, factura = null, estado = this.aoNascer }) {
    this.contador = (this.contador ?? 0) + 1;
    return { id: randomUUID(), numero: `${tipo} ENSAIO/${this.contador}`, tipo, data: new Date(Date.now() + 3600000).toISOString().slice(0, 10), total: Number(total).toFixed(2), estado, mes, factura, substituidoPor: null, recusa: null };
  }

  async #atender(req, res) {
    const partes = [];
    for await (const p of req) partes.push(p);
    const corpo = Buffer.concat(partes);
    if (this.avaria === 'cair') { req.socket.destroy(); return; }
    const responder = (estado, dados, cabecalhos = {}) => {
      if (this.avaria === 'perder') { req.socket.destroy(); return; }
      const buffer = Buffer.isBuffer(dados) ? dados : Buffer.from(JSON.stringify(dados));
      res.writeHead(estado, { 'Content-Type': 'application/json', ...cabecalhos }).end(buffer);
    };
    const erro = (estado, codigo, mensagem) => responder(estado, { mensagem, codigo });
    const quem = req.headers['pjf-ligacao'] ?? req.headers['pjf-programa'];
    const instante = req.headers['pjf-instante'];
    const chave = createPublicKey({ key: Buffer.from(this.#pjschool.publica, 'base64'), format: 'der', type: 'spki' });
    if (!quem || Math.abs(Date.parse(instante) - Date.now()) > 5 * 60 * 1000
      || !verify(null, texto(req.method, req.url, quem, instante, corpo), chave, Buffer.from(req.headers['pjf-assinatura'], 'base64url'))) return erro(401, 'NAO_AUTENTICADO', 'A assinatura do pedido não confere.');
    const url = new URL(req.url, 'http://pjf');
    const caminho = url.pathname.replace('/ligacao/v1', '');
    const dados = corpo.length ? JSON.parse(corpo) : null;
    this.pedidosFeitos.push({ metodo: req.method, caminho: caminho + url.search, corpo: dados });

    if (caminho === '/associacoes') {
      if (quem !== this.programa || !this.codigos.delete(dados.codigo)) return erro(422, 'CODIGO_INVALIDO', 'Este código não serve ou já passou dos 10 minutos.');
      const antiga = [...this.ligacoes].find(([, l]) => l.referencia === dados.referencia);
      if (antiga?.[1].activa) return erro(409, 'JA_LIGADA', 'Esta escola já está ligada à PJ Facturação. Desligue-a primeiro.');
      const id = antiga?.[0] ?? randomUUID();
      this.ligacoes.set(id, antiga ? Object.assign(antiga[1], { activa: true }) : { referencia: dados.referencia, activa: true, rubricas: [], pedidos: new Map(), novidades: [] });
      return responder(201, { ligacao: id });
    }
    const l = this.ligacoes.get(quem);
    if (!l) return erro(401, 'NAO_AUTENTICADO', 'A assinatura do pedido não confere.');
    if (!l.activa) return erro(401, 'LIGACAO_DESLIGADA', 'Esta ligação foi desligada na PJ Facturação.');
    const [, recurso, id, accao] = caminho.split('/').map(decodeURIComponent);
    const pedido = req.method + (accao ? ` ${accao}` : ` ${recurso}`);

    if (pedido === 'GET estado') {
      return responder(200, { empresa: this.empresa, ensaio: true, podeFacturar: true, emFalta: [], rubricasSemIva: l.rubricas.filter((r) => this.semIva.has(r.nome)).length,
        regras: { multaIva: 'isenta', adiantados: 'fa' }, estabelecimentos: this.estabelecimentos });
    }
    if (pedido === 'PUT rubricas') { l.rubricas = dados.rubricas; return responder(200, { rubricas: l.rubricas.map((r) => ({ ...r, temIva: !this.semIva.has(r.nome) })) }); }
    if (pedido === 'POST documentos') {
      const { codigo, ...conteudo } = dados;
      const feito = l.pedidos.get(codigo);
      if (feito) return feito.conteudo === JSON.stringify(conteudo) ? responder(200, { codigo, documentos: feito.documentos }) : erro(409, 'CODIGO_COM_OUTRO_CONTEUDO', 'Este código já serviu para outro pagamento.');
      const rubricas = conteudo.linhas.map((x) => l.rubricas.find((r) => r.codigo === x.rubrica));
      if (rubricas.includes(undefined)) return erro(422, 'RUBRICA_DESCONHECIDA', 'Há uma rubrica por conhecer.');
      const falta = rubricas.find((r) => this.semIva.has(r.nome));
      if (falta) return erro(422, 'ARTIGO_SEM_IVA', `Falta escolher o IVA de «${falta.nome}».`);
      const total = conteudo.linhas.reduce((s, x) => s + Math.round(Number(x.precoComIva) * 100), 0) / 100;
      if (total.toFixed(2) !== conteudo.pagamentos.reduce((s, p) => s + Number(p.valor), 0).toFixed(2)) return erro(422, 'REGRA', 'O que se pagou não soma as linhas.');
      const documentos = [this.#documento({ tipo: 'FR', total })];
      l.pedidos.set(codigo, { conteudo: JSON.stringify(conteudo), documentos });
      this.mudar(documentos[0], documentos[0].estado);
      return responder(201, { codigo, documentos });
    }
    if (pedido === 'GET pedidos') return l.pedidos.has(id) ? responder(200, { codigo: id, documentos: l.pedidos.get(id).documentos }) : erro(404, 'NAO_ENCONTRADO', 'Pedido não encontrado.');
    if (pedido === 'GET novidades') {
      const depois = Number(url.searchParams.get('depois'));
      const itens = l.novidades.filter((n) => Number(n.id) > depois).slice(0, 2); // páginas pequenas, para se ver que se lêem todas
      return responder(200, { itens, depois: itens.at(-1)?.id ?? String(depois), ha: l.novidades.length > Number(itens.at(-1)?.id ?? depois) });
    }
    if (pedido === 'GET conferencia') {
      const dia = url.searchParams.get('dia');
      const itens = [...l.pedidos].flatMap(([codigo, p]) => p.documentos.filter((d) => d.data === dia).map(({ id: documento, numero, tipo, total, estado }) => ({ id: documento, codigo, numero, tipo, total, estado })));
      return responder(200, { dia, itens, depois: null });
    }
    const [codigo, { documentos } = {}] = [...l.pedidos].find(([, p]) => p.documentos.some((d) => d.id === id)) ?? [];
    const d = documentos?.find((x) => x.id === id);
    if (!d) return erro(404, 'NAO_ENCONTRADO', 'Documento não encontrado.');
    if (pedido === 'POST impressoes') { d.impressoes = (d.impressoes ?? 0) + 1; return responder(201, Buffer.from(`%PDF-1.4 ${d.numero} via ${d.impressoes}`), { 'Content-Type': 'application/pdf' }); }
    if (pedido === 'POST notas-credito') {
      const repetida = documentos.find((x) => x.codigoDaNota === dados.codigo);
      if (repetida) return responder(200, { documento: repetida });
      if (['por_enviar', 'enviado', 'parado'].includes(d.estado)) return erro(409, 'DOCUMENTO_POR_DECIDIR', `${d.numero} ainda espera pela AGT.`);
      if (!FACTURAS.includes(d.tipo) || d.estado !== 'aceite') return erro(422, 'REGRA', `${d.numero} já não se pode corrigir.`);
      const nota = Object.assign(this.juntar(codigo, { tipo: 'NC', total: d.total, factura: d.id, estado: 'por_enviar' }), { codigoDaNota: dados.codigo, motivo: dados.motivo });
      return responder(201, { documento: nota });
    }
    return erro(404, 'NAO_ENCONTRADO', 'Rota não encontrada.');
  }
}
