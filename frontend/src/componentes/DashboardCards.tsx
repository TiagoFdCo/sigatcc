import type { MetricasDashboard } from "../api/dashboardService";

interface DashboardCardsProps {
  metricas: MetricasDashboard;
  temPeriodoFiltrado?: boolean;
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
            <div>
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
                  <i className="legenda-cor-verde" />
                  Apresentados
                </span>
                <span>
                  <i className="legenda-cor-aviso" />
                  Não apresentados
                </span>
              </div>
            </div>
            <div>
              <div className="grafico-colunas" role="img" aria-label="Apresentados e não apresentados por semestre">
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
                    <div className="grafico-trilho">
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
                      <div className="grafico-trilho">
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
                  <i className="legenda-cor-aviso" />
                  Acima da média do recorte ({mediaBancas} {mediaBancas === 1 ? "banca" : "bancas"})
                </span>
                <span>
                  <i className="legenda-cor-verde" />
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
                  <i className="legenda-cor-verde" />
                  Defesa em banca · {totalPorBanca} ({pctBanca}%)
                </span>
                <span>
                  <i className="legenda-cor-roxo" />
                  Publicação aprovada · {totalPorPublicacao} ({pctPublicacao}%)
                </span>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
