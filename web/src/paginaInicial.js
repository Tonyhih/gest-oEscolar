// Página inicial pública (no index.html, em HTML simples para o Google a ler sem JavaScript).
// Quem chega a https://pjschool.tech/ sem sessão vê essa página; a aplicação (Vue) só carrega quando é precisa:
// uma rota da aplicação no endereço (#/entrar, #/portal…), uma sessão guardada neste aparelho ou a app instalada.
// O script em linha do index.html faz a mesma escolha antes de a página aparecer (classe «app» no <html>),
// para quem tem sessão não ver a página pública piscar.

/** Uma rota da aplicação é um hash «#/qualquer-coisa». «#/» sozinho é a raiz; «#funcionalidades» seria uma âncora. */
export const rotaDaAplicacao = (hash) => typeof hash === 'string' && hash.startsWith('#/') && hash.length > 2;

/**
 * Corre `iniciar` uma só vez: já, se o <html> tem a classe «app», ou quando o endereço passa a ter uma rota da
 * aplicação (o botão «Entrar» da página pública leva a #/entrar).
 */
export function esperarPelaAplicacao(iniciar, janela = globalThis.window) {
  const raiz = janela.document.documentElement;
  let iniciada = false;
  const arrancar = () => {
    if (iniciada) return;
    iniciada = true;
    janela.removeEventListener('hashchange', aoMudar);
    raiz.classList.add('app');
    iniciar();
  };
  function aoMudar() { if (rotaDaAplicacao(janela.location.hash)) arrancar(); }
  if (raiz.classList.contains('app') || rotaDaAplicacao(janela.location.hash)) arrancar();
  else janela.addEventListener('hashchange', aoMudar);
}
