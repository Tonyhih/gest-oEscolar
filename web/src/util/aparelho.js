// «Este aparelho»: o browser, o sistema e o que funciona neste telemóvel ou computador, para o suporte perceber um
// problema num aparelho antigo (página «Disponível sem internet») e para a estatística anónima de browsers.
// Nada disto identifica a pessoa: só o nome e a versão principal do browser e do sistema.
import { temGapFlex } from '@/util/gapFlex.js';
import { polyfillsCarregados } from '@/util/compatibilidade.js';

const versao = (texto, re) => { const m = re.exec(texto); return m ? m[1].replace(/_/g, '.') : ''; };
const principal = (v) => (v ? String(v).split('.')[0] : '');

/**
 * O browser e o sistema, a partir do user agent. Devolve { browser, versao, sistema, versaoSistema, movel },
 * só com a versão principal (ex.: «Chrome», «109», «Android», «8»).
 */
export function identificarBrowser(ua = '') {
  let browser = 'Outro';
  let v = '';
  // A ordem conta: o Edge, o Samsung Internet e o Opera dizem também «Chrome»; o Chrome no iPhone diz «Safari»
  if (/EdgA?\/|Edg\//.test(ua)) { browser = 'Edge'; v = versao(ua, /EdgA?\/(\d+)/); }
  else if (/SamsungBrowser\//.test(ua)) { browser = 'Samsung Internet'; v = versao(ua, /SamsungBrowser\/(\d+)/); }
  else if (/OPR\/|Opera/.test(ua)) { browser = 'Opera'; v = versao(ua, /(?:OPR|Version)\/(\d+)/); }
  else if (/CriOS\//.test(ua)) { browser = 'Chrome'; v = versao(ua, /CriOS\/(\d+)/); }
  else if (/FxiOS\//.test(ua)) { browser = 'Firefox'; v = versao(ua, /FxiOS\/(\d+)/); }
  else if (/Firefox\//.test(ua)) { browser = 'Firefox'; v = versao(ua, /Firefox\/(\d+)/); }
  else if (/Chrome\//.test(ua)) { browser = 'Chrome'; v = versao(ua, /Chrome\/(\d+)/); }
  else if (/Safari\//.test(ua) && /Version\//.test(ua)) { browser = 'Safari'; v = versao(ua, /Version\/(\d+(?:\.\d+)?)/); }

  let sistema = 'Outro';
  let vs = '';
  if (/Android/.test(ua)) { sistema = 'Android'; vs = versao(ua, /Android (\d+)/); }
  else if (/iPhone|iPad|iPod/.test(ua)) { sistema = 'iOS'; vs = versao(ua, /OS (\d+)_/); }
  else if (/Windows NT/.test(ua)) { sistema = 'Windows'; }
  else if (/Mac OS X/.test(ua)) { sistema = 'macOS'; }
  else if (/CrOS/.test(ua)) { sistema = 'ChromeOS'; }
  else if (/Linux/.test(ua)) { sistema = 'Linux'; }

  // No Safari a versão principal com a secundária conta (14.0 não tem gap em flex, 14.1 tem)
  const versaoBrowser = browser === 'Safari' ? v : principal(v);
  return { browser, versao: versaoBrowser, sistema, versaoSistema: principal(vs), movel: /Mobi|Android|iPhone|iPad|iPod/.test(ua) };
}

/** O que funciona neste aparelho (para a página «Disponível sem internet»). */
export async function verificarAparelho(w = window) {
  const n = w.navigator ?? {};
  const id = identificarBrowser(n.userAgent ?? '');
  const sw = 'serviceWorker' in n;
  let indexedDB = false;
  try {
    indexedDB = await new Promise((resolver) => {
      const pedido = w.indexedDB?.open('pjschool-teste');
      if (!pedido) return resolver(false);
      pedido.onsuccess = () => { pedido.result.close(); resolver(true); };
      pedido.onerror = () => resolver(false);
      setTimeout(() => resolver(false), 3000);
    });
  } catch (e) { indexedDB = false; }
  return {
    ...id,
    serviceWorker: sw ? (n.serviceWorker.controller ? 'activo' : 'registado') : 'nao',
    indexedDB,
    gapFlex: temGapFlex(w.document),
    polyfills: [...polyfillsCarregados],
    ecra: `${w.screen?.width ?? '?'} × ${w.screen?.height ?? '?'} (densidade ${Math.round((w.devicePixelRatio || 1) * 10) / 10})`,
    instalado: Boolean(w.matchMedia?.('(display-mode: standalone)').matches || n.standalone),
  };
}

/** O texto para copiar e enviar ao suporte. */
export function textoAparelho(a) {
  return [
    `Browser: ${a.browser} ${a.versao}`.trim(),
    `Sistema: ${a.sistema} ${a.versaoSistema}`.trim(),
    `Ecrã: ${a.ecra}`,
    `Sem internet (service worker): ${{ activo: 'activo', registado: 'a preparar', nao: 'não suportado' }[a.serviceWorker]}`,
    `Base de dados no aparelho (IndexedDB): ${a.indexedDB ? 'sim' : 'não'}`,
    `Espaço entre elementos (gap em flex): ${a.gapFlex ? 'sim' : 'não, com alternativa'}`,
    `Funções adicionadas (polyfills): ${a.polyfills.length ? a.polyfills.join(', ') : 'nenhuma'}`,
    `Instalado no ecrã inicial: ${a.instalado ? 'sim' : 'não'}`,
  ].join('\n');
}
