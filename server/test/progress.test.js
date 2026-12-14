const test = require("node:test");
const assert = require("node:assert/strict");
const catalog = require("../src/gameData");

test("guest progress accepts only known discoveries and derives level from XP", async () => {
  const { createEmptyProgress, sanitizeProgress } = await import("../../client/src/progress.js");
  const restored = sanitizeProgress({
    ...createEmptyProgress(),
    discoveredElements: ["H", "INVALID", "H"],
    discoveredCompounds: ["water", "not-a-recipe"],
    xp: 225,
    level: 99,
    coins: 25,
    settings: { sound: false, showHints: true },
  }, catalog);

  assert.deepEqual(restored.discoveredElements, ["H"]);
  assert.deepEqual(restored.discoveredCompounds, ["water"]);
  assert.equal(restored.level, 3);
  assert.equal(restored.settings.sound, false);
});

test("combining a new recipe rewards it once and records both elements", async () => {
  const { combineElements, createEmptyProgress } = await import("../../client/src/progress.js");
  const first = combineElements(createEmptyProgress(), ["H", "O"], catalog);

  assert.equal(first.result.status, "new");
  assert.deepEqual(new Set(first.progress.discoveredElements), new Set(["H", "O"]));
  assert.deepEqual(first.progress.discoveredCompounds, ["water"]);
  assert.equal(first.progress.xp, 30);

  const repeated = combineElements(first.progress, ["O", "H"], catalog);
  assert.equal(repeated.result.status, "known");
  assert.equal(repeated.progress.xp, first.progress.xp);
  assert.equal(repeated.progress.coins, first.progress.coins);
});

test("the same element can be picked twice to discover a molecule", async () => {
  const { combineElements, createEmptyProgress } = await import("../../client/src/progress.js");
  const result = combineElements(createEmptyProgress(), ["H", "H"], catalog);

  assert.equal(result.result.status, "new");
  assert.equal(result.result.discovery.name, "Hydrogen gas");
  assert.equal(result.result.discovery.formula, "H₂");
  assert.deepEqual(result.progress.discoveredElements, ["H"]);
});

test("every accepted mix makes its recipe once the needed creations are owned", async () => {
  const { acceptedMixes, combineElements, createEmptyProgress } = await import("../../client/src/progress.js");
  const symbols = new Set(catalog.elements.map((element) => element.symbol));
  for (const discovery of catalog.discoveries) {
    for (const mix of acceptedMixes(discovery)) {
      const progress = { ...createEmptyProgress(), discoveredCompounds: mix.filter((token) => !symbols.has(token)) };
      const outcome = combineElements(progress, mix, catalog);
      assert.equal(outcome.result.status, "new", `${mix.join("+")} should make ${discovery.name}`);
      assert.equal(outcome.result.discovery.id, discovery.id, `${mix.join("+")} should make ${discovery.name}`);
    }
  }
});

test("creation-only compounds can't be built from bare atoms", async () => {
  const { combineElements, createEmptyProgress } = await import("../../client/src/progress.js");
  const carbonicAcid = catalog.discoveries.find((discovery) => discovery.id === "carbonic-acid");
  const atoms = carbonicAcid.elements.map((element) => element.symbol);
  assert.equal(combineElements(createEmptyProgress(), atoms, catalog).result.status, "unknown");
});

test("creations can be mixed only after you have made them, and earn a bonus", async () => {
  const { combineElements, createEmptyProgress } = await import("../../client/src/progress.js");
  const notYet = combineElements(createEmptyProgress(), ["Na", "water"], catalog);
  assert.equal(notYet.result.status, "unknown");

  const withWater = combineElements(createEmptyProgress(), ["H", "H", "O"], catalog).progress;
  const lye = combineElements(withWater, ["water", "Na"], catalog);
  assert.equal(lye.result.status, "new");
  assert.equal(lye.result.discovery.id, "sodium-hydroxide");
  assert.ok(lye.progress.discoveredElements.includes("Na"));
  assert.equal(lye.progress.xp - withWater.xp, 20 + 5 + 10);
});

test("every recipe can be reached by building up from elements", async () => {
  const { acceptedMixes } = await import("../../client/src/progress.js");
  const symbols = new Set(catalog.elements.map((element) => element.symbol));
  const reachable = new Set();
  let grew = true;
  while (grew) {
    grew = false;
    for (const discovery of catalog.discoveries) {
      if (reachable.has(discovery.id)) continue;
      if (acceptedMixes(discovery).some((mix) => mix.every((token) => symbols.has(token) || reachable.has(token)))) {
        reachable.add(discovery.id);
        grew = true;
      }
    }
  }
  const stuck = catalog.discoveries.filter((discovery) => !reachable.has(discovery.id)).map((discovery) => discovery.id);
  assert.deepEqual(stuck, []);
});

