// Confirmação do email e recuperação da palavra-passe por email: raiz de composição do módulo.
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import { gerarHash, gastarTempo } from '../../infra/seguranca/credenciais.js';
import { enviarEmail, emailDisponivel, urlApp } from '../../infra/email/index.js';
import { LigacoesEmail } from './LigacoesEmail.js';

export { LigacoesEmail };

/** As ligações por email sobre a ligação do pedido. */
export function ligacoesEmail(ligacao) {
  return new LigacoesEmail({
    ligacao,
    urlApp: urlApp(),
    email: { enviar: enviarEmail, disponivel: emailDisponivel },
    credenciais: { gerarHash, gastarTempo },
    auditoria: { registar: (executor, u, r) => registar(executor ?? ligacao, u, r) },
  });
}
