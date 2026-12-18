-- Revisão de segurança, etapa 05: ninguém, nem o director, consegue ler uma palavra-passe.
-- As palavras-passe geradas pelo sistema deixam de ter uma cópia cifrada (era usada na lista em PDF
-- do director). Passam a ser mostradas uma só vez, ao criar a conta ou ao gerar uma nova; se se
-- perder, o director gera outra. Fica só o hash bcrypt, usado no login.
ALTER TABLE utilizadores DROP COLUMN senha_cifrada;
