const test = require("node:test");
const assert = require("node:assert/strict");
const { detours } = require("../src/detours");
const { track, navigationProgress, samples } = require("../src/routing");
const a0 = [-13, -38.5],
  b0 = [-13.002, -38.5];
test("Simulação interpola a rota, preserva voltas e termina no ponto final", () => {
  const { playback } = require("../src/routing");
  const sample = playback([a0, a0, b0, a0]);
  const { total } = sample(0).progress;
  assert.equal(sample(-2).progress.at, 0);
  assert.equal(sample(total / 4).bearing, 180);
  assert.equal(sample((total * 3) / 4).bearing, 0);
  for (const fraction of [0.25, 0.75]) {
    const [lat, lon] = sample(total * fraction).position;
    assert.ok(Math.abs(lat + 13.001) < 1e-10);
    assert.equal(lon, -38.5);
  }
  assert.equal(sample(total + 3).progress.remaining, 0);
  assert.deepEqual(sample(total).position, a0);
  assert.equal(sample(total).bearing, null);
  assert.equal(playback([a0, a0])(0).progress.total, 0);
});
test("Câmera segue o GPS, estabiliza ao parar e usa a rota sem rumo disponível", () => {
  const { navigationBearing } = require("../src/routing");
  const path = [a0, b0],
    fix = track(path, a0);
  const angle = (heading, speed, previous, accuracy = 5) =>
    navigationBearing(path, fix, accuracy, { heading, speed }, previous);
  assert.equal(angle(90, 1), 90);
  assert.equal(angle(0, 1), 0);
  assert.equal(angle(2, 1, 359), 359);
  assert.equal(angle(94, 0, 270), 270);
  assert.equal(angle(90, 1, 270), 90);
  assert.equal(angle(-1, 1), 180);
  assert.equal(angle(null, null), 180);
  assert.equal(angle(12, 1, 30, 80), null);
  assert.equal(
    navigationBearing(path, track(path, b0), 5, { heading: 12 }),
    null,
  );
});
test("Indicador acompanha a curva e omite o sentido sem referência confiável", () => {
  const { routeBearing } = require("../src/routing");
  const east = [-13.002, -38.498];
  const path = [a0, b0, b0, east];
  const angle = (p, accuracy = 5) =>
    routeBearing(path, track(path, p), accuracy);
  assert.equal(angle(a0), 180);
  assert.equal(angle(b0), 90);
  assert.equal(angle(east), null);
  assert.equal(angle(a0, 80), null);
  assert.equal(angle([-13.001, -38.502]), null);
});
test("Fim da via a 100 m do destino não anuncia chegada", () => {
  const path = [a0, b0],
    fix = track(path, b0, [-13.0029, -38.5]),
    spoken = new Set();
  assert.match(navigationProgress(path, b0, 5, fix), /100 m em linha reta/);
  assert.match(guidanceUpdate(path, [], b0, 5, spoken, fix), /100 metros/);
  assert.equal(guidanceUpdate(path, [], b0, 5, spoken, fix), "");
  assert.ok(!spoken.has("arrival"));
});
test("Circuito distingue saída e chegada mesmo com ruído no GPS", () => {
  const path = [a0, b0, [-13.002, -38.501], [-13, -38.501], a0];
  assert.ok(track(path, [-13, -38.50001], a0).remaining > 600);
  let prev;
  const spoken = new Set();
  for (const [i, p] of path.entries()) {
    const point = i === 4 ? [-13.00001, -38.5] : p;
    const fix = track(path, point, a0, prev);
    prev = fix.remaining;
    assert.equal(
      navigationProgress(path, point, 4, fix) === "Perto do destino",
      i === 4,
    );
    assert.equal(spoken.has("arrival"), false);
    assert.equal(
      guidanceUpdate(path, [], point, 4, spoken, fix),
      i === 4 ? "Você chegou ao destino." : "",
    );
  }
});
function gradeRoute(m, peak) {
  return {
    m,
    path: [a0, b0],
    terrain: peak == null ? null : { peak, climb: peak, up: 10, down: 0 },
  };
}
test("Subida de 8,4% supera o limiar sem arredondar", () => {
  assert.equal(
    rank([gradeRoute(222, 8.4), gradeRoute(310, 2)], [], ["Subida íngreme"])[0]
      .route.m,
    310,
  );
});
test("Uma alternativa sem cobertura preserva a comparação das demais", () => {
  const routes = [
    gradeRoute(222, 12),
    gradeRoute(310, 2),
    gradeRoute(200, null),
  ];
  assert.deepEqual(
    rank(routes, [], ["Ladeira"]).map((r) => r.route.m),
    [310, 222, 200],
  );
  assert.equal(rank(routes, [], [])[0].route.m, 200);
});
test("Trajeto de 60 m busca desvios sem inventar inclinação", async () => {
  const end = [-13.00054, -38.5],
    path = [a0, end];
  assert.equal(samples(path), null);
  const result = await detours(
    [{ path, m: 60, terrain: null }],
    5,
    [],
    [],
    new AbortController().signal,
    async (via) => [{ ...gradeRoute(180, 4), path: [a0, via, end] }],
  );
  assert.equal(result.extra.length, 2);
  assert.equal(result.partial, false);
});
const hillRoute = {
  path: [
    [-23.56, -46.66],
    [-23.55, -46.66],
  ],
  m: 1112,
  terrain: { peak: 12, start: 5, end: 8 },
};
test("Um desvio que termina em outra rua não substitui o destino", async () => {
  const result = await detours(
    [hillRoute],
    6,
    [],
    [],
    new AbortController().signal,
    async (via) => [
      {
        ...hillRoute,
        path: [hillRoute.path[0], via, [-23.55, -46.658]],
        terrain: { peak: 3 },
      },
    ],
  );
  assert.equal(result.extra.length, 0);
});
test("Sem teto ou com rota dentro do limite não faz buscas extras", async () => {
  for (const limit of [null, 12]) {
    let calls = 0;
    await detours(
      [hillRoute],
      limit,
      [],
      [],
      new AbortController().signal,
      async () => {
        calls++;
        return [];
      },
    );
    assert.equal(calls, 0);
  }
});
test("Explora os dois lados e aceita um desvio mais longo, sem relaxar o limite", async () => {
  const visits = [];
  const result = await detours(
    [hillRoute],
    5,
    [],
    [],
    new AbortController().signal,
    async (via) => {
      visits.push(via);
      return [
        hillRoute,
        {
          ...hillRoute,
          path: [hillRoute.path[0], via, hillRoute.path[1]],
          m: 1500,
          terrain: { peak: visits.length === 1 ? 5.01 : 5 },
        },
      ];
    },
  );
  assert.equal(visits.length, 2);
  assert.ok(visits[0][1] < -46.66 && visits[1][1] > -46.66);
  assert.equal(result.extra.length, 2);
  const ranked = rank(result.extra, [], [], 5);
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].route.m, 1500);
  assert.equal(ranked[0].route.terrain.peak, 5);
  assert.ok(ranked[0].route.detour);
});
test("Limita as tentativas e não libera trajetos sem dados ou repetidos", async () => {
  let count = 0;
  const result = await detours(
    [hillRoute],
    3,
    [],
    [],
    new AbortController().signal,
    async (via) => {
      count++;
      return [
        hillRoute,
        {
          ...hillRoute,
          path: [hillRoute.path[0], via, hillRoute.path[1]],
          terrain: null,
        },
      ];
    },
  );
  assert.equal(count, 6);
  assert.ok(result.partial);
  assert.equal(rank(result.extra, [], [], 3).length, 0);
});
test("Interrompe a busca ao cancelar ou quando o serviço limita chamadas", async () => {
  const controller = new AbortController();
  let calls = 0;
  const failed = await detours(
    [hillRoute],
    5,
    [],
    [],
    controller.signal,
    async () => {
      calls++;
      throw Object.assign(Error(), { status: 429 });
    },
  );
  assert.equal(calls, 1);
  assert.ok(failed.partial);
  await assert.rejects(
    detours([hillRoute], 5, [], [], controller.signal, async () => {
      controller.abort();
      return [];
    }),
    { name: "AbortError" },
  );
});
const {
  turnsFromSteps,
  guidancePlan,
  guidanceUpdate,
} = require("../src/guidance");
test("Resposta parcial do roteador preserva só os percursos válidos", () => {
  const { walkingOptions } = require("../src/guidance");
  const valid = {
    distance: 220,
    duration: 80,
    geometry: {
      coordinates: [
        [-38, -13],
        [-38, -13.002],
      ],
    },
    legs: [{ steps: [{ distance: 220, maneuver: { type: "depart" } }] }],
  };
  const candidates = walkingOptions([
    null,
    {
      ...valid,
      geometry: {
        coordinates: [
          [0, 0],
          [1, 92],
        ],
      },
    },
    { ...valid, legs: [{}] },
    {
      ...valid,
      geometry: {
        coordinates: [
          [1, 1],
          [1, 1],
        ],
      },
    },
    valid,
  ]);
  assert.deepEqual(candidates, [
    {
      m: 220,
      min: 1,
      turns: [],
      path: [
        [-13, -38],
        [-13.002, -38],
      ],
    },
  ]);
  assert.deepEqual(walkingOptions({}), []);
});
test("Painel mostra a rua de destino da manobra se o roteador informar o nome", () => {
  const turns = turnsFromSteps([
    { distance: 50, maneuver: { type: "depart" } },
    {
      distance: 80,
      name: " Rua da Praia ",
      maneuver: { type: "turn", modifier: "right" },
    },
    { distance: 10, name: " ", maneuver: { type: "turn", modifier: "left" } },
  ]);
  assert.equal(turns[0].at, 50);
  assert.equal(turns[0].street, "Rua da Praia");
  assert.equal(turns[1].street, undefined);
});
test("Curvas próximas aguardam a vez sem silenciar obstáculos", () => {
  const events = [
    { at: 100, text: "Vire à esquerda", turn: true },
    { at: 109, text: "Vire à direita", turn: true },
    { at: 112, text: "Escada" },
  ];
  const heard = new Set();
  const at = (m) =>
    guidanceUpdate(short.path, events, [0, m / 111195], 5, heard);
  assert.match(at(70), /esquerda.*Escada/);
  assert.equal(at(80), "");
  assert.equal(at(98), "Agora, Vire à esquerda.");
  assert.equal(at(105), "Agora, Vire à direita.");
});
test("Voz usa manobras do roteador, antecipa e confirma a curva uma vez", () => {
  const turns = turnsFromSteps([
    { distance: 100, maneuver: { type: "depart" } },
    { distance: 150, maneuver: { type: "turn", modifier: "right" } },
    { distance: 80, maneuver: { type: "end of road", modifier: "left" } },
  ]);
  const cues = guidancePlan({ ...short, turns }, []);
  const heard = new Set();
  const at = (m) => guidanceUpdate(short.path, cues, [0, m / 111195], 5, heard);
  assert.equal(at(20), "");
  assert.match(at(70), /30 metros.*direita/);
  assert.equal(at(75), "");
  assert.match(at(96), /Agora.*direita/);
  assert.equal(at(98), "");
  assert.match(at(245), /Agora.*esquerda/);
});
test("Voz alerta sobre escada e obstáculo próximos, sem ler relatos afastados ou passados", () => {
  const cues = guidancePlan(short, [
    { type: "Escada", p: [0, 0.001] },
    { type: "Buraco", p: [0, 0.0011] },
    { type: "Obra", p: [0.002, 0.001] },
    { type: "Ladeira", p: [0, 0] },
  ]);
  const heard = new Set();
  const alert = guidanceUpdate(short.path, cues, [0, 0.0008], 5, heard);
  assert.match(alert, /escada/);
  assert.match(alert, /buraco/);
  assert.doesNotMatch(alert, /obra|ladeira/);
  assert.equal(guidanceUpdate(short.path, cues, [0, 0.0009], 5, heard), "");
});
test("Voz distingue subida e descida, descarta GPS impreciso e confirma chegada uma vez", () => {
  const heard = new Set();
  for (const [levels, sense] of [
    [[0, 3, 6, 9], "Subida"],
    [[9, 6, 3, 0], "Descida"],
  ]) {
    const cues = guidancePlan({ ...short, terrain: { levels, step: 30 } }, []);
    assert.match(
      guidanceUpdate(short.path, cues, [0, 0], 5, heard),
      new RegExp(sense + " íngreme"),
    );
  }
  assert.equal(guidanceUpdate(short.path, [], [0, 0.01], 70, heard), null);
  assert.equal(guidanceUpdate(short.path, [], [0.002, 0.01], 5, heard), null);
  assert.match(guidanceUpdate(short.path, [], [0, 0.01], 6, heard), /chegou/);
  assert.equal(guidanceUpdate(short.path, [], [0, 0.01], 6, heard), "");
});
test("Preferências combinadas evitam ladeiras e escadas registradas", () => {
  for (const type of ["Escada", "Ladeira", "Subida íngreme"]) {
    const reports = [{ type, p: [0, 0.005] }];
    assert.equal(rank([short, long], reports, [])[0].route, short);
    assert.equal(
      rank([short, long], reports, ["Escada", "Ladeira", "Subida íngreme"])[0]
        .route,
      long,
    );
  }
});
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

