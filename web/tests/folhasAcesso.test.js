import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import AcessosTurma from '@/components/AcessosTurma.vue';
import CartaoAcesso from '@/components/CartaoAcesso.vue';
import CartaoAcessoAluno from '@/components/CartaoAcessoAluno.vue';
import FolhasAcesso from '@/components/FolhasAcesso.vue';
import { turmas } from '@/api/recursos/turmas.js';

// As palavras-passe das folhas de acesso ao portal só estão na página enquanto se imprime: quando a impressão acaba
// (ou é cancelada, que dá o mesmo aviso do browser) saem do HTML, e imprimir de novo traz a folha completa.

const escola = { nome: 'Escola de Teste' };
const doEncarregado = (n, codigo = `ENC-FICT-${n}`) => ({ codigo, escola,
  encarregado: { id: `e${n}`, nome: `Encarregado ${n}`, telefoneNormalizado: `+2449000000${n}` }, alunos: [{ nome: `Aluno ${n}`, turma: '7.ª A' }] });
const doAluno = (n, codigo = `ALU-FICT-${n}`) => ({ codigo, escola, aluno: { nome: `Aluno ${n}`, turma: '7.ª A', numeroProcesso: `P-${n}` } });
const semTelemovel = { tipo: 'utilizador', utilizador: 'P-1-01', palavraPasse: 'UTI-FICT-1', nova: false, codigo: null, escola,
  encarregado: { id: 'e1', nome: 'Encarregado 1', telefoneNormalizado: null }, alunos: [{ nome: 'Aluno 1', turma: '7.ª A' }] };

let impressas; // o HTML das folhas no momento de cada window.print()
let montado;
const naPagina = () => document.documentElement.outerHTML;
const acabarImpressao = async () => { window.dispatchEvent(new Event('afterprint')); await flushPromises(); };
const montar = (componente, props) => { montado = mount(componente, { props, attachTo: document.body }); return montado; };

beforeEach(() => {
  impressas = [];
  window.print = () => {
    if (!document.documentElement.classList.contains('a-imprimir-folhas')) throw new Error('A imprimir sem as folhas à vista');
    impressas.push(document.querySelector('body > .folhas-impressao').innerHTML);
  };
});
afterEach(() => { montado?.unmount(); montado = null; document.body.innerHTML = ''; vi.restoreAllMocks(); });

describe('Folhas de acesso: as palavras-passe não ficam na página depois de imprimir', () => {
  it.each([
    ['encarregados', [doEncarregado(1), doEncarregado(2)], ['ENC-FICT-1', 'ENC-FICT-2']],
    ['uma turma de 40 alunos', Array.from({ length: 40 }, (_, i) => doAluno(i + 1)), Array.from({ length: 40 }, (_, i) => `ALU-FICT-${i + 1}`)],
    ['encarregado sem telemóvel', [semTelemovel], ['UTI-FICT-1']],
  ])('%s', async (_, folhas, senhas) => {
    const w = montar(FolhasAcesso);
    await w.vm.imprimir(folhas);
    // Durante a impressão, e até o browser dizer que acabou, as folhas estão completas
    for (const s of senhas) { expect(impressas[0]).toContain(s); expect(naPagina()).toContain(s); }
    expect(impressas[0].match(/class="folha"/g)).toHaveLength(folhas.length);
    expect(impressas[0].match(/data:image\/svg/g) ?? []).toHaveLength(folhas.filter((f) => f.tipo !== 'utilizador').length);

    await acabarImpressao();
    for (const s of senhas) expect(naPagina()).not.toContain(s);
    expect(document.querySelectorAll('.folha')).toHaveLength(0);
    expect(document.documentElement.classList.contains('a-imprimir-folhas')).toBe(false);
  });

  it.each([
    ['do encarregado', CartaoAcesso, doEncarregado(1), 'ENC-FICT-1', 'Imprimir folha com QR'],
    ['do encarregado sem telemóvel', CartaoAcesso, semTelemovel, 'UTI-FICT-1', 'Imprimir folha'],
    ['do aluno', CartaoAcessoAluno, doAluno(1), 'ALU-FICT-1', 'Imprimir folha com QR'],
  ])('cartão %s: quem cancela continua a ver a palavra-passe no cartão e imprime a mesma folha', async (_, cartao, acesso, senha, botao) => {
    const w = montar(cartao, { acesso });
    await flushPromises();
    const imprimir = async (vez) => {
      await w.findAll('button').find((b) => b.text() === botao).trigger('click');
      await vi.waitFor(() => expect(impressas).toHaveLength(vez));
      await acabarImpressao();
    };
    await imprimir(1);
    expect(document.querySelectorAll('.folha')).toHaveLength(0);
    expect(w.get('.cartao-acesso').text()).toContain(senha);
    await imprimir(2);
    expect(impressas[1]).toContain(senha);
    expect(impressas[1]).toBe(impressas[0]);
  });

  it('turma: carregar outra vez no botão pede palavras-passe novas e imprime-as, como antes', async () => {
    vi.spyOn(turmas, 'acessosEncarregados').mockResolvedValue({ alunos: [], totais: { activo: 0, codigo: 0, semAcesso: 1, semEncarregado: 0 } });
    const activar = vi.spyOn(turmas, 'activarAcessosAlunos')
      .mockResolvedValueOnce({ folhas: [doAluno(1, 'ALU-FICT-A')], jaActivos: 0 })
      .mockResolvedValueOnce({ folhas: [doAluno(1, 'ALU-FICT-B')], jaActivos: 0 });
    const w = montar(AcessosTurma, { turma: 't1' });
    await flushPromises();
    const botao = () => w.get('[data-acessos-alunos] button');
    await botao().trigger('click');
    await vi.waitFor(() => expect(impressas).toHaveLength(1));
    await acabarImpressao();
    expect(naPagina()).not.toContain('ALU-FICT-A');
    await botao().trigger('click');
    await vi.waitFor(() => expect(impressas).toHaveLength(2));
    expect(activar).toHaveBeenCalledTimes(2);
    expect(impressas[1]).toContain('ALU-FICT-B');
    await acabarImpressao();
    expect(naPagina()).not.toContain('ALU-FICT-B');
  });
});
