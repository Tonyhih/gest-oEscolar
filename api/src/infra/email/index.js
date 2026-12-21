// Envio de emails (confirmação do email e recuperação da palavra-passe) pelo Resend (https://resend.com).
//
// Configura-se uma vez, ao criar a aplicação (configurarEmail). A chave do Resend vem da variável de ambiente
// RESEND_API_KEY e nunca aparece nos registos. Sem chave:
//   - em desenvolvimento e nos testes, os emails ficam numa caixa em memória (caixaDeTeste) e, em
//     desenvolvimento, a ligação aparece na consola, para se poder experimentar sem enviar nada;
//   - em produção, o envio está desligado (emailDisponivel() é false) e as páginas dizem-no.

const URL_RESEND = 'https://api.resend.com/emails';

let opcoes = { chave: null, remetente: 'PJschool <nao-responder@mail.pjschool.tech>', producao: false, mostrarNaConsola: false,
  urlApp: 'http://localhost:5173' };
const caixa = [];

/** @param {{ chave?: string|null, remetente?: string, producao?: boolean, mostrarNaConsola?: boolean, urlApp?: string }} o */
export function configurarEmail(o = {}) {
  opcoes = { ...opcoes, ...Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)), chave: o.chave || null };
  caixa.length = 0;
}

/** Endereço do front-end, para as ligações dos emails. */
export const urlApp = () => opcoes.urlApp.replace(/\/+$/, '');

/** Há forma de enviar emails? (Em produção só com a chave do Resend.) */
export const emailDisponivel = () => Boolean(opcoes.chave) || !opcoes.producao;

/** Os emails «enviados» sem chave (desenvolvimento e testes), do mais antigo para o mais recente. */
export const caixaDeTeste = () => caixa;

/**
 * Envia um email. Lança um erro se o Resend o recusar ou não responder em 10 segundos.
 * @param {{ para: string, assunto: string, texto: string, html: string }} m
 */
export async function enviarEmail({ para, assunto, texto, html }) {
  if (!opcoes.chave) {
    if (opcoes.producao) throw new Error('O envio de emails não está configurado (RESEND_API_KEY).');
    caixa.push({ para, assunto, texto, html, em: new Date() });
    if (caixa.length > 100) caixa.shift();
    if (opcoes.mostrarNaConsola) console.info(`[email] Para ${para}: ${assunto}\n${texto}`);
    return { id: `teste-${caixa.length}` };
  }
  const resposta = await fetch(URL_RESEND, {
    method: 'POST',
    headers: { Authorization: `Bearer ${opcoes.chave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: opcoes.remetente, to: [para], subject: assunto, text: texto, html }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!resposta.ok) {
    // Só o estado e a mensagem do Resend, sem a chave nem o conteúdo do email
    const corpo = await resposta.json().catch(() => ({}));
    throw new Error(`O Resend recusou o email (${resposta.status}): ${corpo.message ?? corpo.name ?? 'sem detalhe'}`);
  }
  return resposta.json();
}