test("Piloto da Barra troca a rota sem apagar a alternativa", () => {
  const routes = require("../data/salvador.json");
  const items = [{ type: "Escada", p: [-13.00999, -38.5306] }];
  const sorted = rank(routes, items, ["Escada"]);
  assert.deepEqual(
    sorted.map((item) => item.route.m),
    [1201, 1091],
  );
  assert.deepEqual(
    sorted.map((item) => item.priority.length),
    [0, 1],
  );
  assert.equal(rank(routes, items, [])[0].route.m, 1091);
});

test("Relevo da Barra com dados Copernicus e sentido inverso", () => {
  const { terrain } = require("../src/routing");
  const grid = new Int16Array(
    require("node:fs").readFileSync("web/public/salvador-dem.bin").buffer,
  );
  const pilot = require("../data/salvador.json");
  for (const route of pilot) {
    const t = terrain(route.path, grid);
    assert.ok(t.peak > 10 && t.peak < 12);
    const back = terrain([...route.path].reverse(), grid);
    assert.ok(Math.abs(t.up - back.down) < 0.1);
  }
  assert.equal(terrain(short.path, grid), null);
  assert.equal(
    terrain(
      [
        [-13, -38.5],
        [-13.0001, -38.5],
      ],
      grid,
    ),
    null,
  );
});
test("Rota plana, preferência desligada, barreiras e cobertura incompleta", () => {
  const hill = { ...short, terrain: { peak: 13, climb: 13, up: 25, down: 12 } };
  const flat = { ...long, terrain: { peak: 2, climb: 2, up: 5, down: 2 } };
  assert.equal(rank([hill, flat], [], ["Ladeira"])[0].route, flat);
  assert.equal(rank([hill, flat], [], ["Subida íngreme"])[0].route, flat);
  assert.equal(rank([hill, flat], [], [])[0].route, hill);
  assert.equal(rank([hill, long], [], ["Ladeira"])[0].route, hill);
  assert.equal(
    rank(
      [hill, flat],
      [{ type: "Escada", p: [0.001, 0.005] }],
      ["Ladeira", "Escada"],
    )[0].route,
    hill,
  );
});

