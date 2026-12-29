import { createHmac } from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { criarRotas } from './routes/index.js';
import { ErroAplicacao, tratarErros } from './middleware/erros.js';
import { configurarEmail } from './infra/email/index.js';
import { configurarFacturacao } from './infra/facturacao/index.js';
import { criarDespertador } from './aplicacao/facturacao/index.js';
import { guardarCorpoDoAviso } from './middleware/avisoPJFacturacao.js';

/**
 * Cria a aplicação Express sem a pôr à escuta (para os testes com Supertest).
 * @param {{ bd: { query: Function, transaccao: Function }, config: object }} dependencias
 */
export function criarApp({ bd, config }) {
  const app = express();
  // Emails da confirmação e da recuperação: Resend com a chave; sem ela, caixa em memória fora de produção
  configurarEmail({ chave: config.email?.chave, remetente: config.email?.remetente, producao: config.producao,
    urlApp: config.urlApp ?? config.corsOrigens?.[0],
    mostrarNaConsola: !config.producao && process.env.NODE_ENV !== 'test' && !process.env.VITEST });
  // A PJ Facturação: null sem as variáveis PJF_*. Só trabalha depois de iniciar() (servidor.js)
  configurarFacturacao(config.facturacao);
  app.locals.facturacao = criarDespertador(bd);
  if (config.producao) app.set('trust proxy', 1); // o Render está atrás de um proxy (IP real para o limite de login)

  app.disable('x-powered-by');
  app.use(helmet({
    // A API só devolve JSON e PDFs: nunca pode aparecer dentro de uma moldura (etapa 14)
    frameguard: { action: 'deny' },
    contentSecurityPolicy: { directives: { 'frame-ancestors': ["'none'"] } },
  }));
  app.use(cors({
    // Lista branca de origens; pedidos sem Origin (curl, Supertest) passam, porque o CORS só protege browsers
    origin: (origem, cb) => cb(null, !origem || config.corsOrigens.includes(origem)),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
  }));
  // JSON até 100 KB. Aceitam mais só o pedido de redefinição da palavra-passe do director, que leva o pedido assinado
  // (PDF ou fotografia até 800 KB, em base64), e o horário, que leva as aulas de todas as turmas do ano
  const jsonPequeno = express.json({ limit: '100kb', verify: guardarCorpoDoAviso });
  const jsonComAnexo = express.json({ limit: '1200kb' });
  const ROTA_COM_ANEXO = /^\/api\/v1\/(plataforma\/escolas\/[^/]+\/director\/palavra-passe|horario)\/?$/;
  app.use((req, res, next) => (ROTA_COM_ANEXO.test(req.path) ? jsonComAnexo : jsonPequeno)(req, res, next));
  // Chave dos códigos de activação e de recuperação (HMAC), derivada do segredo da API
  const chaveCodigos = createHmac('sha256', config.jwt.segredo).update('pjschool:codigos-acesso').digest();
  // Cada pedido tem a sua ligação à base de dados, sem escola até a autenticação dizer qual é
  // (ContextoEscola, docs/08-arquitectura-alvo.md). É devolvida quando a resposta termina, depois das
  // últimas gravações (a idempotência guarda o estado das respostas sem JSON no evento «finish»).
  app.use((req, res, next) => {
    const ligacao = bd.ligacao();
    req.bd = ligacao;
    req.chaveCodigos = chaveCodigos;
    let devolvida = false;
    const devolver = () => {
      if (devolvida) return;
      devolvida = true;
      setImmediate(() => ligacao.libertar().catch(() => {}));
    };
    res.on('finish', devolver);
    res.on('close', devolver);
    next();
  });

  app.use('/api/v1', criarRotas(config));
  app.use((req, res, next) => next(new ErroAplicacao('Rota não encontrada.', 404)));
  app.use(tratarErros);
  return app;
}
