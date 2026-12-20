// Acesso dos encarregados e dos alunos ao portal: ligação de entrada, mensagem de WhatsApp e estados.
// A conta fica activa quando a escola gera as credenciais: o telemóvel (ou o n.º de processo) e um código,
// que é a palavra-passe provisória. No primeiro acesso, a pessoa escolhe a sua palavra-passe.

/** Endereço do PJschool (o mesmo onde a escola está a trabalhar). */
export const enderecoBase = () => `${window.location.origin}${window.location.pathname}`;

/** Ligação que o QR e o WhatsApp abrem: o ecrã de entrada, na opção certa e com o utilizador já escrito. */
export const ligacaoEntrada = (perfil, identificador) =>
  `${enderecoBase()}#/entrar?perfil=${perfil}&u=${encodeURIComponent(identificador)}`;

const educandosTexto = (alunos) => {
  const nomes = alunos.map((a) => a.nome);
  return nomes.length <= 1 ? (nomes[0] ?? 'o seu educando') : `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}`;
};

/** Mensagem pronta a enviar ao encarregado (WhatsApp ou copiar). */
export function mensagemAcesso(f) {
  const primeiro = f.encarregado.nome.split(/\s+/)[0];
  return [
    `Olá, ${primeiro}. A ${f.escola.nome} criou o seu acesso ao portal PJschool para acompanhar ${educandosTexto(f.alunos)}. A conta já está activa.`,
    '',
    `1. Abra: ${ligacaoEntrada('encarregado', telefoneLegivel(f.encarregado.telefoneNormalizado))}`,
    `2. Entre com o seu número de telemóvel e a palavra-passe ${f.codigo}`,
    '3. Escolha a sua palavra-passe nova.',
  ].join('\n');
}

/** Abre o WhatsApp (aplicação ou web) com a mensagem para o número do encarregado. */
export const ligacaoWhatsApp = (telefoneNormalizado, mensagem) =>
  `https://wa.me/${telefoneNormalizado}?text=${encodeURIComponent(mensagem)}`;

/** Estado do acesso de um encarregado, como aparece nas fichas e na turma. */
export const ESTADOS_ACESSO = {
  activo: { texto: 'acesso activo', classe: 'text-bg-success' },
  codigo: { texto: 'activo, ainda não entrou', classe: 'text-bg-warning' },
  sem_acesso: { texto: 'sem acesso', classe: 'text-bg-light border' },
};

/** Número legível: 244923456789 → +244 923 456 789. */
export function telefoneLegivel(normalizado) {
  const d = String(normalizado ?? '');
  const m = d.match(/^244(\d{3})(\d{3})(\d{3})$/);
  return m ? `+244 ${m[1]} ${m[2]} ${m[3]}` : d ? `+${d}` : '';
}

// ---------------------------------------------------------------- Alunos

/** Mensagem pronta a enviar ao aluno (WhatsApp ou copiar), tratada por «tu». */
export function mensagemAcessoAluno(f) {
  const primeiro = f.aluno.nome.split(/\s+/)[0];
  return [
    `Olá, ${primeiro}. A ${f.escola.nome} criou o teu acesso ao portal PJschool: notas, faltas, provas e boletim. A conta já está activa.`,
    '',
    `1. Abre: ${ligacaoEntrada('aluno', f.aluno.numeroProcesso)}`,
    `2. Entra com o teu n.º de processo (${f.aluno.numeroProcesso}) e a palavra-passe ${f.codigo}`,
    '3. Escolhe a tua palavra-passe nova.',
    '',
    'Depois entras sempre com o n.º de processo e a palavra-passe que escolheste.',
  ].join('\n');
}
