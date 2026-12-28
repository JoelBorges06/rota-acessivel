// Run against a built site. Intercept all auth, storage and address requests.
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const base = process.env.ROTA_UI_URL || "http://127.0.0.1:3000";
async function main() {
  const b = await chromium.launch({
    executablePath:
      process.env.ROTA_BROWSER ||
      (process.platform === "win32"
        ? process.env.ProgramFiles +
          "/BraveSoftware/Brave-Browser/Application/brave.exe"
        : "/usr/bin/google-chrome"),
    args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
  });
  try {
    const p = await b.newPage({
      viewport: { width: 390, height: 820 },
      isMobile: true,
      hasTouch: true,
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    p.setDefaultTimeout(20000);
    const errors = [],
      calls = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const user = {
      id: "11111111-1111-4111-8111-111111111111",
      email: "teste@example.invalid",
      identities: [{ provider: "email" }],
      user_metadata: {},
      app_metadata: { provider: "email" },
    };
    const jwt = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
    const session = {
      access_token: [
        jwt({ alg: "HS256", typ: "JWT" }),
        jwt({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 }),
        "YWJj",
      ].join("."),
      user,
      refresh_token: "mock",
      expires_in: 3600,
      token_type: "bearer",
    };
    await p.route("**/*", (r) => {
      const u = new URL(r.request().url());
      const api = u.pathname.split("/").pop();
      if (u.pathname.startsWith("/auth/v1/")) {
        calls.push(api);
        return r.fulfill({
          json: ["verify", "token"].includes(api)
            ? session
            : api === "logout"
              ? {}
              : user,
        });
      }
      // A malformed dashboard response must not break navigation.
      if (u.pathname.startsWith("/rest/v1/"))
        return r.fulfill({
          json:
            r.request().postDataJSON().resource === "mobility"
              ? { profile: null }
              : [],
        });
      if (u.hostname === "photon.komoot.io" || u.pathname === "/api/geocode") {
        const name =
          u.searchParams.get("q") ||
          r.request().postDataJSON()?.q ||
          "Salvador";
        return r.fulfill({
          json: {
            features: [
              {
                geometry: {
                  coordinates: [name === "Barra" ? -38.52 : -38.51, -12.98],
                },
                properties: {
                  countrycode: "BR",
                  name,
                  city: "Salvador",
                  state: "Bahia",
                },
              },
            ],
          },
        });
      }
      if (u.origin === base && r.request().method() === "GET")
        return r.continue();
      return r.abort();
    });
    await p.addInitScript(() => {
      window.rotaJourney =
        window.rotaNative =
        window.rotaPreviewVoice =
        window.rotaVoiceControls =
          true;
      window.sent = [];
      window.ReactNativeWebView = {
        postMessage: (s) => {
          const d = JSON.parse(s);
          window.sent.push(d);
          if (d.type === "start")
            for (const status of ["ready", "fix"])
              setTimeout(
                () =>
                  window.dispatchEvent(
                    new CustomEvent("rota-position", {
                      detail: {
                        id: d.id,
                        status,
                        position: d.path[0],
                        accuracy: 4,
                        speed: 1,
                        heading: 30,
                      },
                    }),
                  ),
                150,
              );
        },
      };
    });
    await p.goto(base, { waitUntil: "domcontentloaded" });
    const click = (text) => p.getByText(text, { exact: true }).first().click();
    await p.locator("dialog.regions[open] .dismiss").click();
    const grip = p.locator(".grip");
    const handle = await grip.boundingBox();
    assert.ok(handle);
    const x = handle.x + handle.width / 2;
    await p.mouse.move(x, handle.y + 10);
    await p.mouse.down();
    await p.mouse.move(x, handle.y + 70, { steps: 4 });
    await p.mouse.up();
    assert.equal(await grip.getAttribute("aria-expanded"), "false");
    await grip.click();
    assert.equal(await grip.getAttribute("aria-expanded"), "true");
    await click("Conta");
    await click("Criar conta");
    async function fill() {
      await p.fill("#email", user.email);
      await p.fill("#password", "SenhaTeste.12345");
    }
    await fill();
    await click("Cadastrar");
    await p.fill("#signup-code", "123456");
    await click("Confirmar meu cadastro");
    await p.getByText("Conta · Conectada").waitFor();
    await p.getByRole("button", { name: "Sair" }).click();
    await fill();
    await click("Entrar");
    await p.getByText("Conta · Conectada").waitFor();
    for (const method of ["signup", "verify", "logout", "token"])
      assert.ok(calls.includes(method), method);
    console.log("Cadastro, código e login OK");
    for (const [i, name] of ["Centro", "Barra"].entries()) {
      const field = p.locator("#address-" + i);
      await field.fill(name);
      await p.getByRole("option").filter({ hasText: name }).first().click();
      assert.match(await field.inputValue(), new RegExp(name));
    }
    console.log("Origem e destino OK");
    await click("Voz da navegação");
    await p.getByRole("slider", { name: /Volume/ }).press("ArrowLeft");
    await p.getByRole("slider", { name: /Velocidade/ }).press("ArrowRight");
    await click("Testar voz");
    await p.getByText(/Testar exemplo em Salvador/).click();
    await p.getByText(/Confiança nos dados/).waitFor();
    const legend = p.locator(".slope-key button");
    assert.equal(await legend.getAttribute("aria-expanded"), "false");
    await legend.click();
    await p.locator(".slope-key span").first().waitFor();
    await legend.click();
    const cards = p.locator(".route-cards");
    await cards.waitFor();
    for (const width of [320, 390, 1200]) {
      await p.setViewportSize({ width, height: 790 });
      await p.evaluate((w) => {
        document.documentElement.classList.toggle("large-mode", w === 320);
        document.documentElement.classList.toggle("contrast-mode", w !== 390);
      }, width);
      assert.ok(
        await cards.evaluate((x) => x.scrollWidth <= x.clientWidth + 1),
      );
    }
    await p.setViewportSize({ width: 390, height: 820 });
    await p.evaluate(() =>
      document.documentElement.classList.remove("contrast-mode"),
    );
    assert.equal(await cards.locator('[aria-pressed="true"]').count(), 1);
    await p.locator(".overview").first().waitFor();
    await p.locator(".journey-options summary").click();
    await click("75 m");
    await p.getByText("Navegação simplificada", { exact: true }).click();
    await p.getByText(/Vibrar em curvas/).click();
    await click("Simular navegação");
    await p.locator(".drive.minimal").waitFor();
    await p.locator(".live-position.directional").waitFor();
    await click("Pausar");
    await click("Retomar");
    await p.locator('input[aria-label="Progresso da simulação"]').press("End");
    await p.getByText(/Simulação concluída/).waitFor();
    await click("Encerrar");
    assert.ok(
      await p.evaluate(
        () =>
          !window.sent.some((d) => d.type === "start") &&
          window.sent.some(
            (d) =>
              d.type === "preview-voice" &&
              d.volume === 0.9 &&
              d.speechRate === 1.1,
          ),
      ),
    );
    await click("Iniciar navegação");
    await p.locator(".live-position.directional").waitFor();
    assert.ok(
      await p.evaluate(() =>
        window.sent.some(
          (d) =>
            d.type === "start" &&
            d.advance === 75 &&
            d.haptic &&
            d.volume === 0.9 &&
            d.speechRate === 1.1,
        ),
      ),
    );
    await p.context().setOffline(true);
    await p.getByText(/Rota carregada, sem recálculo/).waitFor();
    await p.context().setOffline(false);
    await click("Encerrar");
    await p.evaluate(() => {
      const key = "rota-interrompida-11111111-1111-4111-8111-111111111111";
      localStorage.setItem(key + "-options", JSON.stringify({ resume: true }));
      localStorage.setItem(
        key,
        JSON.stringify({
          start: [-12.98, -38.51],
          end: [-13, -38.52],
          time: Date.now(),
        }),
      );
    });
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.locator("dialog.regions[open] .dismiss").click();
    await click("Retomar trajeto");
    await p.waitForFunction(
      () =>
        Array.from(document.querySelectorAll("button")).some(
          (b) => b.textContent.includes("Calcular rota") && !b.disabled,
        ) &&
        !localStorage.getItem(
          "rota-interrompida-11111111-1111-4111-8111-111111111111",
        ),
    );
    assert.deepEqual(errors, []);
    console.log("Confiança, voz, simulação e navegação OK");
  } finally {
    await b.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
