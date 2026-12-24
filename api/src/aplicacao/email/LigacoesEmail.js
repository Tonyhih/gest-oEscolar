import { createHash, randomBytes } from 'node:crypto';
import { ErroAplicacao, regra } from '../../middleware/erros.js';
import { mensagemConfirmacao, mensagemRecuperacao } from './mensagens.js';
import { Entrada } from '../../dominio/autenticacao/index.js';

/** O utilizador (4 algarismos) da pessoa da equipa, que o email lembra (entra também com o telemóvel ou o email). */
const utilizadorDaEquipa = (conta) => (Entrada.daEquipa(conta.perfil) ? conta.nome_utilizador ?? null : null);
import { DadosAlterados, EventosDaOperacao } from '../../dominio/partilhado/eventos.js';

// Prazos e limites das ligações enviadas por email
export const DIAS_CONFIRMACAO = 7;
export const MINUTOS_RECUPERACAO = 60;
/** Emails do mesmo tipo para a mesma conta numa hora (os pedidos a mais não enviam nada). */
export const MAX_POR_HORA = 3;

const resumir = (codigo) => createHash('sha256').update(String(codigo)).digest('hex');
const novoCodigo = () => randomBytes(32).toString('base64url');

const ERRO_LIGACAO = () => new ErroAplicacao(
  'Esta ligação já foi usada, caducou ou não está completa. Peça outra.', 400, 'LIGACAO_INVALIDA');
const ERRO_SEM_ENVIO = () => new ErroAplicacao(
  'O envio de emails ainda não está ligado no PJschool. Peça ajuda à direcção da escola.', 503, 'EMAIL_INDISPONIVEL');

/**
 * Confirmação do email e recuperação da palavra-passe por email. Dependências (injecção manual):
 *   ligacao     a ligação do pedido (no contexto da escola, ou no da plataforma nas páginas públicas)
 *   urlApp      endereço do front-end, para as ligações dos emails
 *   email       { enviar(msg), disponivel() }
 *   credenciais { gerarHash(texto), gastarTempo(texto) }
 *   publicador  PublicadorEventos (o observador da auditoria grava os eventos na mesma transacção)
 *   registo     { erro(mensagem) } para as falhas de envio (sem dados pessoais)
 *
 * Os códigos das ligações têm 256 bits ao acaso e só se guarda o seu SHA-256: quem lê a base de dados não
 * consegue usar uma ligação. Cada ligação serve uma vez; pedir outra anula as anteriores do mesmo tipo.
 */
export class LigacoesEmail {
  constructor({ ligacao, urlApp, email, credenciais, publicador, registo = console }) {
    Object.assign(this, { ligacao, urlApp, email, credenciais, publicador, registo });
  }

