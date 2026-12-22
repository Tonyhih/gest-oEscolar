// Textos dos emails (confirmação do email e recuperação da palavra-passe), em texto simples e em HTML.

const escapar = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const primeiroNome = (nome) => String(nome ?? '').trim().split(/\s+/)[0] || '';

function html({ titulo, paragrafos, botao, ligacao, rodape }) {
  return `<!DOCTYPE html><html lang="pt"><body style="margin:0;background:#f4f6fb;font-family:Arial,Helvetica,sans-serif;color:#10233a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#1565c0;padding:20px 28px;font-size:24px;font-weight:800;color:#ffffff">PJ<span style="color:#fbbc05">school</span></td></tr>
<tr><td style="padding:28px">
<h1 style="font-size:20px;margin:0 0 16px">${escapar(titulo)}</h1>
${paragrafos.map((p) => `<p style="font-size:15px;line-height:1.5;margin:0 0 14px">${escapar(p)}</p>`).join('\n')}
<p style="margin:24px 0"><a href="${escapar(ligacao)}" style="display:inline-block;background:#fbbc05;color:#0d2a52;font-weight:700;text-decoration:none;padding:12px 22px;border-radius:10px">${escapar(botao)}</a></p>
<p style="font-size:13px;line-height:1.5;color:#55657a;margin:0 0 8px">Se o botão não abrir, copie este endereço para o navegador:</p>
<p style="font-size:13px;word-break:break-all;margin:0 0 20px"><a href="${escapar(ligacao)}" style="color:#1565c0">${escapar(ligacao)}</a></p>
<p style="font-size:13px;line-height:1.5;color:#55657a;margin:0">${escapar(rodape)}</p>
</td></tr></table></td></tr></table></body></html>`;
}

/** Lembra à equipa com que entra (o email serve para recuperar, não para entrar). */
const comQueEntra = (utilizador) => (utilizador
  ? [`Para entrar no PJschool, use o seu utilizador, ${utilizador}, o seu telemóvel ou este email, e a palavra-passe.`] : []);

/** Email com a ligação para confirmar o endereço. */

export function mensagemConfirmacao({ nome, escola, utilizador, ligacao, dias }) {
  const ola = `Olá${primeiroNome(nome) ? `, ${primeiroNome(nome)}` : ''}.`;
  const paragrafos = [
    ola,
    escola ? `A sua conta no PJschool (${escola}) tem este email.` : 'A sua conta no PJschool tem este email.',
    'Confirme-o para o poder usar se um dia se esquecer da palavra-passe.',
    ...comQueEntra(utilizador),
  ];
  const rodape = `A ligação vale ${dias} dias. Se não reconhece esta conta, ignore este email.`;
  return {
    assunto: 'Confirme o seu email no PJschool',
    texto: `${paragrafos.join('\n\n')}\n\nConfirmar o email: ${ligacao}\n\n${rodape}`,
    html: html({ titulo: 'Confirme o seu email', paragrafos, botao: 'Confirmar o email', ligacao, rodape }),
  };
}

/** Email com a ligação para escolher uma palavra-passe nova. */
export function mensagemRecuperacao({ nome, utilizador, ligacao, minutos }) {
  const ola = `Olá${primeiroNome(nome) ? `, ${primeiroNome(nome)}` : ''}.`;
  const paragrafos = [ola, 'Pediu para recuperar a palavra-passe do PJschool. Carregue no botão para escolher uma nova.', ...comQueEntra(utilizador)];
  const rodape = `A ligação vale ${minutos} minutos e só pode ser usada uma vez. Se não foi você que pediu, ignore este email: a palavra-passe actual continua a valer.`;
  return {
    assunto: 'Recuperar a palavra-passe do PJschool',
    texto: `${paragrafos.join('\n\n')}\n\nEscolher a palavra-passe nova: ${ligacao}\n\n${rodape}`,
    html: html({ titulo: 'Recuperar a palavra-passe', paragrafos, botao: 'Escolher a palavra-passe nova', ligacao, rodape }),
  };
}
