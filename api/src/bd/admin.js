import { gerarHash, gerarPalavraPasseProvisoria } from '../infra/seguranca/credenciais.js';

/**
 * Cria o administrador da plataforma (o primeiro utilizador em produção, onde não há seed).
 * A palavra-passe é gerada e fica nos Logs: deve ser mudada no perfil logo na primeira entrada.
 * @returns {{ email: string, palavraPasse: string }}
 */
export async function criarAdministrador(cliente, { nome, email }) {
  const existe = await cliente.query('SELECT 1 FROM utilizadores WHERE lower(email) = lower($1)', [email]);
  if (existe.rows.length) throw new Error(`Já existe um utilizador com o email ${email}.`);
  const palavraPasse = gerarPalavraPasseProvisoria();
  await cliente.query(
    `INSERT INTO utilizadores (nome, email, perfil, palavra_passe_hash, trocar_palavra_passe)
     VALUES ($1, $2, 'admin_plataforma', $3, true)`, [nome, email.toLowerCase(), await gerarHash(palavraPasse)]);
  return { email: email.toLowerCase(), palavraPasse };
}

/**
 * Revisão de segurança, etapa 20: quantos administradores da plataforma (activos) ainda têm a palavra-passe
 * gerada, a que foi escrita nos Logs do Render no primeiro arranque. Enquanto não for trocada, quem vir
 * os Logs consegue entrar como administrador.
 */
export async function administradoresPorTrocar(cliente) {
  const { rows } = await cliente.query(`SELECT count(*)::int AS n FROM utilizadores
    WHERE perfil = 'admin_plataforma' AND estado = 'activo' AND (trocar_palavra_passe OR senha_gerida)`);
  return rows[0].n;
}
