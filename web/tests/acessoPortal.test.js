import { describe, expect, it } from 'vitest';
import { ligacaoActivacao, ligacaoWhatsApp, mensagemAcesso, telefoneLegivel } from '@/util/acessoPortal.js';
import { sistemaDoAparelho } from '@/composables/useInstalar.js';

const folha = {
  codigo: 'ABCD-2345',
  expiraEm: '2027-01-14T10:00:00Z',
  encarregado: { nome: 'Rosa Maria Paulo', telefoneNormalizado: '244923456789' },
  alunos: [{ nome: 'Ana Paulo' }, { nome: 'Bruno Paulo' }],
  escola: { nome: 'Escola Primária n.º 101' },
};

describe('acesso do encarregado ao portal', () => {
  it('a ligação de activação leva o código na página «Activar»', () => {
    expect(ligacaoActivacao('ABCD-2345')).toMatch(/#\/activar\?codigo=ABCD-2345$/);
  });

  it('a mensagem trata pelo primeiro nome e junta os educandos', () => {
    const m = mensagemAcesso(folha);
    expect(m).toMatch(/^Olá, Rosa\./);
    expect(m).toContain('Ana Paulo e Bruno Paulo');
    expect(m).toContain('o código ABCD-2345');
    expect(m).toContain('14/01/2027');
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
