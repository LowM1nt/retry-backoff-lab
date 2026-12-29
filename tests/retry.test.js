import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calcularEspera,
  executarComRetry,
  geradorComSemente,
  mereceNovaTentativa,
  simularRajada,
} from "../src/retry.js";

const semDormir = async () => {};

test("espera dobra a cada tentativa sem jitter", () => {
  const opcoes = { baseMs: 200, tetoMs: 10000, jitter: "nenhum" };
  assert.equal(calcularEspera(1, opcoes), 200);
  assert.equal(calcularEspera(2, opcoes), 400);
  assert.equal(calcularEspera(3, opcoes), 800);
  assert.equal(calcularEspera(4, opcoes), 1600);
});

test("teto limita a espera exponencial", () => {
  assert.equal(calcularEspera(10, { baseMs: 200, tetoMs: 5000, jitter: "nenhum" }), 5000);
});

test("jitter total fica dentro da janela exponencial", () => {
  const aleatorio = geradorComSemente(7);
  for (let i = 0; i < 200; i += 1) {
    const espera = calcularEspera(3, { baseMs: 200, jitter: "total", aleatorio });
    assert.ok(espera >= 0 && espera <= 800, `espera fora da janela: ${espera}`);
  }
});

test("jitter igual fica entre metade e o total da janela", () => {
  const aleatorio = geradorComSemente(7);
  for (let i = 0; i < 200; i += 1) {
    const espera = calcularEspera(3, { baseMs: 200, jitter: "igual", aleatorio });
    assert.ok(espera >= 400 && espera <= 800, `espera fora da faixa: ${espera}`);
  }
});

test("Retry-After maior que a espera calculada prevalece", () => {
  const espera = calcularEspera(1, {
    baseMs: 200,
    jitter: "total",
    aleatorio: () => 0.1,
    retryAfterMs: 3000,
  });
  assert.equal(espera, 3000);
});

test("Retry-After menor não encurta a espera calculada", () => {
  const espera = calcularEspera(3, { baseMs: 200, jitter: "nenhum", retryAfterMs: 100 });
  assert.equal(espera, 800);
});

test("status que merece nova tentativa", () => {
  for (const status of [408, 429, 500, 502, 503]) {
    assert.equal(mereceNovaTentativa({ status }), true, `status ${status}`);
  }
});

test("erro permanente do cliente não se repete", () => {
  for (const status of [400, 401, 403, 404, 409, 422]) {
    assert.equal(mereceNovaTentativa({ status }), false, `status ${status}`);
  }
  assert.equal(mereceNovaTentativa({ status: 503, permanente: true }), false);
});

test("falha de rede sem status merece nova tentativa", () => {
  assert.equal(mereceNovaTentativa(new Error("ECONNRESET")), true);
});

test("sucesso na terceira tentativa registra as esperas", async () => {
  let chamadas = 0;
  const { resultado, tentativas, esperas } = await executarComRetry(
    async () => {
      chamadas += 1;
      if (chamadas < 3) throw Object.assign(new Error("indisponível"), { status: 503 });
      return "ok";
    },
    { baseMs: 100, jitter: "nenhum", dormir: semDormir },
  );
  assert.equal(resultado, "ok");
  assert.equal(tentativas, 3);
  assert.deepEqual(esperas, [100, 200]);
});

test("erro permanente para na primeira tentativa", async () => {
  let chamadas = 0;
  await assert.rejects(
    executarComRetry(
      async () => {
        chamadas += 1;
        throw Object.assign(new Error("dados inválidos"), { status: 422 });
      },
      { dormir: semDormir },
    ),
    /dados inválidos/,
  );
  assert.equal(chamadas, 1);
});

test("esgotar as tentativas lança o último erro com o histórico", async () => {
  await assert.rejects(
    executarComRetry(
      async () => {
        throw Object.assign(new Error("sempre fora"), { status: 503 });
      },
      { maxTentativas: 3, baseMs: 50, jitter: "nenhum", dormir: semDormir },
    ),
    (erro) => {
      assert.equal(erro.tentativas, 3);
      assert.deepEqual(erro.esperas, [50, 100]);
      return true;
    },
  );
});

test("Retry-After do erro é respeitado durante a execução", async () => {
  let chamadas = 0;
  const { esperas } = await executarComRetry(
    async () => {
      chamadas += 1;
      if (chamadas === 1) {
        throw Object.assign(new Error("muitas requisições"), { status: 429, retryAfterMs: 2500 });
      }
      return "ok";
    },
    { baseMs: 100, jitter: "nenhum", dormir: semDormir },
  );
  assert.deepEqual(esperas, [2500]);
});

test("sem jitter, 100 clientes voltam todos no mesmo segundo", () => {
  const { pico, distribuicao } = simularRajada({ clientes: 100, baseMs: 4000, jitter: "nenhum" });
  assert.equal(pico, 100);
  assert.equal(distribuicao.length, 1);
});

test("com jitter total, o pico por segundo cai muito", () => {
  const sem = simularRajada({ clientes: 100, baseMs: 4000, jitter: "nenhum" });
  const com = simularRajada({ clientes: 100, baseMs: 4000, jitter: "total", semente: 42 });
  assert.ok(com.pico < sem.pico / 2, `pico com jitter: ${com.pico}`);
  const total = com.distribuicao.reduce((soma, item) => soma + item.quantidade, 0);
  assert.equal(total, 100);
});

test("configuração inválida é recusada", () => {
  assert.throws(() => calcularEspera(0), /tentativa/);
  assert.throws(() => calcularEspera(1, { jitter: "maluco" }), /jitter desconhecido/);
});
