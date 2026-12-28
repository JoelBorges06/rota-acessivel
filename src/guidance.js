const { track, locate, slopeSegments } = require("./routing");

function walkingOptions(routes) {
  if (!Array.isArray(routes)) return [];
  const options = [];
  for (const route of routes) {
    const points = route?.geometry?.coordinates;
    if (
      !Array.isArray(points) ||
      points.length < 2 ||
      !points.every(
        (p) =>
          Array.isArray(p) &&
          Number.isFinite(p[0]) &&
          Number.isFinite(p[1]) &&
          Math.abs(p[0]) <= 180 &&
          Math.abs(p[1]) <= 90,
      ) ||
      !Number.isFinite(route.distance) ||
      route.distance <= 0 ||
      !Number.isFinite(route.duration) ||
      route.duration < 0 ||
      !Array.isArray(route.legs) ||
      !route.legs.length ||
      !route.legs.every(
        (leg) =>
          Array.isArray(leg?.steps) &&
          leg.steps.every(
            (step) =>
              Number.isFinite(step?.distance) &&
              step.distance >= 0 &&
              typeof step.maneuver?.type === "string" &&
              (step.maneuver.modifier == null ||
                typeof step.maneuver.modifier === "string"),
          ),
      )
    )
      continue;
    if (!points.some((p) => p[0] !== points[0][0] || p[1] !== points[0][1]))
      continue;
    options.push({
      m: Math.round(route.distance),
      turns: turnsFromSteps(route.legs.flatMap((leg) => leg.steps)),
      min: Math.max(1, Math.round(route.duration / 60)),
      path: points.map(([lon, lat]) => [lat, lon]),
    });
  }
  return options;
}

function turnsFromSteps(steps) {
  const turns = [];
  let at = 0;
  for (const step of steps) {
    const { type, modifier, exit } = step.maneuver;
    const side = modifier?.endsWith("left")
      ? "esquerda"
      : modifier?.endsWith("right")
        ? "direita"
        : "";
    let instruction = "";
    if (type === "roundabout" || type === "rotary") {
      instruction = exit
        ? "Na rotatória, pegue a saída número " + exit
        : "Entre na rotatória";
    } else if (
      [
        "turn",
        "end of road",
        "fork",
        "continue",
        "roundabout turn",
        "exit roundabout",
        "exit rotary",
        "new name",
        "merge",
        "on ramp",
        "off ramp",
      ].includes(type)
    ) {
      if (modifier === "uturn") instruction = "Faça o retorno";
      else if (side)
        instruction =
          (modifier.startsWith("slight") || type === "fork"
            ? "Mantenha-se à "
            : "Vire à ") + side;
    }
    if (instruction) {
      const street = typeof step.name === "string" ? step.name.trim() : "";
      turns.push({ at, instruction, ...(street ? { street } : {}) });
    }
    at += step.distance;
  }
  return turns;
}

function guidancePlan(route, items) {
  const events = (route.turns || []).map(({ at, instruction }) => ({
    at,
    text: instruction,
    turn: true,
  }));
  for (const item of items) {
    const { at, nearest } = locate(route.path, item.p);
    if (nearest <= 25)
      events.push({
        at,
        text: "relato de " + item.type.toLowerCase() + " nas proximidades",
      });
  }
  let at = 0;
  for (const part of slopeSegments(route)) {
    if (part.band === "unknown") break;
    if (part.band !== "flat") {
      const slope = part.direction > 0 ? "Subida" : "Descida";
      const level = part.band === "steep" ? "íngreme" : "moderada";
      events.push({
        at,
        text:
          slope +
          " " +
          level +
          " estimada em " +
          Math.round(part.grade) +
          " por cento",
      });
    }
    at += part.meters;
  }
  return events.sort((a, b) => a.at - b.at);
}

function guidanceUpdate(
  path,
  events,
  position,
  accuracy,
  spoken,
  fix = track(path, position),
  onAlert,
  advance = 45,
) {
  const { at, nearest, remaining, direct } = fix;
  if (accuracy > 30 || nearest > 25) return null;
  if (spoken.has("arrival")) return "";
  if (remaining <= 12 && nearest <= 12 && accuracy <= 15) {
    if (direct > 12) {
      if (spoken.has("mapped-end")) return "";
      spoken.add("mapped-end");
      return (
        "Fim da rota mapeada. Destino a cerca de " +
        Math.round(direct) +
        " metros em linha reta."
      );
    }
    spoken.add("arrival");
    return "Você chegou ao destino.";
  }
  const messages = [];
  const alerts = [];
  let pendingTurn = false;
  for (const e of events) {
    const gap = e.at - at;
    if (
      gap < -4 ||
      gap > (e.turn ? 35 : [25, 75, 100].includes(advance) ? advance : 45)
    )
      continue;
    // Match the maneuver panel even after the first advance cue was spoken.
    if (e.turn && pendingTurn) continue;
    if (e.turn) pendingTurn = true;
    const now = gap <= 9;
    const id = Math.round(e.at) + ":" + e.text;
    const key = e.turn && now ? id + ":now" : id;
    if (spoken.has(key)) continue;
    spoken.add(key);
    spoken.add(id);
    const distance = Math.max(10, Math.round(gap / 5) * 5);
    const prefix = now
      ? e.turn
        ? "Agora, "
        : "Atenção. "
      : "Em " + distance + " metros, ";
    messages.push(prefix + e.text + ".");
    if (!e.turn) alerts.push(prefix + e.text + ".");
  }
  if (alerts.length) onAlert?.(alerts.join(" "));
  return messages.join(" ");
}
module.exports = {
  walkingOptions,
  turnsFromSteps,
  guidancePlan,
  guidanceUpdate,
};