test("Cores da Barra preservam curvas e continuidade nas duas rotas", () => {
  const { terrain, slopeSegments } = require("../src/routing");
  const grid = new Int16Array(
    require("node:fs").readFileSync("web/public/salvador-dem.bin").buffer,
  );
  for (const route of require("../data/salvador.json")) {
    const pieces = slopeSegments({
      ...route,
      terrain: terrain(route.path, grid),
    });
    assert.deepEqual(
      new Set(pieces.map((p) => p.band)),
      new Set(["flat", "moderate", "steep"]),
    );
    assert.deepEqual(pieces[0].path[0], route.path[0]);
    assert.deepEqual(pieces.at(-1).path.at(-1), route.path.at(-1));
    for (let i = 1; i < pieces.length; i++)
      assert.deepEqual(pieces[i].path[0], pieces[i - 1].path.at(-1));
    const vertices = pieces.flatMap((p) => p.path);
    assert.ok(route.path.every((p) => vertices.includes(p)));
    assert.equal(slopeSegments(route)[0].band, "unknown");
  }
});

test("Trechos separam sentidos da mesma cor e preservam a distância", () => {
  const { terrain, slopeSegments } = require("../src/routing");
  const grid = new Int16Array(
    require("node:fs").readFileSync("web/public/salvador-dem.bin").buffer,
  );
  const route = require("../data/salvador.json")[0];
  const t = terrain(route.path, grid);
  const pieces = slopeSegments({ ...route, terrain: t });
  assert.ok(
    pieces.some(
      (p, i) =>
        i &&
        p.band === pieces[i - 1].band &&
        p.direction !== pieces[i - 1].direction,
    ),
  );
  assert.ok(
    Math.abs(
      pieces.reduce((sum, p) => sum + p.meters, 0) -
        t.step * (t.levels.length - 1),
    ) < 0.01,
  );
  const path = [...route.path].reverse();
  const back = slopeSegments({ path, terrain: terrain(path, grid) }).reverse();
  pieces.forEach((p, i) => {
    assert.ok(p.direction === -back[i].direction);
    assert.ok(Math.abs(p.grade - back[i].grade) < 0.01);
    assert.ok(Math.abs(p.meters - back[i].meters) < 0.01);
  });
});

