// Trabalhador do PoolPdf: recebe { id, nome, dados }, gera o PDF com o documento do catálogo e devolve os bytes.
// Corre numa worker thread: o processador que o pdfkit usa não atrasa os pedidos da thread principal.
import { parentPort } from 'node:worker_threads';
import { readlinkSync } from 'node:fs';
import { setPriority } from 'node:os';
import { CATALOGO } from './documentos/catalogo.js';

// Prioridade baixa (nice 10): com 1 vCPU, quando há PDFs e pedidos ao mesmo tempo, o sistema operativo dá o
// processador primeiro à thread principal. Os PDFs esperam (e a fila cheia responde 503); as notas não.
// Só em Linux, onde cada thread tem o seu identificador (/proc/thread-self). Baixar a prioridade não
// precisa de permissões especiais.
try {
  const tid = Number(readlinkSync('/proc/thread-self').split('/').pop());
  setPriority(tid, 10);
} catch { /* noutros sistemas fica com a prioridade normal */ }

parentPort.on('message', async ({ id, nome, dados }) => {
  try {
    const desenhar = Object.hasOwn(CATALOGO, nome) ? CATALOGO[nome] : null;
    if (typeof desenhar !== 'function') throw new Error(`Documento PDF desconhecido: ${nome}`);
    const buffer = await desenhar(dados);
    // Cópia para um ArrayBuffer próprio (o Buffer pode ser uma fatia da reserva partilhada do Node),
    // transferido sem segunda cópia
    const pdf = new Uint8Array(buffer);
    parentPort.postMessage({ id, pdf }, [pdf.buffer]);
  } catch (erro) {
    parentPort.postMessage({ id, erro: { mensagem: erro.message, stack: erro.stack } });
  }
});
