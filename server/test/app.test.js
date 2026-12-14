const test = require("node:test");
const assert = require("node:assert/strict");
const app = require("../src/app");

test("public game data contains the complete periodic table and discovery catalog", async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/game-data`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.elements.length, 118);
  assert.equal(body.elements[0].symbol, "H");
  assert.equal(body.elements[117].symbol, "Og");
  assert.equal(body.elements.find((element) => element.symbol === "O").atomicNumber, 8);
  assert.equal(body.elements.find((element) => element.symbol === "Lr").atomicNumber, 103);
  assert.equal(body.elements.find((element) => element.symbol === "Og").atomicNumber, 118);
  assert.ok(body.discoveries.length > 0);
  assert.match(response.headers.get("cache-control"), /max-age/);
});

test("health is public and no account endpoints are exposed", async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const health = await fetch(`${baseUrl}/health`);
  const login = await fetch(`${baseUrl}/api/auth/login`, { method: "POST" });

  assert.deepEqual(await health.json(), { status: "ok" });
  assert.equal(health.headers.get("cache-control"), "no-store");
  assert.equal(login.status, 404);
});
