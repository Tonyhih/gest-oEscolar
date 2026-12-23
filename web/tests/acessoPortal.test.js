import { describe, expect, it } from 'vitest';
import { ligacaoEntrada, ligacaoWhatsApp, mensagemAcesso, mensagemAcessoAluno, telefoneLegivel } from '@/util/acessoPortal.js';
import { sistemaDoAparelho } from '@/composables/useInstalar.js';

const folha = {
  codigo: 'ABCD-2345',
  expiraEm: '2027-01-14T10:00:00Z',
  encarregado: { nome: 'Rosa Maria Paulo', telefoneNormalizado: '244923456789' },
  alunos: [{ nome: 'Ana Paulo' }, { nome: 'Bruno Paulo' }],
  escola: { nome: 'Escola Primária n.º 101' },
};

describe('acesso do encarregado ao portal', () => {
  it('a ligação do QR abre o ecrã de entrada na opção certa, com o utilizador e sem a palavra-passe', () => {
    expect(ligacaoEntrada('encarregado', '+244 923 456 789')).toMatch(/#\/entrar\?perfil=encarregado&u=%2B244%20923%20456%20789$/);
    expect(ligacaoEntrada('aluno', 'LDA-101-0008')).toMatch(/#\/entrar\?perfil=aluno&u=LDA-101-0008$/);
  });

  it('a mensagem trata pelo primeiro nome, junta os educandos e diz que a conta já está activa', () => {
    const m = mensagemAcesso(folha);
    expect(m).toMatch(/^Olá, Rosa\./);
    expect(m).toContain('Ana Paulo e Bruno Paulo');
    expect(m).toContain('A conta já está activa');
    expect(m).toContain('a palavra-passe ABCD-2345');
    expect(m).toContain('#/entrar?perfil=encarregado');
    expect(m).not.toContain('ABCD-2345&');
  });

  it('a mensagem do aluno leva o n.º de processo e a palavra-passe, sem obrigar a trocá-la', () => {
    const m = mensagemAcessoAluno({ codigo: 'WXYZ-6789', aluno: { nome: 'Ana Paulo', numeroProcesso: 'LDA-101-0008' }, escola: folha.escola });
    expect(m).toMatch(/^Olá, Ana\./);
    expect(m).toContain('n.º de processo (LDA-101-0008) e a palavra-passe WXYZ-6789');
    expect(m).toContain('Se quiseres, muda depois a palavra-passe no teu perfil.');
  });

  it('o WhatsApp abre para o número normalizado, com a mensagem codificada', () => {
    const url = ligacaoWhatsApp('244923456789', 'Olá & até já');
    expect(url).toBe('https://wa.me/244923456789?text=Ol%C3%A1%20%26%20at%C3%A9%20j%C3%A1');
  });

  it('mostra o número de Angola em grupos', () => {
    expect(telefoneLegivel('244923456789')).toBe('+244 923 456 789');
    expect(telefoneLegivel('351912345678')).toBe('+351912345678');
    expect(telefoneLegivel(null)).toBe('');
  });

  it('reconhece o sistema do aparelho para os passos de instalação', () => {
    expect(sistemaDoAparelho('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe('ios');
    expect(sistemaDoAparelho('Mozilla/5.0 (Linux; Android 14; SM-A145F)')).toBe('android');
    expect(sistemaDoAparelho('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('computador');
  });
});