test("creation mixes only name real elements and recipes", () => {
  const symbols = new Set(catalog.elements.map((element) => element.symbol));
  const ids = new Set(catalog.discoveries.map((discovery) => discovery.id));
  for (const [id, routes] of Object.entries(catalog.creationRoutes)) {
    assert.ok(ids.has(id), `${id} is not a recipe`);
    for (const route of routes) {
      assert.ok(route.some((token) => ids.has(token)), `${id}: ${route.join("+")} should use at least one creation`);
      for (const token of route) assert.ok(symbols.has(token) || ids.has(token), `${id}: unknown ingredient ${token}`);
    }
  }
});

test("three ingredients can match a full formula", async () => {
  const { combineElements, createEmptyProgress } = await import("../../client/src/progress.js");
  const result = combineElements(createEmptyProgress(), ["H", "H", "O"], catalog);

  assert.equal(result.result.status, "new");
  assert.equal(result.result.discovery.name, "Water");
  assert.deepEqual(new Set(result.progress.discoveredElements), new Set(["H", "O"]));
});

test("no two recipes share an accepted mix, and every mix fits on the desk", async () => {
  const { acceptedMixes } = await import("../../client/src/progress.js");
  const owners = new Map();
  for (const discovery of catalog.discoveries) {
    for (const mix of acceptedMixes(discovery)) {
      assert.ok(mix.length >= 2 && mix.length <= 6, `${discovery.id} mix ${mix.join("+")} must use 2 to 6 tiles`);
      const key = [...mix].sort().join("+");
      assert.ok(!owners.has(key) || owners.get(key) === discovery.id, `${key} is claimed by both ${owners.get(key)} and ${discovery.id}`);
      owners.set(key, discovery.id);
    }
  }
});

test("right elements in the wrong amounts are reported as a near miss", async () => {
  const { combineElements, createEmptyProgress } = await import("../../client/src/progress.js");
  const close = combineElements(createEmptyProgress(), ["C", "C", "O"], catalog);
  assert.equal(close.result.status, "unknown");
  assert.equal(close.result.nearMiss, true);

  const miss = combineElements(createEmptyProgress(), ["He", "Ne"], catalog);
  assert.equal(miss.result.status, "unknown");
  assert.equal(miss.result.nearMiss, false);
});

test("missions and achievements unlock from discovery counts", async () => {
  const { ACHIEVEMENTS, createEmptyProgress, updateMilestones } = await import("../../client/src/progress.js");
  const progress = updateMilestones({
    ...createEmptyProgress(),
    discoveredElements: Array.from({ length: 30 }, (_, index) => catalog.elements[index].symbol),
    discoveredCompounds: catalog.discoveries.slice(0, 50).map((discovery) => discovery.id),
  }, catalog);

  assert.deepEqual(new Set(progress.achievements), new Set(ACHIEVEMENTS.map((achievement) => achievement.id)));
  assert.ok(progress.completedMissions.includes("thirty-elements"));
  assert.ok(progress.completedMissions.includes("fifty-compounds"));
  assert.ok(!progress.completedMissions.includes("seventy-five-compounds"));
});

test("every mission and achievement can be reached with the recipes in the game", async () => {
  const { ACHIEVEMENTS } = await import("../../client/src/progress.js");
  const reachable = {
    elements: new Set(catalog.discoveries.filter((discovery) => !discovery.creationOnly).flatMap((discovery) => discovery.elements.map((element) => element.symbol))).size,
    compounds: catalog.discoveries.length,
  };
  for (const goal of [...catalog.missions, ...ACHIEVEMENTS]) {
    assert.ok(goal.target <= reachable[goal.kind], `${goal.id} needs ${goal.target} ${goal.kind}, only ${reachable[goal.kind]} exist`);
  }
});

test("every recipe has a known reaction style and colour, and every style is used", () => {
  const ids = new Set(catalog.discoveries.map((discovery) => discovery.id));
  const used = new Set();
  for (const discovery of catalog.discoveries) {
    assert.ok(catalog.REACTION_STYLES.includes(discovery.reaction.style), `${discovery.id} has unknown style ${discovery.reaction.style}`);
    assert.match(discovery.reaction.color, /^#[0-9a-f]{6}$/i, `${discovery.id} needs a hex colour`);
    used.add(discovery.reaction.style);
  }
  assert.deepEqual(used, new Set(catalog.REACTION_STYLES));
  assert.ok(ids.size === catalog.discoveries.length);
});