test("Navegação acompanha avanço, retorno, desvio e precisão do GPS", () => {
  const { navigationProgress: progress } = require("../src/routing");
  const path = [
    [0, 0],
    [0, 0.005],
    [0, 0.005],
    [0, 0.01],
  ];
  assert.equal(progress(path, [0, 0.002], 8), "Restam cerca de 890 m");
  assert.equal(progress(path, [0, 0.008], 8), "Restam cerca de 222 m");
  assert.equal(progress(path, [0.001, 0.006], 8), "Fora da rota");
  assert.equal(progress(path, [0, 0.01], 85), "Localização imprecisa");
  assert.equal(progress(path, [0, 0.00995], 8), "Perto do destino");
  assert.equal(
    progress(path.toReversed(), [0, 0.008], 8),
    "Restam cerca de 890 m",
  );
});

test("Desvio exige sinal confiável, confirmação e intervalo entre consultas", () => {
  const { offRoute, deviationMonitor } = require("../src/routing");
  const path = [
    [0, 0],
    [0, 0.01],
  ];
  assert.equal(offRoute(path, [0.0002, 0.002], 8), false);
  assert.equal(offRoute(path, [0.00035, 0.002], 45), false);
  assert.equal(offRoute(path, [0.001, 0.002], 70), false);
  assert.equal(offRoute(path, [0.001, 0.002], 8), true);
  const check = deviationMonitor();
  assert.equal(check(true, 0), false);
  assert.equal(check(false, 3000), false);
  assert.equal(check(true, 6000), false);
  assert.equal(check(true, 10000), false);
  assert.equal(check(true, 11000), true);
  assert.equal(check(true, 12000), false);
  assert.equal(check(true, 20000), false);
  assert.equal(check(true, 41000), true);
  assert.equal(check(true, 42000), false);
  assert.equal(check(true, 80000), false);
});

