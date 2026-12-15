-- Subdirector(a) pedagógico(a) e subdirector(a) administrativo(a): dois perfis da direcção da escola.
-- As permissões de cada um estão nas rotas (src/routes/index.js) e nos serviços.
ALTER TABLE utilizadores DROP CONSTRAINT utilizadores_perfil_check;
ALTER TABLE utilizadores ADD CONSTRAINT utilizadores_perfil_check
  CHECK (perfil IN ('admin_plataforma', 'director', 'subdirector_pedagogico', 'subdirector_administrativo',
                    'secretaria', 'coordenador', 'professor', 'encarregado', 'aluno'));