  /**
   * Transacção da ligação do pedido com a lista dos eventos da operação (Fase 4, F4.2): os eventos publicam-se no
   * fim, dentro da mesma transacção e antes do COMMIT, e o observador grava a auditoria.
   */
  #transaccaoComEventos(fn) {
    return this.ligacao.transaccao(async (c) => {
      const eventos = new EventosDaOperacao();
      const resultado = await fn(c, eventos);
      await eventos.publicar(this.publicador, { cliente: c });
      return resultado;
    });
  }

  get disponivel() { return this.email.disponivel(); }

  async #conta(id) {
    return (await this.ligacao.query(
      `SELECT u.id, u.nome, u.email, u.email_confirmado_em, u.estado, u.escola_id, u.perfil, u.nome_utilizador,
              e.nome AS escola_nome, e.estado AS escola_estado
         FROM utilizadores u LEFT JOIN escolas e ON e.id = u.escola_id WHERE u.id = $1`, [id])).rows[0];
  }

  async #enviadasNaUltimaHora(id, tipo) {
    return Number((await this.ligacao.query(
      `SELECT count(*)::int AS n FROM ligacoes_email
        WHERE utilizador_id = $1 AND tipo = $2 AND criada_em > now() - interval '1 hour'`, [id, tipo])).rows[0].n);
  }

  /** Cria a ligação (anulando as anteriores do mesmo tipo) e devolve o código, que só segue no email. */
  async #novaLigacao(conta, tipo, validade) {
    const codigo = novoCodigo();
    await this.ligacao.transaccao(async (c) => {
      await c.query(`UPDATE ligacoes_email SET usada_em = now() WHERE utilizador_id = $1 AND tipo = $2 AND usada_em IS NULL`, [conta.id, tipo]);
      await c.query(
        `INSERT INTO ligacoes_email (utilizador_id, tipo, email, resumo, expira_em) VALUES ($1, $2, $3, $4, now() + $5::interval)`,
        [conta.id, tipo, conta.email.toLowerCase(), resumir(codigo), validade]);
    });
    return codigo;
  }

  #endereco(pagina, codigo, conta) {
    return `${this.urlApp}/#/${pagina}?codigo=${encodeURIComponent(codigo)}${conta ? `&conta=${encodeURIComponent(conta)}` : ''}`;
  }

  /**
   * Envia a ligação de confirmação a uma conta com email por confirmar. Devolve o estado:
   * 'enviado', 'confirmado' (já estava), 'sem-email', 'limite' (demasiados envios numa hora) ou 'indisponivel'.
   */
  async enviarConfirmacao(id) {
    const conta = await this.#conta(id);
    if (!conta?.email) return 'sem-email';
    if (conta.email_confirmado_em) return 'confirmado';
    if (!this.disponivel) return 'indisponivel';
    if (await this.#enviadasNaUltimaHora(id, 'confirmar') >= MAX_POR_HORA) return 'limite';
    const codigo = await this.#novaLigacao(conta, 'confirmar', `${DIAS_CONFIRMACAO} days`);
    const m = mensagemConfirmacao({ nome: conta.nome, escola: conta.escola_nome, utilizador: utilizadorDaEquipa(conta), ligacao: this.#endereco('confirmar-email', codigo), dias: DIAS_CONFIRMACAO });
    await this.email.enviar({ para: conta.email, ...m });
    return 'enviado';
  }

  /** Depois de criar contas com email: envia as confirmações sem nunca fazer falhar quem as criou. */
  async confirmacoesDasContasNovas(ids) {
    if (!this.disponivel) return;
    for (const id of ids) {
      try { await this.enviarConfirmacao(id); } catch (erro) { this.registo.error(`[email] confirmação não enviada: ${erro.message}`); }
    }
  }

  /** A conta da sessão pede (outra vez) a ligação de confirmação. */
  async pedirConfirmacao(u) {
    const estado = await this.enviarConfirmacao(u.id);
    if (estado === 'sem-email') throw regra('A sua conta não tem email. Peça à direcção da escola que o junte.');
    if (estado === 'indisponivel') throw ERRO_SEM_ENVIO();
    if (estado === 'limite') throw new ErroAplicacao('Já enviámos várias ligações na última hora. Veja a sua caixa de correio (e o spam) ou tente mais tarde.', 429, 'LIMITE');
    return { estado };
  }

  /** Página pública «Confirmar o email»: a ligação recebida por email. */
  async confirmar(codigo) {
    const r = await this.#transaccaoComEventos(async (c, eventos) => {
      const l = (await c.query(
        `SELECT l.id, l.utilizador_id, l.email FROM ligacoes_email l
          WHERE l.resumo = $1 AND l.tipo = 'confirmar' AND l.usada_em IS NULL AND l.expira_em > now() FOR UPDATE`, [resumir(codigo)])).rows[0];
      if (!l) return null;
      // O email da conta tem de ser ainda o mesmo para que a ligação foi enviada
      const u = (await c.query(
        `UPDATE utilizadores SET email_confirmado_em = now() WHERE id = $1 AND lower(email) = $2
          RETURNING id, escola_id, email`, [l.utilizador_id, l.email])).rows[0];
      await c.query(`UPDATE ligacoes_email SET usada_em = now() WHERE id = $1`, [l.id]);
      if (!u) return null;
      eventos.registar(new DadosAlterados({ id: u.id, escolaId: u.escola_id }, { entidade: 'utilizador', entidadeId: u.id, accao: 'confirmar_email' }));
      return { email: u.email };
    });
    if (!r) throw ERRO_LIGACAO();
    return { confirmado: true, email: r.email };
  }

  /**
   * Página pública «Esqueci a palavra-passe»: envia a ligação só para um email confirmado de uma conta activa.
   * A resposta é sempre a mesma, haja ou não conta com esse email (não revela que emails estão registados).
   */
  async pedirRecuperacao(email) {
    if (!this.disponivel) throw ERRO_SEM_ENVIO();
    const conta = (await this.ligacao.query(
      `SELECT u.id, u.nome, u.email, u.perfil, u.nome_utilizador FROM utilizadores u LEFT JOIN escolas e ON e.id = u.escola_id
        WHERE lower(u.email) = lower($1) AND u.email_confirmado_em IS NOT NULL AND u.estado = 'activo'
          AND (u.escola_id IS NULL OR e.estado = 'activo')`, [email])).rows[0];
    if (conta && await this.#enviadasNaUltimaHora(conta.id, 'recuperar') < MAX_POR_HORA) {
      try {
        const codigo = await this.#novaLigacao(conta, 'recuperar', `${MINUTOS_RECUPERACAO} minutes`);
        // Com o email da conta na ligação, o telemóvel guarda a palavra-passe nova na conta certa
        const m = mensagemRecuperacao({ nome: conta.nome, utilizador: utilizadorDaEquipa(conta), ligacao: this.#endereco('repor-palavra-passe', codigo, conta.email), minutos: MINUTOS_RECUPERACAO });
        await this.email.enviar({ para: conta.email, ...m });
      } catch (erro) {
        this.registo.error(`[email] recuperação não enviada: ${erro.message}`);
      }
    }
    return { enviado: true };
  }

  /** Página pública «Escolher a palavra-passe nova»: a ligação de recuperação e a palavra-passe escolhida. */
  async repor(codigo, palavraPasse) {
    const hash = await this.credenciais.gerarHash(palavraPasse);
    const ok = await this.#transaccaoComEventos(async (c, eventos) => {
      const l = (await c.query(
        `SELECT l.id, l.utilizador_id, l.email FROM ligacoes_email l
          WHERE l.resumo = $1 AND l.tipo = 'recuperar' AND l.usada_em IS NULL AND l.expira_em > now() FOR UPDATE`, [resumir(codigo)])).rows[0];
      if (!l) return false;
      await c.query(`UPDATE ligacoes_email SET usada_em = now() WHERE id = $1`, [l.id]);
      // A palavra-passe passa a ser escolhida pela pessoa («Própria» na lista do director). O gatilho da
      // migração 019 aumenta sessao_versao: as sessões abertas noutros aparelhos terminam.
      const u = (await c.query(
        `UPDATE utilizadores SET palavra_passe_hash = $3, trocar_palavra_passe = false, senha_gerida = false
          WHERE id = $1 AND lower(email) = $2 AND email_confirmado_em IS NOT NULL AND estado = 'activo'
          RETURNING id, escola_id`, [l.utilizador_id, l.email, hash])).rows[0];
      if (!u) return false;
      eventos.registar(new DadosAlterados({ id: u.id, escolaId: u.escola_id }, { entidade: 'utilizador', entidadeId: u.id, accao: 'recuperar_palavra_passe_email' }));
      return true;
    });
    if (!ok) throw ERRO_LIGACAO();
    return { reposta: true };
  }
}
