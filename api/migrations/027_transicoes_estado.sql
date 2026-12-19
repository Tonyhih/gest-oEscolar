-- Fase 4 (docs/08-arquitectura-alvo.md): as transições de estado das matrículas, cobranças e pagamentos
-- também guardadas na base de dados.
--
-- As regras estão no domínio (padrão State: src/dominio/matriculas/EstadoMatricula.js,
-- src/dominio/financas/EstadoCobranca.js e EstadoPagamento.js). Estes gatilhos são a defesa em
-- profundidade: um UPDATE fora dos casos de uso (um script, uma correcção à mão, um erro futuro) não
-- consegue gravar uma transição que o domínio não permite. Mudar para o mesmo estado é sempre permitido.
--
--   matrícula   activa → anulada | desistente | concluida | transferida   (as outras são finais)
--   cobrança    pendente → paga | anulada;  paga → pendente (pagamento anulado);  anulada é final
--   pagamento   valido → anulado;  anulado é final

CREATE FUNCTION recusar_transicao(entidade text, de text, para text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Transição de estado inválida (%): % → %', entidade, de, para
    USING ERRCODE = 'check_violation', HINT = 'As mudanças de estado fazem-se pelos casos de uso da API.';
END $$;

CREATE FUNCTION guardar_estado_matricula() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.estado IS DISTINCT FROM OLD.estado AND OLD.estado <> 'activa' THEN
    PERFORM recusar_transicao('matrícula', OLD.estado, NEW.estado);
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION guardar_estado_cobranca() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.estado IS DISTINCT FROM OLD.estado AND NOT (
       (OLD.estado = 'pendente' AND NEW.estado IN ('paga', 'anulada'))
    OR (OLD.estado = 'paga' AND NEW.estado = 'pendente')) THEN
    PERFORM recusar_transicao('cobrança', OLD.estado, NEW.estado);
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION guardar_estado_pagamento() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.estado IS DISTINCT FROM OLD.estado AND NOT (OLD.estado = 'valido' AND NEW.estado = 'anulado') THEN
    PERFORM recusar_transicao('pagamento', OLD.estado, NEW.estado);
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER matriculas_guardar_estado BEFORE UPDATE OF estado ON matriculas
  FOR EACH ROW EXECUTE FUNCTION guardar_estado_matricula();
CREATE TRIGGER cobrancas_guardar_estado BEFORE UPDATE OF estado ON cobrancas
  FOR EACH ROW EXECUTE FUNCTION guardar_estado_cobranca();
CREATE TRIGGER pagamentos_guardar_estado BEFORE UPDATE OF estado ON pagamentos
  FOR EACH ROW EXECUTE FUNCTION guardar_estado_pagamento();
