import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import { ProvedorAuth, useAuth } from "./auth/AuthContext";
import { RotaProtegida } from "./auth/RotaProtegida";
import { Layout } from "./componentes/Layout";
import { AcessoExterno } from "./paginas/AcessoExterno";
import { Ajuda } from "./paginas/Ajuda";
import { Areas } from "./paginas/Areas";
import { Auditoria } from "./paginas/Auditoria";
import { AvaliacaoBanca } from "./paginas/AvaliacaoBanca";
import { BancaFormulario } from "./paginas/BancaFormulario";
import { CadastrosPendentes } from "./paginas/CadastrosPendentes";
import { BuscarOrientador } from "./paginas/BuscarOrientador";
import { ConsultaPublica } from "./paginas/ConsultaPublica";
import { Convites } from "./paginas/Convites";
import { DashboardIndicadoresView } from "./paginas/DashboardIndicadoresView";
import { Login } from "./paginas/Login";
import { NaoEncontrada } from "./paginas/NaoEncontrada";
import { Privacidade } from "./paginas/Privacidade";
import { PerfilAluno } from "./paginas/PerfilAluno";
import { PerfilDocente } from "./paginas/PerfilDocente";
import { Pessoas } from "./paginas/Pessoas";
import { RelatorioDefesas } from "./paginas/RelatorioDefesas";
import { ResponderConvite } from "./paginas/ResponderConvite";
import { Solicitacoes } from "./paginas/Solicitacoes";
import { TccDetalhe } from "./paginas/TccDetalhe";
import { TccFormulario } from "./paginas/TccFormulario";
import { TccLista } from "./paginas/TccLista";
import { rotaInicial } from "./util/rotas";

/** Pagina inicial depende do perfil: o aluno abre o proprio perfil (C2a). */
function Inicio() {
  const { usuario } = useAuth();
  return <Navigate to={rotaInicial(usuario?.tipo_usuario)} replace />;
}

/** Mapa de rotas, separado do roteador para o teste montar com MemoryRouter. */
export function Rotas() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      {/* C6: rota publica do link do convite (o membro externo nao tem login) */}
      <Route path="/convites/responder" element={<ResponderConvite />} />
      {/* C16: leitura do TCC pelo membro externo, pelo token do e-mail */}
      <Route path="/acesso-externo/:token" element={<AcessoExterno />} />
      {/* D3b (9.2): consulta publica dos TCCs, sem login */}
      <Route path="/consulta" element={<ConsultaPublica />} />
      {/* FSM-08 (12.5) e SLA §7: ajuda e aviso de privacidade, abertos a todos */}
      <Route path="/ajuda" element={<Ajuda />} />
      <Route path="/privacidade" element={<Privacidade />} />
      <Route element={<RotaProtegida />}>
        <Route element={<Layout />}>
          <Route index element={<Inicio />} />
          <Route path="/meu-perfil" element={<PerfilAluno />} />
          {/* C2b (4.3): perfil de interesse do docente */}
          <Route path="/perfil-docente" element={<PerfilDocente />} />
          <Route path="/tccs" element={<TccLista />} />
          <Route path="/indicadores" element={<DashboardIndicadoresView />} />
          {/* D1 (8.5): relatório de defesas por dia (RBN52) */}
          <Route path="/relatorios/defesas" element={<RelatorioDefesas />} />
          <Route path="/relatorios" element={<Navigate to="/relatorios/defesas" replace />} />
          <Route path="/tccs/novo" element={<TccFormulario />} />
          <Route path="/tccs/:id" element={<TccDetalhe />} />
          <Route path="/tccs/:id/editar" element={<TccFormulario />} />
          <Route path="/tccs/:id/banca/nova" element={<BancaFormulario />} />
          {/* D12 (6.4): avaliação da banca pelo membro titular */}
          <Route path="/bancas/:id/avaliacao" element={<AvaliacaoBanca />} />
          <Route path="/orientadores" element={<BuscarOrientador />} />
          <Route path="/solicitacoes" element={<Solicitacoes />} />
          <Route path="/convites" element={<Convites />} />
          <Route path="/auditoria" element={<Auditoria />} />
          {/* 4.4 e 4.5: cadastro de pessoas pelo administrador */}
          <Route path="/pessoas" element={<Pessoas />} />
          <Route path="/areas" element={<Areas />} />
          {/* C2a (RBN61): fila de cadastros de aluno do Professor de TCC */}
          <Route path="/cadastros-pendentes" element={<CadastrosPendentes />} />
          <Route path="*" element={<NaoEncontrada />} />
        </Route>
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <ProvedorAuth>
      <BrowserRouter>
        <Rotas />
      </BrowserRouter>
    </ProvedorAuth>
  );
}
