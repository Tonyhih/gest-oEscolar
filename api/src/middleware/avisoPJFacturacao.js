import { ErroAplicacao } from './erros.js';
import { ETAPAS, naEtapa } from './cadeia.js';
import { pjFacturacao } from '../infra/facturacao/index.js';

/** Onde a PJ Facturação chama. O corpo guarda-se tal como chegou, porque é o que se assinou. */
export const CAMINHO_DO_AVISO = '/api/v1/facturacao/avisos';

/** Para o express.json. */
export const guardarCorpoDoAviso = (req, _res, bruto) => { if (req.path.replace(/\/$/, '') === CAMINHO_DO_AVISO) req.corpoBruto = bruto; };

/** Só passa um aviso assinado pela PJ Facturação há menos de 5 minutos. */
export const soDaPJFacturacao = naEtapa(ETAPAS.ENTRADA_PUBLICA, (req, res, next) => {
  const pjf = pjFacturacao();
  const [quem, instante, assinatura] = ['PJF-Ligacao', 'PJF-Instante', 'PJF-Assinatura'].map((c) => req.get(c) ?? '');
  if (!pjf || !pjf.avisoConfere({ metodo: req.method, caminho: req.originalUrl, quem, instante, assinatura, corpo: req.corpoBruto ?? Buffer.alloc(0) })) {
    throw new ErroAplicacao('O aviso não é da PJ Facturação.', 401);
  }
  req.ligacaoPJF = quem;
  next();
});
