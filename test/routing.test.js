const test = require("node:test");
const assert = require("node:assert/strict");
const { rank, nearby, distanceToSegment } = require("../src/routing");
const short = {
  path: [
    [0, 0],
    [0, 0.01],
  ],
  m: 1100,
};
const long = {
  path: [
    [0.001, 0],
    [0.001, 0.01],
  ],
  m: 1300,
};
const step = { type: "Escada", p: [0, 0.005] };
const first = (items, prefs = []) => rank([short, long], items, prefs)[0].route;
test("Sem relatos prevalece a distância", () => assert.equal(first([]), short));
test("Escadas têm prioridade para quem as evita", () =>
  assert.equal(first([step], ["Escada"]), long));
test("Barreira fora do perfil continua visível", () => {
  const result = rank([short, long], [step], [])[0];
  assert.equal(result.route, short);
  assert.equal(result.alerts.length, 1);
});
for (const type of ["Obra na via", "Calçada bloqueada"]) {
  test(type + " afeta todos os perfis", () =>
    assert.equal(first([{ ...step, type }]), long),
  );
}
test("Limite de proximidade de 25 m", () => {
  assert.equal(
    nearby(short.path, [{ p: [0.00022, 0.005] }, { p: [0.00023, 0.005] }])
      .length,
    1,
  );
});
test("Prolongamento além do destino fica fora da rota", () => {
  assert.equal(nearby(short.path, [{ p: [0, 0.011] }]).length, 0);
});
test("Coordenadas repetidas não geram NaN", () => {
  assert.equal(distanceToSegment(step.p, step.p, step.p), 0);
});
test("Cada relato conta uma única vez mesmo em curvas", () => {
  assert.equal(nearby([[0, 0], step.p, [0.001, 0.006]], [step]).length, 1);
});

test('Piloto da Barra troca a rota sem apagar a alternativa', () => {
  const routes = require('../data/salvador.json')
  const items = [{type: 'Escada', p: [-13.00999, -38.5306]}]
  const sorted = rank(routes, items, ['Escada'])
  assert.deepEqual(sorted.map(item => item.route.m), [1201,1091])
  assert.deepEqual(sorted.map(item => item.priority.length), [0,1])
  assert.equal(rank(routes,items,[])[0].route.m,1091)
})
