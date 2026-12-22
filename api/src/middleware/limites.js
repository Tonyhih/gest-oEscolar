import { createHash } from 'node:crypto';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { ErroAplicacao } from './erros.js';
import { registarEvento } from '../util/eventosSeguranca.js';
import { ETAPAS, naEtapa } from './cadeia.js';

/** RF05: no máximo `limite` tentativas falhadas de login por IP em 15 minutos. */
export const limitarLogin = (limite) => naEtapa(ETAPAS.ENTRADA_PUBLICA,
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: limite,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => {
      registarEvento(req, 'limite_ip_entrada');
      res.status(429).json({ mensagem: 'Demasiadas tentativas. Tente novamente dentro de 15 minutos.', codigo: 'LIMITE' });
    },
  }));

/** Pedidos de acesso ao portal (públicos): no máximo `limite` por IP numa hora, com ou sem êxito. */
export const limitarPedidos = (limite) => naEtapa(ETAPAS.ENTRADA_PUBLICA,
  rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: limite,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => {
      registarEvento(req, 'limite_ip_pedidos');
      res.status(429).json({ mensagem: 'Demasiados pedidos. Tente novamente mais tarde.', codigo: 'LIMITE' });
    },
  }));

// ---------------------------------------------------------------------------------------------------
// Revisão de segurança, etapa 12: limite geral e limite das rotas caras (PDF, importação).

const resumo = (s) => createHash('sha256').update(s).digest('hex').slice(0, 32);

/**
 * Limite geral de pedidos: conta por sessão (o token, resumido) quando há login e por IP quando não há.
 * Por IP para todos bloquearia escolas inteiras que saem para a Internet pelo mesmo endereço.
 * A verificação de saúde do Render (/saude) não conta.
 */
export const limitarGeral = ({ limite, janelaMs }) => naEtapa(ETAPAS.LIMITE_GERAL,
  rateLimit({
    windowMs: janelaMs,
    limit: limite,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: (req) => req.path === '/saude',
    keyGenerator: (req) => {
      const [tipo, token] = (req.get('authorization') ?? '').split(' ');
      // ipKeyGenerator junta os endereços IPv6 da mesma rede (/56): mudar de endereço dentro dela não reinicia a contagem
      return tipo === 'Bearer' && token ? `sessao:${resumo(token)}` : `ip:${ipKeyGenerator(req.ip)}`;
    },
    handler: (req, res) => {
      registarEvento(req, 'limite_geral');
      res.status(429).json({ mensagem: 'Demasiados pedidos. Espere alguns minutos e tente de novo.', codigo: 'LIMITE' });
    },
  }));

/**
 * Rotas caras (gerar PDF, importar listas): no máximo `limite` por utilizador em `janelaMs`, com todas as
 * sessões do utilizador somadas. Vai depois da autenticação. Com `soFicheiro`, só conta quando se pede
 * um ficheiro (?formato=pdf ou csv): a mesma rota em JSON é a navegação normal.
 */
export function limitarCaros({ limite, janelaMs }) {
  const contagens = new Map(); // utilizador → { inicio, n }
  const contar = (chave) => {
    const agora = Date.now();
    let c = contagens.get(chave);
    if (!c || agora - c.inicio >= janelaMs) {
      c = { inicio: agora, n: 0 };
      contagens.set(chave, c);
      // Limpeza das janelas que já terminaram
      if (contagens.size > 5000) for (const [k, v] of contagens) if (agora - v.inicio >= janelaMs) contagens.delete(k);
    }
    c.n += 1;
    return c.n <= limite;
  };
  const middleware = ({ soFicheiro = false } = {}) => naEtapa(ETAPAS.LIMITE_UTILIZADOR, (req, res, next) => {
    const formato = typeof req.query.formato === 'string' ? req.query.formato : 'json';
    if (soFicheiro && formato === 'json') return next();
    if (contar(req.utilizador.id)) return next();
    throw new ErroAplicacao('Demasiados documentos pedidos em pouco tempo. Espere alguns minutos e tente de novo.',
      429, 'LIMITE_DOCUMENTOS');
  });
  return { caro: middleware(), caroSeFicheiro: middleware({ soFicheiro: true }) };
}