test("Alternativas após desvio priorizam barreiras, depois o relevo escolhido", () => {
  const stairs = { ...short, terrain: { peak: 1, climb: 1, up: 2, down: 1 } };
  const hill = { ...long, terrain: { peak: 13, climb: 13, up: 40, down: 3 } };
  const flat = {
    path: [
      [0.002, 0],
      [0.002, 0.01],
    ],
    m: 1500,
    terrain: { peak: 2, climb: 2, up: 3, down: 2 },
  };
  const options = [stairs, hill, flat],
    reports = [{ type: "Escada", p: [0, 0.005] }];
  assert.equal(rank(options, reports, ["Escada", "Ladeira"])[0].route, flat);
  assert.equal(rank(options, reports, ["Escada"])[0].route, hill);
  assert.equal(rank(options, reports, [])[0].route, stairs);
});

test("Amostras nacionais preservam a inclinação nos dois sentidos e rejeitam lacunas", () => {
  const { samples, terrain, slopeSegments } = require("../src/routing");
  for (const [lat, lon] of [
    [-23.56, -46.65],
    [-15.79, -47.88],
    [-25.43, -49.27],
    [-1.45, -48.49],
    [-8.05, -34.88],
  ]) {
    const path = [
      [lat, lon],
      [lat + 0.003, lon],
    ];
    const { points, step } = samples(path);
    assert.ok(step <= 30 && points.length > 10);
    const height = ([y]) => 100 + (y - lat) * 11119.5;
    for (const direction of [1, -1]) {
      const line = direction === 1 ? path : [...path].reverse();
      const profile = terrain(line, height);
      assert.ok(Math.abs(profile.peak - 10) < 0.01);
      const parts = slopeSegments({ path: line, terrain: profile });
      assert.ok(
        parts.every((s) => s.direction === direction && s.band === "steep"),
      );
    }
    assert.equal(
      terrain(path, () => null),
      null,
    );
    assert.equal(
      terrain(path, () => NaN),
      null,
    );
  }
});
test("Catálogo de cidades inclui as 27 UFs e coordenadas brasileiras", () => {
  const cities = require("../web/public/cidades.json"),
    states = require("../web/app/estados.json");
  assert.equal(Object.keys(states).length, 27);
  assert.equal(new Set(cities.map((c) => c[0])).size, cities.length);
  assert.ok(cities.length >= 5571);
  assert.deepEqual(
    new Set(cities.map((c) => c[2])),
    new Set(Object.keys(states)),
  );
  assert.ok(
    cities.every(
      ([id, name, uf, lat, lon]) =>
        id &&
        name &&
        states[uf] &&
        lat >= -34 &&
        lat <= 6 &&
        lon >= -74 &&
        lon <= -28,
    ),
  );
});

