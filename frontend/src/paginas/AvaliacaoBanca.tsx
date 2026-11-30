import { useState } from 'react';
import type { FormEvent, ChangeEvent } from 'react';
import { Link, useParams } from 'react-router-dom';

import { Alerta } from '../componentes/Alerta';
import { useCarregar } from '../hooks/useCarregar';
import type { DadosBancaAvaliacao, AvaliacaoMembroPayload } from '../types/avaliacao';
import { buscarDadosBancaAvaliacao, enviarAvaliacaoBanca } from '../api/avaliacao';

interface ErrosFormulario {
  nota?: string;
  parecer?: string;
  presenca?: string;
}

function formatarDataHora(dataIso: string): string {
  const d = new Date(dataIso);
  if (isNaN(d.getTime())) return dataIso;
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatarHora(dataIso: string): string {
  const d = new Date(dataIso);
  if (isNaN(d.getTime())) return dataIso;
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function AvaliacaoBanca() {
  const { id = '' } = useParams<{ id: string }>();

  const {
    dados: banca,
    carregando,
    erro: erroCarregamento,
    setDados: setBanca,
  } = useCarregar<DadosBancaAvaliacao>(() => buscarDadosBancaAvaliacao(id), [id]);

  const [notaTexto, setNotaTexto] = useState<string>('');
  const [parecer, setParecer] = useState<string>('');
  const [presente, setPresente] = useState<boolean>(true);
  const [erros, setErros] = useState<ErrosFormulario>({});
  const [mensagemErroGlobal, setMensagemErroGlobal] = useState<string | null>(null);
  const [enviando, setEnviando] = useState<boolean>(false);
  const [sucessoEnvio, setSucessoEnvio] = useState<boolean>(false);

  // Validação estrita da nota conforme regras da E3
  const validarNota = (valor: string): { numero: number | null; erro: string | null } => {
    const limpo = valor.trim().replace(',', '.');
    if (!limpo) {
      return { numero: null, erro: 'A nota vai de 0 a 10.' };
    }

    // Aceita números com até 2 casas decimais
    const regexValido = /^\d+(\.\d{1,2})?$/;
    if (!regexValido.test(limpo)) {
      // Caso tenha 3 ou mais casas decimais
      if (/^\d+\.\d{3,}$/.test(limpo)) {
        return { numero: null, erro: 'Use até duas casas decimais, como 8,75.' };
      }
      return { numero: null, erro: 'A nota vai de 0 a 10.' };
    }

    const numero = parseFloat(limpo);
    if (isNaN(numero) || numero < 0 || numero > 10) {
      return { numero: null, erro: 'A nota vai de 0 a 10.' };
    }

    return { numero, erro: null };
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!banca) return;

    const novosErros: ErrosFormulario = {};

    // 1. Validação da Nota
    const resultadoNota = validarNota(notaTexto);
    if (resultadoNota.erro) {
      novosErros.nota = resultadoNota.erro;
    }

    // 2. Validação do Parecer (Obrigatório)
    if (!parecer.trim()) {
      novosErros.parecer = 'Escreva o parecer. Ele é obrigatório e vai para a ata da banca.';
    }

    // 3. Validação de Presença
    if (!presente) {
      novosErros.presenca =
        'Só quem esteve na defesa avalia. Se você faltou, avise o Professor de TCC para registrar o suplente.';
    }

    const quantidadeErros = Object.keys(novosErros).length;
    if (quantidadeErros > 0) {
      setErros(novosErros);
      setMensagemErroGlobal(
        `Corrija ${quantidadeErros} campo${quantidadeErros > 1 ? 's' : ''} para enviar. Nada foi salvo.`
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setErros({});
    setMensagemErroGlobal(null);
    setEnviando(true);

    try {
      const payload: AvaliacaoMembroPayload = {
        bancaId: banca.bancaId,
        nota: resultadoNota.numero ?? 0,
        parecer: parecer.trim(),
        presente,
      };

      await enviarAvaliacaoBanca(payload);

      // Atualiza o estado da tela para "Avaliação enviada"
      const agoraIso = new Date().toISOString();
      setBanca((anterior) => {
        if (!anterior) return anterior;
        return {
          ...anterior,
          avaliacaoUsuario: {
            nota: payload.nota,
            parecer: payload.parecer,
            presente: payload.presente,
            enviadaEm: agoraIso,
          },
          titulares: anterior.titulares.map((titular) =>
            titular.isUsuarioAtual
              ? { ...titular, situacao: 'ENVIADA', nota: payload.nota, enviadaEm: agoraIso }
              : titular
          ),
        };
      });

      setSucessoEnvio(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setMensagemErroGlobal('Ocorreu um erro ao enviar sua avaliação. Tente novamente.');
    } finally {
      setEnviando(false);
    }
  };

  if (carregando) {
    return (
      <div className="pilha conteudo-estreito">
        <p className="texto-suave">Carregando dados da avaliação da banca...</p>
      </div>
    );
  }

  if (erroCarregamento || !banca) {
    return (
      <div className="pilha conteudo-estreito">
        <Alerta tom="erro">
          {erroCarregamento ? String(erroCarregamento) : 'Não foi possível carregar os dados desta banca.'}
        </Alerta>
        <Link to="/bancas" className="botao-secundario">
          Voltar para Bancas
        </Link>
      </div>
    );
  }

  // Regras de negócio de data e horários
  const agora = new Date();
  const dataFimDefesa = banca.dataHoraFim
    ? new Date(banca.dataHoraFim)
    : new Date(new Date(banca.dataHoraInicio).getTime() + 2 * 60 * 60 * 1000);
  const antesDaDefesa = agora < dataFimDefesa;

  // Papel e permissões
  const ehSuplente = banca.usuarioPapel === 'SUPLENTE';
  const suplenteSemSubstituicao = ehSuplente && !banca.suplenteSubstituindo;

  // Avaliação já enviada (Modo Somente Leitura)
  const avaliacaoEnviada = Boolean(banca.avaliacaoUsuario);

  // Cálculo da Nota Final (apenas com as 3 avaliações dos titulares enviadas)
  const titularesEnviados = banca.titulares.filter(
    (t) => t.situacao === 'ENVIADA' && typeof t.nota === 'number'
  );
  const todasNotasEnviadas = titularesEnviados.length === 3;
  const notaFinalCalculada = todasNotasEnviadas
    ? (titularesEnviados.reduce((acum, t) => acum + (t.nota ?? 0), 0) / 3).toFixed(2).replace('.', ',')
    : null;

  return (
    <div className="pilha wrap" style={{ maxWidth: '1200px', margin: '0 auto', padding: '24px 16px' }}>
      {/* Trilha de Navegação (Breadcrumb) */}
      <nav aria-label="Trilha" className="trilha">
        <Link to={`/tccs/${banca.tccId}`}>‹ {banca.tccTitulo}</Link>
      </nav>

      {/* Cabeçalho */}
      <div className="pilha-pequena">
        <h1 style={{ margin: 0, fontSize: '28px', fontWeight: 600 }}>Avaliação da banca</h1>
        <p className="texto-suave" style={{ margin: 0 }}>
          {banca.autorNome} · defesa em {formatarDataHora(banca.dataHoraInicio)} às{' '}
          {formatarHora(dataFimDefesa.toISOString())} · {banca.localInfo}
        </p>
      </div>

      {/* Avisos Globais de Estado */}
      {antesDaDefesa && (
        <Alerta tom="info">
          <div>
            <strong>A avaliação abre depois da defesa.</strong> Você poderá lançar sua nota a partir de{' '}
            {formatarDataHora(dataFimDefesa.toISOString())}, quando termina o horário da banca.
          </div>
        </Alerta>
      )}

      {sucessoEnvio && (
        <Alerta tom="sucesso">
          <div>
            <strong>Avaliação enviada com sucesso!</strong> Sua nota e parecer foram registrados.
          </div>
        </Alerta>
      )}

      {avaliacaoEnviada && !sucessoEnvio && (
        <Alerta tom="info">
          <div>
            <strong>Avaliação enviada.</strong> Sua avaliação foi registrada e a situação passou para{' '}
            {todasNotasEnviadas ? '“Apresentado”' : '“Aguardando demais titulares”'}.
          </div>
        </Alerta>
      )}

      {mensagemErroGlobal && (
        <Alerta tom="erro">
          <div>
            <strong>{mensagemErroGlobal}</strong>
          </div>
        </Alerta>
      )}

      {/* Cenário: Suplente sem substituição ativa */}
      {suplenteSemSubstituicao ? (
        <section className="cartao">
          <Alerta tom="info">
            Você é suplente nesta banca e só avalia se substituir um titular.
          </Alerta>
        </section>
      ) : (
        /* Grid Principal: Formulário à esquerda / Resumo à direita */
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '24px', alignItems: 'flex-start' }}>
          {/* Coluna 1: Formulário ou Visualização de Avaliação Enviada */}
          <div style={{ flex: '999 1 560px', minWidth: '0' }}>
            {avaliacaoEnviada && banca.avaliacaoUsuario ? (
              /* MODO SOMENTE LEITURA (Avaliação já enviada) */
              <section className="cartao">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 600 }}>
                    Sua avaliação · {banca.usuarioPapel === 'ORIENTADOR' ? 'titular (orientador)' : 'titular'}
                  </h2>
                  <span className="selo ok">
                    Enviada em {formatarDataHora(banca.avaliacaoUsuario.enviadaEm)}
                  </span>
                </div>

                <div className="grade" style={{ marginTop: '16px' }}>
                  <div className="campo">
                    <span className="texto-suave" style={{ fontSize: '13px' }}>Nota</span>
                    <strong style={{ fontSize: '24px' }}>
                      {banca.avaliacaoUsuario.nota.toFixed(2).replace('.', ',')}
                    </strong>
                  </div>
                  <div className="campo">
                    <span className="texto-suave" style={{ fontSize: '13px' }}>Presença</span>
                    <span style={{ fontSize: '15px', paddingTop: '6px' }}>
                      {banca.avaliacaoUsuario.presente ? 'Esteve presente' : 'Não esteve presente'}
                    </span>
                  </div>
                </div>

                <div className="campo" style={{ marginTop: '16px' }}>
                  <span className="texto-suave" style={{ fontSize: '13px' }}>Parecer</span>
                  <p style={{ margin: '4px 0 0', fontSize: '15px', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                    {banca.avaliacaoUsuario.parecer}
                  </p>
                </div>

                <p className="texto-suave" style={{ fontSize: '13px', borderTop: '1px solid #eef0f3', paddingTop: '12px', marginTop: '16px' }}>
                  A nota não pode mais ser editada por você. Para corrigir, fale com o Professor de TCC: a correção fica registrada no log de auditoria.
                </p>
              </section>
            ) : (
              /* MODO FORMULÁRIO (Aberto para avaliação) */
              <form className="cartao pilha" onSubmit={handleSubmit} noValidate>
                <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 600 }}>
                  Sua avaliação · {banca.usuarioPapel === 'ORIENTADOR' ? 'titular (orientador)' : 'titular'}
                </h2>

                {/* Campo: Nota */}
                <div className="campo" style={{ maxWidth: '240px' }}>
                  <label htmlFor="nota">
                    Nota (0 a 10) <span className="obrigatorio">*</span>
                  </label>
                  <input
                    id="nota"
                    type="text"
                    inputMode="decimal"
                    placeholder="Ex.: 8,75"
                    disabled={antesDaDefesa || enviando}
                    className={erros.nota ? 'inv' : ''}
                    value={notaTexto}
                    aria-invalid={Boolean(erros.nota)}
                    aria-describedby={erros.nota ? 'nota-erro' : 'nota-ajuda'}
                    onChange={(e: ChangeEvent<HTMLInputElement>) => {
                      setNotaTexto(e.target.value);
                      if (erros.nota) setErros((ant) => ({ ...ant, nota: undefined }));
                    }}
                  />
                  {erros.nota ? (
                    <span id="nota-erro" className="err" style={{ color: '#8f1d14', fontSize: '13px', fontWeight: 500 }}>
                      {erros.nota}
                    </span>
                  ) : (
                    <span id="nota-ajuda" className="campo-ajuda">
                      A nota vai de 0 a 10 com até duas casas decimais.
                    </span>
                  )}
                </div>

                {/* Campo: Parecer */}
                <div className="campo">
                  <label htmlFor="parecer">
                    Parecer <span className="obrigatorio">*</span>
                  </label>
                  <textarea
                    id="parecer"
                    rows={5}
                    placeholder={
                      antesDaDefesa
                        ? 'Disponível depois da defesa'
                        : 'Escreva suas considerações e parecer sobre a apresentação e o trabalho...'
                    }
                    disabled={antesDaDefesa || enviando}
                    className={erros.parecer ? 'inv' : ''}
                    value={parecer}
                    aria-invalid={Boolean(erros.parecer)}
                    aria-describedby={erros.parecer ? 'parecer-erro' : 'parecer-ajuda'}
                    onChange={(e: ChangeEvent<HTMLTextAreaElement>) => {
                      setParecer(e.target.value);
                      if (erros.parecer) setErros((ant) => ({ ...ant, parecer: undefined }));
                    }}
                  />
                  {erros.parecer ? (
                    <span id="parecer-erro" className="err" style={{ color: '#8f1d14', fontSize: '13px', fontWeight: 500 }}>
                      {erros.parecer}
                    </span>
                  ) : (
                    <span id="parecer-ajuda" className="campo-ajuda">
                      O parecer é obrigatório e vai para a ata da banca.
                    </span>
                  )}
                </div>

                {/* Checkbox: Presença */}
                <div className="campo">
                  <label style={{ display: 'flex', gap: '10px', alignItems: 'center', cursor: 'pointer', fontSize: '15px' }}>
                    <input
                      type="checkbox"
                      checked={presente}
                      disabled={antesDaDefesa || enviando}
                      style={{ width: '18px', height: '18px', margin: 0 }}
                      onChange={(e: ChangeEvent<HTMLInputElement>) => {
                        setPresente(e.target.checked);
                        if (erros.presenca) setErros((ant) => ({ ...ant, presenca: undefined }));
                      }}
                    />
                    Estive presente na defesa
                  </label>
                  {erros.presenca && (
                    <span className="err" style={{ color: '#8f1d14', fontSize: '13px', fontWeight: 500, marginTop: '4px' }}>
                      {erros.presenca}
                    </span>
                  )}
                </div>

                {/* Ações e Aviso de envio definitivo */}
                <div
                  className="acoes"
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '12px',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingTop: '12px',
                    borderTop: '1px solid #eef0f3',
                  }}
                >
                  <span className="texto-suave" style={{ fontSize: '13px', flex: '1 1 280px' }}>
                    Depois de enviada, a nota só pode ser corrigida pelo Professor de TCC, com registro no log.
                  </span>
                  <button
                    type="submit"
                    className="botao"
                    disabled={antesDaDefesa || enviando}
                  >
                    {enviando ? 'Enviando…' : 'Enviar avaliação'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Coluna 2: Quadro lateral de avaliações dos titulares e nota final */}
          <aside className="cartao" style={{ flex: '1 1 320px' }}>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 600 }}>Avaliações dos titulares</h2>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '12px' }}>
              {banca.titulares.map((titular) => (
                <div
                  key={titular.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '8px 0',
                    borderBottom: '1px solid #eef0f3',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 500 }}>{titular.nome}</div>
                    <div className="texto-suave" style={{ fontSize: '13px' }}>
                      {titular.papel}
                    </div>
                  </div>

                  <div>
                    {antesDaDefesa ? (
                      <span className="selo neu">Aguardando defesa</span>
                    ) : titular.situacao === 'ENVIADA' && typeof titular.nota === 'number' ? (
                      <span className="selo ok">
                        Enviada · {titular.nota.toFixed(2).replace('.', ',')}
                      </span>
                    ) : (
                      <span className="selo pend">Pendente</span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Quadro da Nota Final da Banca */}
            <div style={{ marginTop: '16px' }}>
              {todasNotasEnviadas && notaFinalCalculada ? (
                <div
                  style={{
                    padding: '16px',
                    borderRadius: '8px',
                    background: '#e3f1ee',
                    color: '#08584c',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '4px',
                  }}
                >
                  <span style={{ fontSize: '14px', fontWeight: 600 }}>Nota final da banca</span>
                  <span style={{ fontSize: '36px', fontWeight: 700, lineHeight: 1.1 }}>
                    {notaFinalCalculada}
                  </span>
                  <span style={{ fontSize: '13px' }}>
                    ({titularesEnviados.map((t) => (t.nota ?? 0).toFixed(2).replace('.', ',')).join(' + ')}) ÷ 3 ·
                    calculada em {formatarDataHora(new Date().toISOString())}
                  </span>
                </div>
              ) : (
                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: '8px',
                    background: '#f4f6f8',
                    fontSize: '14px',
                    lineHeight: 1.5,
                  }}
                >
                  <strong style={{ display: 'block', marginBottom: '4px' }}>Nota final</strong>
                  Calculada pela média das 3 avaliações quando todas forem enviadas. O suplente só avalia se
                  substituir um titular ausente.
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

export default AvaliacaoBanca;

