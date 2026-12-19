// Acesso dos encarregados ao portal: ligação de activação, mensagem de WhatsApp e estados.
import { data as fData } from '@/util/formatar.js';

/** Endereço do PJschool (o mesmo onde a escola está a trabalhar). */
export const enderecoBase = () => `${window.location.origin}${window.location.pathname}`;

/** Ligação que o QR e o WhatsApp abrem: a página «Activar conta» com o código já escrito. */
export const ligacaoActivacao = (codigo) => `${enderecoBase()}#/activar?codigo=${encodeURIComponent(codigo)}`;

const educandosTexto = (alunos) => {
  const nomes = alunos.map((a) => a.nome);
  return nomes.length <= 1 ? (nomes[0] ?? 'o seu educando') : `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}`;
};

/** Mensagem pronta a enviar ao encarregado (WhatsApp ou copiar). */
export function mensagemAcesso(f) {
  const primeiro = f.encarregado.nome.split(/\s+/)[0];
  return [
    `Olá, ${primeiro}. A ${f.escola.nome} criou o seu acesso ao portal PJschool para acompanhar ${educandosTexto(f.alunos)}.`,
    '',
    `1. Abra: ${ligacaoActivacao(f.codigo)}`,
    `2. Escreva o seu número de telemóvel e o código ${f.codigo}`,
    '3. Escolha a sua palavra-passe.',
    '',
    `O código vale até ${fData(f.expiraEm)} e só pode ser usado uma vez.`,
  ].join('\n');
}

/** Abre o WhatsApp (aplicação ou web) com a mensagem para o número do encarregado. */
export const ligacaoWhatsApp = (telefoneNormalizado, mensagem) =>
  `https://wa.me/${telefoneNormalizado}?text=${encodeURIComponent(mensagem)}`;

/** Estado do acesso de um encarregado, como aparece nas fichas e na turma. */
export const ESTADOS_ACESSO = {
  activo: { texto: 'acesso activo', classe: 'text-bg-success' },
  codigo: { texto: 'código entregue', classe: 'text-bg-warning' },
  sem_acesso: { texto: 'sem acesso', classe: 'text-bg-light border' },
};

/** Número legível: 244923456789 → +244 923 456 789. */
export function telefoneLegivel(normalizado) {
  const d = String(normalizado ?? '');
  const m = d.match(/^244(\d{3})(\d{3})(\d{3})$/);
  return m ? `+244 ${m[1]} ${m[2]} ${m[3]}` : d ? `+${d}` : '';
}

// ---------------------------------------------------------------- Alunos
/** Ligação do QR do aluno: «Activar a minha conta» com o n.º de processo e o código já escritos. */
export const ligacaoActivacaoAluno = (codigo, numeroProcesso) =>
  `${enderecoBase()}#/activar?quem=aluno&processo=${encodeURIComponent(numeroProcesso)}&codigo=${encodeURIComponent(codigo)}`;

/** Mensagem pronta a enviar ao aluno (WhatsApp ou copiar), tratada por «tu». */
export function mensagemAcessoAluno(f) {
  const primeiro = f.aluno.nome.split(/\s+/)[0];
  return [
    `Olá, ${primeiro}. A ${f.escola.nome} criou o teu acesso ao portal PJschool: notas, faltas, provas e boletim.`,
    '',
    `1. Abre: ${ligacaoActivacaoAluno(f.codigo, f.aluno.numeroProcesso)}`,
    `2. Confirma o teu n.º de processo (${f.aluno.numeroProcesso}) e o código ${f.codigo}`,
    '3. Escolhe a tua palavra-passe.',
    '',
    `Depois entras sempre com o n.º de processo. O código vale até ${fData(f.expiraEm)} e só pode ser usado uma vez.`,
  ].join('\n');
}