test("Limite de inclinação exclui picos acima do teto e elevação desconhecida", () => {
  const base = { ...short, m: 120 };
  const safe = {
    ...base,
    m: 300,
    terrain: { peak: 6.5, climb: 6.5, up: 10, down: 2 },
  };
  const steep = {
    ...base,
    terrain: { peak: 6.501, climb: 0, up: 0, down: 12 },
  };
  const options = [base, steep, safe];
  assert.equal(rank(options, [], []).length, 3);
  assert.deepEqual(
    rank(options, [], [], 6.5).map((r) => r.route),
    [safe],
  );
  assert.equal(rank(options, [], ["Ladeira"], 6).length, 0);
  assert.equal(rank(options, [], [], NaN).length, 0);
  assert.equal(
    rank([{ ...safe, terrain: { ...safe.terrain, peak: 0 } }, base], [], [], 0)
      .length,
    1,
  );
});
test("Limite usa o maior valor absoluto tanto na ida quanto na volta", () => {
  const { terrain } = require("../src/routing");
  const points = [
    [-23.56, -46.65],
    [-23.557, -46.65],
  ];
  for (const path of [points, [...points].reverse()]) {
    const t = terrain(path, ([lat]) => 100 + (lat + 23.56) * 11119.5);
    const route = { ...short, path, terrain: t };
    assert.equal(rank([route], [], [], 9).length, 0);
    assert.equal(rank([route], [], [], 11).length, 1);
  }
});

const { rankAddresses } = require("../src/address-rank");
const addressSamples = [
  { city: "São Luís", uf: "MA", point: [-2.5, -44.3] },
  { city: "Campinas", uf: "SP", point: [-22.9, -47] },
  { city: "São Paulo", uf: "SP", point: [-23.6, -46.7] },
  { city: "Sao Paulo", uf: "SP", point: [-23.5, -46.6] },
];
test("cidade e UF prevalecem sobre GPS distante, ignorando acentos", () => {
  const [ma, campinas, far, near] = addressSamples;
  assert.deepEqual(
    rankAddresses(addressSamples, { city: "São Paulo", uf: "SP" }, ma.point),
    [near, far, campinas, ma],
  );
});
test("sem GPS mantém relevância dentro do estado e inclui outras regiões", () => {
  const [ma, ...sp] = addressSamples;
  assert.deepEqual(rankAddresses(addressSamples, { uf: "SP" }), [...sp, ma]);
  assert.deepEqual(rankAddresses(addressSamples, {}), addressSamples);
});
test("GPS ordena todo o Brasil e resultados locais entram antes do corte", () => {
  const [ma, campinas, far, near] = addressSamples;
  assert.deepEqual(rankAddresses(addressSamples, {}, near.point), [
    near,
    far,
    campinas,
    ma,
  ]);
  const list = rankAddresses([...Array(8).fill(ma), near], { uf: "SP" });
  assert.equal(list.length, 6);
  assert.equal(list[0], near);
});

