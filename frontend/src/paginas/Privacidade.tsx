import { Link } from "react-router-dom";

import { PaginaPublica } from "../componentes/PaginaPublica";

/** SLA §7 e RNF12: aviso de privacidade, com a transferencia internacional do e-mail. */
export function Privacidade() {
  return (
    <PaginaPublica titulo="Aviso de privacidade">
      <p className="texto-suave">
        Como o SIGATCC trata os dados pessoais de quem usa o sistema, em linguagem simples.
      </p>

      <section className="cartao pilha-pequena" aria-labelledby="priv-dados">
        <h2 id="priv-dados">Quais dados são usados</h2>
        <ul>
          <li>Nome, e-mail, matrícula e CPF de alunos e docentes. O CPF aparece sempre mascarado nas telas.</li>
          <li>Dados do TCC: título, área, orientação, situação, banca, notas e arquivos enviados.</li>
          <li>Registros de acesso e de auditoria: quem fez o quê e quando.</li>
        </ul>
      </section>

      <section className="cartao pilha-pequena" aria-labelledby="priv-uso">
        <h2 id="priv-uso">Para que servem</h2>
        <p>
          Só para a gestão acadêmica dos TCCs do NUCOMP: cadastro, orientação, bancas, avaliação e acompanhamento. Os
          dados não são vendidos nem usados para outra finalidade.
        </p>
      </section>

      <section className="cartao pilha-pequena" aria-labelledby="priv-quem">
        <h2 id="priv-quem">Quem pode ver</h2>
        <ul>
          <li>Cada perfil vê apenas o que a sua função exige. O orientador vê os próprios orientandos.</li>
          <li>
            A <Link to="/consulta">consulta pública</Link> mostra só os TCCs cuja visibilidade foi definida como pública
            (somente metadados ou texto completo). TCC restrito não aparece.
          </li>
          <li>O membro externo vê apenas o trabalho da banca para a qual foi convidado, pelo link recebido.</li>
        </ul>
      </section>

      <section className="cartao pilha-pequena" aria-labelledby="priv-email">
        <h2 id="priv-email">Envio de e-mails e transferência internacional</h2>
        <p>
          Os e-mails do sistema (convites, avisos e links de acesso) são enviados por um provedor externo, o Resend. Ao
          usar esse serviço, o seu nome e o seu e-mail podem ser tratados em servidores fora do Brasil. O sistema envia
          só o necessário para a mensagem chegar.
        </p>
      </section>

      <section className="cartao pilha-pequena" aria-labelledby="priv-direitos">
        <h2 id="priv-direitos">Seus direitos</h2>
        <p>
          Você pode pedir acesso, correção ou informação sobre os seus dados ao Professor de TCC do seu curso ou à
          administração do sistema. Nenhum registro é apagado sem passar pela auditoria.
        </p>
      </section>

      <p className="campo-ajuda">
        Precisa de ajuda para usar o sistema? Veja a <Link to="/ajuda">página de ajuda</Link>.
      </p>
    </PaginaPublica>
  );
}
