import { rateLimit } from 'express-rate-limit';
import { registarEvento } from '../util/eventosSeguranca.js';

/** RF05: no máximo `limite` tentativas falhadas de login por IP em 15 minutos. */
export const limitarLogin = (limite) =>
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
  });

/** Pedidos de acesso ao portal (públicos): no máximo `limite` por IP numa hora, com ou sem êxito. */
export const limitarPedidos = (limite) =>
  rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: limite,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => {
      registarEvento(req, 'limite_ip_pedidos');
      res.status(429).json({ mensagem: 'Demasiados pedidos. Tente novamente mais tarde.', codigo: 'LIMITE' });
    },
  });
