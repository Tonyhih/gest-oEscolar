// Trabalhador com o protocolo do PoolPdf, para testar a fila, o tempo máximo e as falhas.
import { parentPort } from 'node:worker_threads';

const espera = (ms) => { const fim = Date.now() + ms; while (Date.now() < fim) { /* processador ocupado, como o pdfkit */ } };

parentPort.on('message', ({ id, nome, dados }) => {
  if (nome === 'sair') process.exit(3);
  if (nome === 'preso') return; // nunca responde
  if (nome === 'falhar') return parentPort.postMessage({ id, erro: { mensagem: 'falhou de propósito', stack: '' } });
  espera(dados?.ms ?? 0);
  const pdf = new TextEncoder().encode(`%PDF ${nome} ${JSON.stringify(dados)}`);
  parentPort.postMessage({ id, pdf }, [pdf.buffer]);
});
