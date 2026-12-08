// D5 (10.5) · RNF04: API com p95 ≤ 2 s, 50 usuários simultâneos, base de 2.000 TCCs.
//
// Antes: python manage.py popular_carga --tccs 2000 [--sim-estou-em-homologacao]
// Rodar:  k6 run -e API=https://api.SEU-DOMINIO/api -e SENHA='Carga#2026' testes-carga/rnf04-carga.js
// Saída:  resumo no terminal e testes-carga/resultado-rnf04.json (anexar ao relatório de testes).
//
// O teste falha (código de saída ≠ 0) se o p95 passar de 2 s ou se mais de 1% das
// requisições der erro. A exportação tem limite próprio de 10 s.

import http from "k6/http";
import { check, group, sleep } from "k6";

const API = (__ENV.API || "http://localhost:8000/api").replace(/\/$/, "");
const EMAIL = __ENV.EMAIL || "carga.k6@sigatcc.test";
const SENHA = __ENV.SENHA || "Carga#2026";
const USUARIOS = Number(__ENV.VUS || 50);

export const options = {
  scenarios: {
    navegacao: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "30s", target: USUARIOS }, // sobe até 50
        { duration: "2m", target: USUARIOS }, // segura 50 simultâneos
        { duration: "15s", target: 0 },
      ],
      gracefulRampDown: "10s",
    },
  },
  thresholds: {
    "http_req_duration{tipo:api}": ["p(95)<2000"],
    "http_req_duration{tipo:exportacao}": ["max<10000"],
    http_req_failed: ["rate<0.01"],
    checks: ["rate>0.99"],
  },
  summaryTrendStats: ["avg", "med", "p(90)", "p(95)", "max"],
};

// Um login só (o RNF02 bloqueia a conta depois de 5 erros; 50 logins seguidos
// também não representam o uso real). O access dura 15 min: o teste dura ~3 min.
export function setup() {
  const resposta = http.post(`${API}/auth/login/`, JSON.stringify({ login: EMAIL, senha: SENHA }), {
    headers: { "Content-Type": "application/json" },
    tags: { tipo: "login" },
  });
  if (resposta.status !== 200) {
    throw new Error(`Login falhou (${resposta.status}). Rodou o popular_carga? ${resposta.body}`);
  }
  return { token: resposta.json("access") };
}

export default function (dados) {
  const autenticado = { headers: { Authorization: `Bearer ${dados.token}` }, tags: { tipo: "api" } };
  // 429 = limite por IP da consulta pública: esperado quando 50 VUs saem do mesmo IP
  const publico = { tags: { tipo: "api" }, responseCallback: http.expectedStatuses(200, 429) };

  group("lista de TCCs", () => {
    const r = http.get(`${API}/tccs/`, autenticado);
    check(r, { "tccs 200": (x) => x.status === 200 });
  });
  sleep(1);

  group("dashboard com filtro", () => {
    const r = http.get(`${API}/dashboard/metricas/?periodo=ULTIMOS_5_SEMESTRES`, autenticado);
    check(r, { "dashboard 200": (x) => x.status === 200 });
  });
  sleep(1);

  group("relatório de defesas do ano", () => {
    const ano = new Date().getFullYear();
    const r = http.get(`${API}/relatorios/defesas/?ano=${ano}`, autenticado);
    check(r, { "relatorio 200": (x) => x.status === 200 });
  });
  sleep(1);

  group("consulta pública", () => {
    const r = http.get(`${API}/publico/tccs/?busca=trabalho`, publico);
    check(r, { "consulta 200 ou 429": (x) => x.status === 200 || x.status === 429 });
  });
  sleep(1);

  // 1 em cada 10 iterações exporta a planilha (operação pesada, uso raro)
  if (Math.random() < 0.1) {
    group("exportação", () => {
      const ano = new Date().getFullYear();
      const r = http.get(`${API}/relatorios/defesas/exportar/?ano=${ano}&formato=xlsx`, {
        headers: autenticado.headers,
        tags: { tipo: "exportacao" },
        timeout: "20s",
      });
      check(r, { "exportacao 200": (x) => x.status === 200 });
    });
  }
  sleep(1);
}

export function handleSummary(resumo) {
  const p95 = resumo.metrics["http_req_duration{tipo:api}"]?.values?.["p(95)"];
  const erros = resumo.metrics.http_req_failed?.values?.rate;
  const linha =
    `\nRNF04 · p95 da API: ${p95 ? p95.toFixed(0) : "?"} ms (meta ≤ 2000) · ` +
    `erros: ${erros !== undefined ? (erros * 100).toFixed(2) : "?"}% (meta < 1%)\n`;
  return {
    stdout: linha,
    "testes-carga/resultado-rnf04.json": JSON.stringify(resumo, null, 2),
  };
}