test("nome exato vem antes de correspondência parcial mais próxima na mesma cidade", () => {
  const near = {
    ...addressSamples[2],
    title: "Centro Empresarial Farol da Barra",
  };
  const exact = { ...addressSamples[3], title: "Farol da Barra" };
  assert.deepEqual(
    rankAddresses(
      [near, exact],
      { city: "São Paulo", uf: "SP" },
      near.point,
      "farol da barra",
    ),
    [exact, near],
  );
});

test("Trechos sem relatos combinam áreas sobrepostas sem tratar a rota como livre", () => {
  const { unreported } = require("../src/coverage");
  const path = [
    [0, 0],
    [0, 0.002],
  ];
  const all = unreported(path, []);
  assert.equal(all.length, 1);
  const gaps = unreported(path, [
    { p: [0, 0.001] },
    { p: [0, 0.0011] },
    { p: [1, 1] },
  ]);
  assert.equal(gaps.length, 2);
  assert.equal(Math.round(gaps[0][1]), 86);
  assert.equal(Math.round(gaps[1][0]), 147);
  assert.equal(gaps[1][1], all[0][1]);
});
test("Alterar barreiras dispara desvios mesmo sem teto de inclinação", async () => {
  const record = { type: "Escada", p: [-23.555, -46.66] };
  const signal = new AbortController().signal;
  const check = async (via) => [
    { ...hillRoute, path: [hillRoute.path[0], via, hillRoute.path[1]] },
  ];
  assert.equal(
    (await detours([hillRoute], null, [record], [], signal, check)).extra
      .length,
    0,
  );
  const { extra } = await detours(
    [hillRoute],
    null,
    [record],
    ["Escada"],
    signal,
    check,
  );
  assert.ok(extra.length >= 2);
  assert.equal(
    rank([hillRoute, ...extra], [record], ["Escada"])[0].priority.length,
    0,
  );
});
test("Preferir plano busca desvio sem relaxar limite explícito", () => {
  const { needsDetour } = require("../src/detours");
  const [result] = rank([hillRoute], [], []);
  assert.equal(needsDetour(result, null, ["Ladeira"]), true);
  assert.equal(needsDetour(result, 12, []), false);
  assert.equal(needsDetour(undefined, 3, []), true);
});
test("Confiança mede evidência e não ausência de obstáculos", () => {
  const { confidence } = require("../src/coverage");
  const o = { p: a0, shared: true, confirmations: 2 };
  const route = { path: [a0, [-13.0001, -38.5]], terrain: { peak: 3 } };
  const result = { route, alerts: [o], priority: [o] };
  assert.equal(confidence(result, false, false).level, "Em análise");
  assert.equal(confidence(result, true, true).level, "Baixa");
  assert.equal(confidence(result, true, false).level, "Alta");
  assert.equal(
    confidence({ ...result, alerts: [] }, true, false).level,
    "Baixa",
  );
  assert.equal(
    confidence({ ...result, route: { ...route, terrain: null } }, true, false)
      .level,
    "Baixa",
  );
  route.path[1] = [-13.001, -38.5];
  assert.equal(confidence(result, true, false).level, "Moderada");
  o.disputes = 1;
  assert.equal(confidence(result, true, false).level, "Baixa");
});
test("Diagnóstico rejeita campos livres e limita repetições", (t) => {
  const handler = require("../api/diagnostics");
  const log = t.mock.method(console, "error", () => {});
  const send = (body) =>
    handler(
      {
        headers: { origin: "https://rotaacessivel.vercel.app" },
        method: "POST",
        body,
      },
      { status: (n) => ({ end: () => n }) },
    );
  const entry = { code: "route", platform: "android" };
  assert.equal(send({ ...entry, address: "local" }), 400);
  assert.equal(send({ ...entry, code: "texto livre" }), 400);
  assert.equal(send(entry), 204);
  assert.equal(send(entry), 204);
  assert.equal(log.mock.callCount(), 1);
});
