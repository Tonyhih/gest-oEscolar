import { describe, it, expect } from 'vitest';
import { LigacoesEmail } from '../../src/aplicacao/email/LigacoesEmail.js';
import { PublicadorEventos, DadosAlterados } from '../../src/dominio/partilhado/eventos.js';

// Fase 4, F4.2: a confirmação do email e a recuperação da palavra-passe registam o evento na transacção da
// ligação, e o observador recebe-o com o cliente dessa transacção, antes do fim (COMMIT).
function montar({ ligacaoValida = true, contaActual = true } = {}) {
  const passos = [];
  const cliente = {
    async query(sql) {
      if (sql.includes('FROM ligacoes_email l')) return { rows: ligacaoValida ? [{ id: 'l1', utilizador_id: 'u1', email: 'a@b.ao' }] : [] };
      if (sql.startsWith('UPDATE utilizadores') || sql.includes('UPDATE utilizadores')) {
        return { rows: contaActual ? [{ id: 'u1', escola_id: 'e1', email: 'a@b.ao' }] : [] };
      }
      return { rows: [] };
    },
  };
  const ligacao = {
    async transaccao(fn) {
      passos.push('BEGIN');
      const r = await fn(cliente);
      passos.push('COMMIT');
      return r;
    },
  };
  const publicador = new PublicadorEventos();
  publicador.subscrever(DadosAlterados, (evento, { cliente: c }) => {
    passos.push(`evento:${evento.registoAuditoria().accao}:${c === cliente ? 'mesmo-cliente' : 'outro'}:${evento.escolaId}`);
  });
  publicador.fixar();
  const casos = new LigacoesEmail({
    ligacao, urlApp: 'https://exemplo.ao', email: { enviar: async () => {}, disponivel: () => true },
    credenciais: { gerarHash: async () => 'hash', gastarTempo: async () => {} }, publicador, registo: { error() {} },
  });
  return { casos, passos };
}

describe('ligações por email: auditoria pelo observador', () => {
  it('confirmar o email publica o evento na mesma transacção, antes do COMMIT', async () => {
    const { casos, passos } = montar();
    expect(await casos.confirmar('codigo')).toEqual({ confirmado: true, email: 'a@b.ao' });
    expect(passos).toEqual(['BEGIN', 'evento:confirmar_email:mesmo-cliente:e1', 'COMMIT']);
  });

  it('repor a palavra-passe publica o evento na mesma transacção', async () => {
    const { casos, passos } = montar();
    expect(await casos.repor('codigo', 'NovaPalavra#2027')).toEqual({ reposta: true });
    expect(passos).toEqual(['BEGIN', 'evento:recuperar_palavra_passe_email:mesmo-cliente:e1', 'COMMIT']);
  });

  it('ligação inválida não publica nada', async () => {
    const { casos, passos } = montar({ ligacaoValida: false });
    await expect(casos.confirmar('codigo')).rejects.toThrow('Esta ligação já foi usada');
    expect(passos).toEqual(['BEGIN', 'COMMIT']);
  });
});
