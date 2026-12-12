import { Link } from "react-router-dom";

import { PaginaPublica } from "../componentes/PaginaPublica";

/** FSM-08 (12.5): ajuda dentro do sistema, em linguagem simples, por perfil. */
export function Ajuda() {
  return (
    <PaginaPublica titulo="Ajuda">
      <p className="texto-suave">
        Um guia rápido do SIGATCC, o sistema de gestão de TCC do NUCOMP. Se a dúvida continuar, procure o Professor de
        TCC do seu curso.
      </p>

      <section className="cartao pilha-pequena" aria-labelledby="ajuda-entrar">
        <h2 id="ajuda-entrar">Como entrar</h2>
        <ul>
          <li>Use o e-mail institucional ou a matrícula e a sua senha.</li>
          <li>Depois de 5 tentativas sem sucesso, a conta fica bloqueada por 15 minutos.</li>
          <li>A sessão termina sozinha depois de 30 minutos sem uso. É só entrar de novo.</li>
          <li>
            Aluno: o acesso só funciona depois que o Professor de TCC confirma o seu cadastro. A senha é definida pela
            administração.
          </li>
        </ul>
      </section>

      <section className="cartao pilha-pequena" aria-labelledby="ajuda-perfis">
        <h2 id="ajuda-perfis">O que cada perfil faz</h2>
        <dl className="lista-dados">
          <div>
            <dt>Aluno</dt>
            <dd>
              Acompanha o próprio TCC, mantém o perfil, busca orientador e envia solicitações de orientação.
            </dd>
          </div>
          <div>
            <dt>Orientador (docente)</dt>
            <dd>
              Cadastra e edita os TCCs que orienta, muda a situação, registra banca e publicação, envia o PDF do trabalho
              e responde solicitações e convites.
            </dd>
          </div>
          <div>
            <dt>Professor de TCC</dt>
            <dd>
              Vê todos os TCCs, confirma ou recusa cadastros de alunos, cadastra membro externo e pode voltar a situação,
              trocar o autor ou inativar um TCC, sempre com justificativa.
            </dd>
          </div>
          <div>
            <dt>Secretaria</dt>
            <dd>Consulta todos os TCCs, o painel de indicadores e os relatórios de defesas.</dd>
          </div>
          <div>
            <dt>Administrador</dt>
            <dd>Cuida dos cadastros de pessoas e da auditoria, e age em contingência quando preciso.</dd>
          </div>
          <div>
            <dt>Membro externo</dt>
            <dd>
              Não tem login. Recebe um link por e-mail para ver o trabalho e avaliar a banca. O link vale até 48 horas
              depois do início da defesa.
            </dd>
          </div>
        </dl>
      </section>

      <section className="cartao pilha-pequena" aria-labelledby="ajuda-problemas">
        <h2 id="ajuda-problemas">Problemas comuns</h2>
        <ul>
          <li>
            <strong>“Cadastro não confirmado”:</strong> o Professor de TCC ainda não confirmou o seu cadastro.
          </li>
          <li>
            <strong>Conta desativada ou credenciais inválidas:</strong> confira o e-mail ou a matrícula. Se a conta foi
            desativada, a administração pode reativá-la.
          </li>
          <li>
            <strong>Não vejo um TCC:</strong> cada perfil vê só o que lhe cabe. O orientador vê os próprios orientandos.
          </li>
          <li>
            <strong>Quero ver trabalhos publicados:</strong> use a <Link to="/consulta">consulta pública</Link>, que não
            exige login.
          </li>
        </ul>
      </section>

      <p className="campo-ajuda">
        Veja também o <Link to="/privacidade">aviso de privacidade</Link>.
      </p>
    </PaginaPublica>
  );
}
