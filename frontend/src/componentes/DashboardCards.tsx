import { Link } from "react-router-dom";

import type { MetricasDashboard } from "../api/dashboardService";
import { formatarDataPura } from "../util/rotulos";

interface DashboardCardsProps {
  metricas: MetricasDashboard;
  temPeriodoFiltrado?: boolean;
}

function diaMesCurto(dataIso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dataIso);
  if (!match) return dataIso;
  return `${match[3]}/${match[2]}`;
}

export function DashboardCards({ metricas, temPeriodoFiltrado = false }: DashboardCardsProps) {
  const totalPorBanca = metricas.apresentados;
  const totalPorPublicacao = metricas.aprovados_publicacao;
  const totalConcluidos = totalPorBanca + totalPorPublicacao;
  const pctBanca = totalConcluidos > 0 ? Math.round((totalPorBanca / totalConcluidos) * 100) : 0;
  const pctPublicacao = totalConcluidos > 0 ? 100 - pctBanca : 0;

  const porSemestre = metricas.por_semestre ?? [];
  const maxEmDesenvolvimento = Math.max(1, ...porSemestre.map((s) => s.em_desenvolvimento));
  const maxApresentacao = Math.max(
    1,
    ...porSemestre.map((s) => Math.max(s.apresentados, s.nao_apresentados)),
  );

  const orientacoesOrdenadas = [...metricas.orientacoes_por_docente].sort(
    (a, b) => (b.qtd_orientacoes ?? 0) - (a.qtd_orientacoes ?? 0),
  );
  const maxOrientacoes = Math.max(1, ...orientacoesOrdenadas.map((d) => d.qtd_orientacoes ?? 0));

  const bancasOrdenadas = [...metricas.bancas_por_docente].sort(
    (a, b) => (b.qtd_bancas ?? 0) - (a.qtd_bancas ?? 0),
  );
  const maxBancas = Math.max(1, ...bancasOrdenadas.map((d) => d.qtd_bancas ?? 0));
  const somaBancas = bancasOrdenadas.reduce((acc, d) => acc + (d.qtd_bancas ?? 0), 0);
  const mediaBancas = bancasOrdenadas.length > 0 ? Math.round(somaBancas / bancasOrdenadas.length) : 0;

  // RBN53: serie diaria de defesas (realizadas e agendadas) no recorte
  const defesasPorDia = metricas.defesas_por_dia ?? [];
  const maxDefesasDia = Math.max(1, ...defesasPorDia.map((d) => d.total));
  const totalDefesasRealizadas = defesasPorDia.reduce((acc, d) => acc + d.realizadas, 0);
  const totalDefesasAgendadas = defesasPorDia.reduce((acc, d) => acc + d.agendadas, 0);
  const diaPico = defesasPorDia.reduce<(typeof defesasPorDia)[number] | null>(
    (melhor, atual) => (!melhor || atual.total > melhor.total ? atual : melhor),
    null,
  );

  const rotuloPeriodo = temPeriodoFiltrado ? " no período" : "";

  return (
    <div className="pilha">
      {/* KPIs principais (RBN20, RBN21, RD19) */}
      <div className="kpi-grade">
        <div className="kpi">
          <b>{metricas.em_desenvolvimento}</b>
          <span>Em desenvolvimento</span>
        </div>

        <div className="kpi">
          <b>{metricas.apresentados}</b>
          <span>Apresentados{rotuloPeriodo}</span>
        </div>

        <div className="kpi">
          <b>{metricas.nao_apresentados}</b>
          <span>Não apresentados{rotuloPeriodo}</span>
        </div>

        <div className="kpi">
          <b>{metricas.aprovados_publicacao}</b>
          <span>Aprovados por publicação</span>
        </div>
      </div>

      <div className="dashboard-graficos">
        {/* RBN20 + RD33: TCCs em desenvolvimento por semestre */}
        {porSemestre.length > 0 && (
          <section className="cartao">
            <h2>TCCs em desenvolvimento por semestre</h2>
            <div className="grafico-rolavel" role="region" tabIndex={0} aria-label="Gráfico de TCCs em desenvolvimento por semestre">
              <div
                className="grafico-colunas"
                role="img"
                aria-label={`TCCs em desenvolvimento por semestre: ${porSemestre
                  .map((s) => `${s.semestre} ${s.em_desenvolvimento}`)
                  .join(", ")}`}
              >
                {porSemestre.map((s, idx) => {
                  const alturaPct = Math.round((s.em_desenvolvimento / maxEmDesenvolvimento) * 100);
                  const ultimo = idx === porSemestre.length - 1;
                  return (
                    <div key={s.semestre} className="grafico-col">
                      <span className={ultimo ? "grafico-valor-destaque" : undefined}>{s.em_desenvolvimento}</span>
                      <div
                        className={`grafico-barra-vertical${ultimo ? " grafico-barra-destaque" : ""}`}
                        style={{ height: `${s.em_desenvolvimento > 0 ? Math.max(6, alturaPct) : 0}%` }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="grafico-eixo">
                {porSemestre.map((s) => (
                  <span key={s.semestre}>{s.semestre}</span>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* RBN21: Apresentados x Nao apresentados por semestre */}
        {porSemestre.length > 0 && (
          <section className="cartao">
            <div className="grafico-cabecalho">
              <h2>Apresentados × não apresentados</h2>
              <div className="grafico-legenda">
                <span>
                  <i className="legenda-cor-verde" aria-hidden="true" />
                  Apresentados
                </span>
                <span>
                  <i className="legenda-cor-aviso" aria-hidden="true" />
                  Não apresentados
                </span>
              </div>
            </div>
            <div className="grafico-rolavel" role="region" tabIndex={0} aria-label="Gráfico de apresentados e não apresentados por semestre">
              <div
                className="grafico-colunas"
                role="img"
                aria-label={`Apresentados e não apresentados por semestre: ${porSemestre
                  .map((s) => `${s.semestre}: ${s.apresentados} apresentados, ${s.nao_apresentados} não apresentados`)
                  .join("; ")}`}
              >
                {porSemestre.map((s) => {
                  const altAp = Math.round((s.apresentados / maxApresentacao) * 100);
                  const altNao = Math.round((s.nao_apresentados / maxApresentacao) * 100);
                  return (
                    <div key={s.semestre} className="grafico-col grafico-col-dupla">
                      <div
                        className="grafico-barra-par grafico-barra-verde"
                        title={`Apresentados: ${s.apresentados}`}
                        style={{ height: `${s.apresentados > 0 ? Math.max(6, altAp) : 0}%` }}
                      />
                      <div
                        className="grafico-barra-par grafico-barra-aviso"
                        title={`Não apresentados: ${s.nao_apresentados}`}
                        style={{ height: `${s.nao_apresentados > 0 ? Math.max(6, altNao) : 0}%` }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="grafico-eixo">
                {porSemestre.map((s) => (
                  <span key={s.semestre}>{s.semestre}</span>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* RBN22: Carga de orientacao por docente */}
        <section className="cartao">
          <h2>Carga de orientação por docente</h2>
          {orientacoesOrdenadas.length === 0 ? (
            <p className="vazio">Nenhum docente com orientações ativas neste recorte.</p>
          ) : (
            <div className="pilha-media">
              {orientacoesOrdenadas.map((doc) => {
                const qtd = doc.qtd_orientacoes ?? 0;
                const largura = Math.round((qtd / maxOrientacoes) * 100);
                return (
                  <div key={doc.id} className="grafico-barra-linha">
                    <span className="grafico-docente-nome" title={doc.nome}>
                      {doc.nome}
                    </span>
                    <div className="grafico-trilho" aria-hidden="true">
                      <div
                        className="grafico-preenchimento-verde"
                        style={{ width: `${qtd > 0 ? Math.max(4, largura) : 0}%` }}
                      />
                    </div>
                    <strong className="grafico-contagem">{qtd}</strong>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* RBN23: Carga de bancas por docente */}
        <section className="cartao">
          <h2>Carga de bancas por docente</h2>
          {bancasOrdenadas.length === 0 ? (
            <p className="vazio">Nenhum docente atribuído a bancas neste recorte.</p>
          ) : (
            <>
              <div className="pilha-media">
                {bancasOrdenadas.map((doc) => {
                  const qtd = doc.qtd_bancas ?? 0;
                  const largura = Math.round((qtd / maxBancas) * 100);
                  const acimaDaMedia = qtd > mediaBancas;
                  return (
                    <div key={doc.id} className="grafico-barra-linha">
                      <span className="grafico-docente-nome" title={doc.nome}>
                        {doc.nome}
                      </span>
                      <div className="grafico-trilho" aria-hidden="true">
                        <div
                          className={acimaDaMedia ? "grafico-preenchimento-aviso" : "grafico-preenchimento-verde"}
                          style={{ width: `${qtd > 0 ? Math.max(4, largura) : 0}%` }}
                        />
                      </div>
                      <strong className="grafico-contagem">{qtd}</strong>
                    </div>
                  );
                })}
              </div>
              <div className="grafico-legenda">
                <span>
                  <i className="legenda-cor-aviso" aria-hidden="true" />
                  Acima da média do recorte ({mediaBancas} {mediaBancas === 1 ? "banca" : "bancas"})
                </span>
                <span>
                  <i className="legenda-cor-verde" aria-hidden="true" />
                  Na média ou abaixo
                </span>
              </div>
            </>
          )}
        </section>

        {/* RBN38: Conclusao por modalidade (Banca x Publicacao aprovada) */}
        <section className="cartao">
          <h2>Como os TCCs foram concluídos (Banca × Publicação)</h2>
          {totalConcluidos === 0 ? (
            <p className="vazio">Nenhum TCC concluído por banca ou publicação neste recorte.</p>
          ) : (
            <>
              <div
                className="modalidade-barra"
                role="img"
                aria-label={`${totalPorBanca} por defesa em banca (${pctBanca}%), ${totalPorPublicacao} por publicação aprovada (${pctPublicacao}%)`}
              >
                {pctBanca > 0 && (
                  <div className="modalidade-banca" style={{ width: `${pctBanca}%` }}>
                    {pctBanca >= 10 ? `${pctBanca}%` : ""}
                  </div>
                )}
                {pctPublicacao > 0 && (
                  <div className="modalidade-publicacao" style={{ width: `${pctPublicacao}%` }}>
                    {pctPublicacao >= 10 ? `${pctPublicacao}%` : ""}
                  </div>
                )}
              </div>
              <div className="grafico-legenda">
                <span>
                  <i className="legenda-cor-verde" aria-hidden="true" />
                  Defesa em banca · {totalPorBanca} ({pctBanca}%)
                </span>
                <span>
                  <i className="legenda-cor-roxo" aria-hidden="true" />
                  Publicação aprovada · {totalPorPublicacao} ({pctPublicacao}%)
                </span>
              </div>
            </>
          )}
        </section>

        {/* RBN53 (D1 8.5): Defesas por dia no periodo */}
        <section className="cartao">
          <div className="grafico-cabecalho">
            <h2>Defesas por dia</h2>
            <Link to="/relatorios/defesas" className="link-relatorio">
              Ver relatório completo
            </Link>
          </div>
          {defesasPorDia.length === 0 ? (
            <p className="vazio">Nenhuma defesa realizada ou agendada neste recorte.</p>
          ) : (
            <>
              <div className="grafico-rolavel" role="region" tabIndex={0} aria-label="Gráfico de defesas por dia">
                <div
                  className="defesas-dia-colunas"
                  role="img"
                  aria-label={`Defesas por dia: ${defesasPorDia
                    .map((d) => `${formatarDataPura(d.data)}: ${d.total}`)
                    .join(", ")}`}
                >
                  {defesasPorDia.map((dia) => {
                    const alturaTotal = Math.max(8, Math.round((dia.total / maxDefesasDia) * 100));
                    const pctRealizadas = dia.total > 0 ? Math.round((dia.realizadas / dia.total) * 100) : 0;
                    const pctAgendadas = dia.total > 0 ? 100 - pctRealizadas : 0;
                    const descricao = `${formatarDataPura(dia.data)}: ${dia.total} ${
                      dia.total === 1 ? "defesa" : "defesas"
                    } (${dia.realizadas} ${dia.realizadas === 1 ? "realizada" : "realizadas"}, ${dia.agendadas} ${
                      dia.agendadas === 1 ? "agendada" : "agendadas"
                    })`;
                    return (
                      <div key={dia.data} className="defesas-dia-col" title={descricao}>
                        <span>{dia.total}</span>
                        <div className="defesas-dia-pilha" style={{ height: `${alturaTotal}%` }}>
                          {dia.agendadas > 0 && (
                            <div className="defesas-dia-agendadas" style={{ height: `${pctAgendadas}%` }} />
                          )}
                          {dia.realizadas > 0 && (
                            <div className="defesas-dia-realizadas" style={{ height: `${pctRealizadas}%` }} />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {defesasPorDia.length <= 10 ? (
                  <div className="grafico-eixo">
                    {defesasPorDia.map((d) => (
                      <span key={d.data}>{diaMesCurto(d.data)}</span>
                    ))}
                  </div>
                ) : (
                  <div className="defesas-dia-rodape campo-ajuda">
                    <span>{diaMesCurto(defesasPorDia[0].data)}</span>
                    {diaPico && (
                      <span>
                        pico: {diaPico.total} {diaPico.total === 1 ? "defesa" : "defesas"} em{" "}
                        {diaMesCurto(diaPico.data)}
                      </span>
                    )}
                    <span>{diaMesCurto(defesasPorDia[defesasPorDia.length - 1].data)}</span>
                  </div>
                )}
              </div>
              <div className="grafico-legenda">
                <span>
                  <i className="legenda-cor-verde" aria-hidden="true" />
                  Realizadas · {totalDefesasRealizadas}
                </span>
                <span>
                  <i className="legenda-cor-verde-claro" aria-hidden="true" />
                  Agendadas · {totalDefesasAgendadas}
                </span>
                {diaPico && defesasPorDia.length <= 10 && (
                  <span>
                    Pico: {diaPico.total} em {diaMesCurto(diaPico.data)}
                  </span>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
