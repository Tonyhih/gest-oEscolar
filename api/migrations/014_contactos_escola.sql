-- Contactos da escola e instruções de pagamento, mostrados no portal do encarregado e do aluno.
ALTER TABLE escolas ADD COLUMN telefone text CHECK (telefone IS NULL OR length(telefone) BETWEEN 6 AND 40);
ALTER TABLE escolas ADD COLUMN email_contacto text CHECK (email_contacto IS NULL OR length(email_contacto) BETWEEN 5 AND 200);
ALTER TABLE escolas ADD COLUMN morada text CHECK (morada IS NULL OR length(morada) BETWEEN 3 AND 200);
ALTER TABLE escolas ADD COLUMN horario_atendimento text CHECK (horario_atendimento IS NULL OR length(horario_atendimento) BETWEEN 3 AND 120);
ALTER TABLE escolas ADD COLUMN instrucoes_pagamento text CHECK (instrucoes_pagamento IS NULL OR length(instrucoes_pagamento) BETWEEN 3 AND 500);
