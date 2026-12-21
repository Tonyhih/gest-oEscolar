// Fase 3 (docs/08-arquitectura-alvo.md): os PDFs geram-se em worker threads, fora da thread principal.
//
// O pdfkit usa o processador sem parar enquanto desenha o documento. Na thread principal, um boletim
// de 300 ms atrasava 300 ms todos os outros pedidos (gravar notas, abrir a pauta). Aqui a thread
// principal só envia os dados e recebe o Buffer: o sistema operativo reparte o processador entre ela
// e os trabalhadores, e a API continua a responder enquanto o PDF se desenha.
//
// - Poucos trabalhadores (1 por omissão na VPS de 1 vCPU): mais trabalhadores do que processadores
//   não geram mais depressa, só disputam o processador.
// - Fila limitada: quando está cheia, o pedido recebe 503 com Retry-After em vez de esperar sem fim.
//   Assim, 200 directores a pedir pautas ao mesmo tempo não esgotam a memória.
// - Tempo máximo por documento: um trabalhador preso é terminado e substituído.
import { Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { ErroAplicacao } from '../middleware/erros.js';

const FICHEIRO_TRABALHADOR = new URL('./trabalhador-pdf.js', import.meta.url);

const inteiro = (valor, omissao, minimo) => {
  const n = Number.parseInt(valor ?? '', 10);
  return Number.isFinite(n) && n >= minimo ? n : omissao;
};

/** Opções lidas do ambiente (docs/10-vps-hostinger.md). */
export function opcoesDoAmbiente(env = process.env) {
  return {
    // 0 = sem trabalhadores: gera na thread principal (diagnóstico)
    trabalhadores: inteiro(env.PDF_TRABALHADORES, Math.max(1, Math.min(2, availableParallelism() - 1)), 0),
    filaMax: inteiro(env.PDF_FILA_MAX, 50, 0),
    tempoMaxMs: inteiro(env.PDF_TEMPO_MAX_MS, 30_000, 100),
  };
}

export const filaCheia = () => {
  const erro = new ErroAplicacao('Estão a ser gerados muitos documentos. Tente de novo dentro de alguns segundos.', 503, 'OCUPADO');
  erro.repetirEm = 5;
  return erro;
};

export class PoolPdf {
  #opcoes;
  #livres = [];
  #todos = new Set();
  #fila = [];
  #seguinte = 1;
  #fechado = false;
  #estatisticas = { gerados: 0, recusados: 0, falhados: 0, tempoEsgotado: 0 };

  constructor(opcoes = opcoesDoAmbiente()) {
    // `ficheiro`: outro trabalhador com o mesmo protocolo (só nos testes)
    this.#opcoes = { ficheiro: FICHEIRO_TRABALHADOR, ...opcoesDoAmbiente({}), ...opcoes };
  }

  /** Estado actual (para os testes e para o registo). */
  get estado() {
    return {
      trabalhadores: this.#todos.size,
      ocupados: this.#todos.size - this.#livres.length,
      emFila: this.#fila.length,
      ...this.#estatisticas,
    };
  }

  /**
   * Gera o documento `nome` (um nome do catálogo, pdf/documentos/catalogo.js) com os dados `dados`.
   * Os dados atravessam para o trabalhador por cópia estruturada: só valores simples, listas,
   * objectos e datas (sem funções nem classes).
   * @returns {Promise<Buffer>}
   */
  async gerar(nome, dados) {
    if (this.#fechado) throw new Error('O gerador de PDFs foi fechado.');
    if (this.#opcoes.trabalhadores === 0) return gerarAqui(nome, dados);
    const trabalhador = this.#livres.pop() ?? this.#criarSePuder();
    if (!trabalhador && this.#fila.length >= this.#opcoes.filaMax) {
      this.#estatisticas.recusados += 1;
      throw filaCheia();
    }
    return new Promise((resolve, reject) => {
      const tarefa = { id: this.#seguinte++, nome, dados, resolve, reject };
      if (trabalhador) this.#executar(trabalhador, tarefa);
      else this.#fila.push(tarefa);
    });
  }

  /** Termina os trabalhadores (testes e encerramento da API). As tarefas pendentes falham. */
  async fechar() {
    this.#fechado = true;
    for (const t of this.#fila.splice(0)) t.reject(new Error('O gerador de PDFs foi fechado.'));
    await Promise.all([...this.#todos].map((w) => w.terminate()));
    this.#todos.clear();
    this.#livres = [];
  }

  #criarSePuder() {
    if (this.#todos.size >= this.#opcoes.trabalhadores) return null;
    const w = new Worker(this.#opcoes.ficheiro, {
      name: 'pdf',
      // As opções do processo passam para o trabalhador; --input-type (node -e) impediria carregar o ficheiro
      execArgv: process.execArgv.filter((o) => !o.startsWith('--input-type')),
    });
    w.unref(); // sem tarefa não segura o processo (testes, scripts)
    w.on('error', (erro) => this.#falhou(w, erro));
    w.on('exit', (codigo) => { if (codigo !== 0) this.#falhou(w, new Error(`O trabalhador de PDFs terminou com o código ${codigo}.`)); });
    w.on('message', (m) => this.#respondeu(w, m));
    this.#todos.add(w);
    return w;
  }

  #executar(w, tarefa) {
    w.tarefa = tarefa;
    w.ref(); // enquanto gera, o processo espera por ele
    w.relogio = setTimeout(() => {
      this.#estatisticas.tempoEsgotado += 1;
      this.#falhou(w, new ErroAplicacao('O documento demorou demasiado a gerar. Tente de novo.', 503, 'OCUPADO'));
    }, this.#opcoes.tempoMaxMs);
    w.postMessage({ id: tarefa.id, nome: tarefa.nome, dados: tarefa.dados });
  }

  #respondeu(w, { id, pdf, erro }) {
    const tarefa = w.tarefa;
    if (!tarefa || tarefa.id !== id) return;
    this.#libertar(w);
    if (erro) {
      this.#estatisticas.falhados += 1;
      const e = new Error(erro.mensagem);
      e.stack = erro.stack;
      tarefa.reject(e);
    } else {
      this.#estatisticas.gerados += 1;
      tarefa.resolve(Buffer.from(pdf.buffer, pdf.byteOffset, pdf.byteLength));
    }
  }

  /** O trabalhador deixa a tarefa e passa à seguinte da fila (ou fica livre). */
  #libertar(w) {
    clearTimeout(w.relogio);
    w.tarefa = null;
    const seguinte = this.#fila.shift();
    if (seguinte) return this.#executar(w, seguinte);
    w.unref();
    this.#livres.push(w);
  }

  /** Erro, saída inesperada ou tempo esgotado: falha a tarefa, termina o trabalhador e cria outro para a fila. */
  #falhou(w, erro) {
    if (!this.#todos.has(w)) return;
    clearTimeout(w.relogio);
    this.#todos.delete(w);
    this.#livres = this.#livres.filter((x) => x !== w);
    const tarefa = w.tarefa;
    w.tarefa = null;
    w.terminate().catch(() => {});
    if (tarefa) {
      if (!(erro instanceof ErroAplicacao)) this.#estatisticas.falhados += 1;
      tarefa.reject(erro);
    }
    if (this.#fechado) return;
    const seguinte = this.#fila.shift();
    if (seguinte) this.#executar(this.#criarSePuder(), seguinte);
  }
}

/** Sem trabalhadores (PDF_TRABALHADORES=0): o mesmo código, na thread principal. */
async function gerarAqui(nome, dados) {
  const documentos = await import('./documentos.js');
  if (typeof documentos[nome] !== 'function') throw new Error(`Documento PDF desconhecido: ${nome}`);
  return documentos[nome](structuredClone(dados));
}

let pool = null;

/** O gerador partilhado pela API (criado no primeiro PDF). */
export function poolPdf() {
  pool ??= new PoolPdf();
  return pool;
}

/** Fecha o gerador partilhado (encerramento da API e fim dos testes). */
export async function fecharPoolPdf() {
  const p = pool;
  pool = null;
  await p?.fechar();
}
