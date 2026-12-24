/**
 * O browser sabe tapar o que se escreve num campo de texto (-webkit-text-security)? Sabem-no o Safari, o Chrome,
 * o Edge e o Firefox 111 ou mais recente. Nos outros, o PIN tem de ficar num campo do tipo «password».
 */
export function mascaraDisponivel() {
  try { return Boolean(window.CSS?.supports('-webkit-text-security', 'disc')); } catch { return false; }
}
