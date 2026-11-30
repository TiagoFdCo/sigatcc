    import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';

    import { Login } from './paginas/Login';
    import { Convites } from './paginas/Convites';
    import { ResponderConvite } from './paginas/ResponderConvite';
    import { Solicitacoes } from './paginas/Solicitacoes';
    import { Auditoria } from './paginas/Auditoria';
    import { NaoEncontrada } from './paginas/NaoEncontrada';
    import AvaliacaoBanca from './paginas/AvaliacaoBanca';

    export function App() {
      return (
        <BrowserRouter>
          <Routes>
            {/* Redirecionamento padrão e Autenticação */}
            <Route path="/" element={<Navigate to="/login" replace />} />
            <Route path="/login" element={<Login />} />

            {/* Convites e Solicitações */}
            <Route path="/convites" element={<Convites />} />
            <Route path="/convites/responder" element={<ResponderConvite />} />
            <Route path="/solicitacoes" element={<Solicitacoes />} />

            {/* Avaliação de Banca (Tarefa 6.4 / 7.2) */}
            <Route path="/bancas/avaliacao" element={<AvaliacaoBanca />} />

            {/* Auditoria */}
            <Route path="/auditoria" element={<Auditoria />} />

            {/* 404 */}
            <Route path="*" element={<NaoEncontrada />} />
          </Routes>
        </BrowserRouter>
      );
    }
