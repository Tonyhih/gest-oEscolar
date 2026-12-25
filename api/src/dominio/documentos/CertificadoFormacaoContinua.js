import { mediaArredondada } from '../avaliacao/MediasCertificado.js';
import { CAMPOS_ALUNO } from './Certificado.js';

/**
 * Certificado de um curso de formação contínua (DE 479/18, págs. 5025–5026; decisão 5 de 22/12/2026: a
 * Agregação Pedagógica, c048, recebe-o, com horas e módulos). O PJschool não tem turmas nem notas destes cursos:
 * a secretaria escreve os módulos, a modalidade e a classificação de cada um ao emitir. A média final é a média
 * das classificações dos módulos, arredondada à unidade, como nos outros certificados.
 *
 * Responsabilidade única: só verifica e calcula; sem SQL nem HTTP.
 */
export class CertificadoFormacaoContinua {
  static CICLO = 'formacao_continua';

  /**
   * @param {object} p
   * @param {object} p.aluno
   * @param {{ curso: string, dataConclusao: string, horas: number, creditos?: number, modulos: {nome: string,
   *   modalidade?: string, classificacao: number}[], coordenador?: string, formador?: string, certidaoFormador?: string,
   *   accaoFormativa?: string }|null} [p.formacao]  o que a secretaria escreveu (sem nada, a prévia diz o que falta)
   */
  static previa({ aluno, formacao = null }) {
    const emFalta = [];
    const modulos = (formacao?.modulos ?? []).map((m) => ({
      nome: m.nome, modalidade: m.modalidade || 'Presencial', classificacao: m.classificacao ?? null,
    }));
    if (!formacao) emFalta.push('módulos e classificações da formação (escreva-os no formulário)');
    else {
      if (!modulos.length) emFalta.push('módulos da formação');
      const sem = modulos.filter((m) => m.classificacao === null).map((m) => m.nome);
      if (sem.length) emFalta.push(`classificações de ${sem.join(', ')}`);
    }
    const completas = modulos.length > 0 && modulos.every((m) => m.classificacao !== null);
    const mediaGeral = completas ? mediaArredondada(modulos.map((m) => m.classificacao)) : null;
    const dadosEmFalta = Object.entries(CAMPOS_ALUNO).filter(([k]) => !aluno[k]).map(([, v]) => v);

    return {
      ciclo: CertificadoFormacaoContinua.CICLO, aluno, classes: [], componentes: null, disciplinas: [], tecnico: null,
      curso: formacao?.curso ? { nome: formacao.curso, ramo: null } : null,
      formacao: formacao ? {
        curso: formacao.curso, dataConclusao: formacao.dataConclusao, horas: formacao.horas, creditos: formacao.creditos ?? null,
        modulos, coordenador: formacao.coordenador ?? null, formador: formacao.formador ?? null,
        certidaoFormador: formacao.certidaoFormador ?? null, accaoFormativa: formacao.accaoFormativa ?? null,
      } : null,
      mediaGeral, anoConclusao: formacao?.dataConclusao ?? null,
      emFalta, dadosEmFalta, completo: emFalta.length === 0 && dadosEmFalta.length === 0,
    };
  }
}
