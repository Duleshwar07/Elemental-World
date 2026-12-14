export const SAVE_KEY = "elemental-world-save-v1";
export const SAVE_VERSION = 1;

export const ACHIEVEMENTS = [
  { id: "first-discovery", name: "First discovery", description: "Discover your first element.", kind: "elements", target: 1 },
  { id: "explorer-10", name: "Curious explorer", description: "Discover 10 elements.", kind: "elements", target: 10 },
  { id: "compound-maker-5", name: "Compound collector", description: "Make 5 compounds.", kind: "compounds", target: 5 },
  { id: "explorer-20", name: "Seasoned explorer", description: "Discover 20 elements.", kind: "elements", target: 20 },
  { id: "compound-maker-20", name: "Recipe keeper", description: "Make 20 compounds.", kind: "compounds", target: 20 },
  { id: "explorer-30", name: "Element ace", description: "Discover 30 elements.", kind: "elements", target: 30 },
  { id: "compound-maker-50", name: "Compound champion", description: "Make 50 compounds.", kind: "compounds", target: 50 },
];

export function createEmptyProgress() {
  return {
    version: SAVE_VERSION,
    discoveredElements: [],
    discoveredCompounds: [],
    level: 1,
    xp: 0,
    coins: 0,
    completedMissions: [],
    achievements: [],
    settings: { sound: true, showHints: true },
  };
}

function uniqueKnownIds(value, knownIds) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id) => typeof id === "string" && knownIds.has(id)))];
}

export function sanitizeProgress(value, catalog) {
  if (!value || typeof value !== "object" || Array.isArray(value) || value.version !== SAVE_VERSION) {
    throw new Error("This file is not a supported Elemental World save.");
  }
  const elementIds = new Set(catalog.elements.map((element) => element.symbol));
  const compoundIds = new Set(catalog.discoveries.map((discovery) => discovery.id));
  const missionIds = new Set(catalog.missions.map((mission) => mission.id));
  const achievementIds = new Set(ACHIEVEMENTS.map((achievement) => achievement.id));
  const safeInt = (input, fallback, max) => Number.isSafeInteger(input) && input >= 0 ? Math.min(input, max) : fallback;
  const settings = value.settings && typeof value.settings === "object" ? value.settings : {};
  const progress = {
    version: SAVE_VERSION,
    discoveredElements: uniqueKnownIds(value.discoveredElements, elementIds),
    discoveredCompounds: uniqueKnownIds(value.discoveredCompounds, compoundIds),
    level: 1,
    xp: safeInt(value.xp, 0, 100000000),
    coins: safeInt(value.coins, 0, 100000000),
    completedMissions: uniqueKnownIds(value.completedMissions, missionIds),
    achievements: uniqueKnownIds(value.achievements, achievementIds),
    settings: {
      sound: typeof settings.sound === "boolean" ? settings.sound : true,
      showHints: typeof settings.showHints === "boolean" ? settings.showHints : true,
    },
  };
  progress.level = Math.floor(progress.xp / 100) + 1;
  return progress;
}

export function loadProgress(catalog) {
  try {
    const saved = window.localStorage.getItem(SAVE_KEY);
    if (!saved) return { progress: createEmptyProgress(), notice: "" };
    return { progress: sanitizeProgress(JSON.parse(saved), catalog), notice: "" };
  } catch (error) {
    return {
      progress: createEmptyProgress(),
      notice: `Your saved progress could not be loaded: ${error.message}`,
    };
  }
}

export function updateMilestones(progress, catalog) {
  const completedMissions = new Set(progress.completedMissions);
  const achievements = new Set(progress.achievements);
  const stats = {
    elements: progress.discoveredElements.length,
    compounds: progress.discoveredCompounds.length,
  };
  for (const mission of catalog.missions) {
    if (stats[mission.kind] >= mission.target && !completedMissions.has(mission.id)) {
      completedMissions.add(mission.id);
      progress.coins += mission.reward;
    }
  }
  for (const achievement of ACHIEVEMENTS) {
    if (stats[achievement.kind] >= achievement.target) achievements.add(achievement.id);
  }
  progress.completedMissions = [...completedMissions];
  progress.achievements = [...achievements];
  progress.level = Math.floor(progress.xp / 100) + 1;
  return progress;
}

const mixKey = (tokens) => [...tokens].sort().join("+");

// Every ingredient list that makes this recipe. Ingredients are element symbols ("Na") or the ids of
// compounds the player has already created ("water"). Creation-only recipes can't be built from bare atoms.
export function acceptedMixes(item) {
  const atomMixes = item.creationOnly ? [] : [item.elements.map((element) => element.symbol), ...(item.combinations || [])];
  return [...atomMixes, ...(item.routes || [])];
}

// Ingredients may be element symbols or ids of compounds already in the player's collection.
export function combineElements(progress, ingredients, catalog) {
  const knownSymbols = new Set(catalog.elements.map((element) => element.symbol));
  const owned = new Set(progress.discoveredCompounds);
  if (!Array.isArray(ingredients) || ingredients.length < 2 || ingredients.length > 6 || ingredients.some((token) => !knownSymbols.has(token) && !owned.has(token))) {
    return { progress, result: { status: "unknown" } };
  }
  const key = mixKey(ingredients);
  const discovery = catalog.discoveries.find((item) => acceptedMixes(item).some((mix) => mixKey(mix) === key));
  if (!discovery) {
    // Near miss: the right kinds of ingredients, but not the right amounts.
    const kinds = mixKey(new Set(ingredients));
    const nearMiss = catalog.discoveries.some((item) => acceptedMixes(item).some((mix) => mixKey(new Set(mix)) === kinds));
    return { progress, result: { status: "unknown", nearMiss } };
  }
  if (progress.discoveredCompounds.includes(discovery.id)) {
    return { progress, result: { status: "known", discovery } };
  }

  const knownElements = new Set(progress.discoveredElements);
  for (const token of ingredients) if (knownSymbols.has(token)) knownElements.add(token);
  const discoveredCompounds = [...progress.discoveredCompounds, discovery.id];
  const discoveredElementCount = knownElements.size - progress.discoveredElements.length;
  const usedCreation = ingredients.some((token) => owned.has(token));
  const next = {
    ...progress,
    discoveredElements: [...knownElements],
    discoveredCompounds,
    // Building on your own creations is worth a little extra.
    xp: progress.xp + 20 + discoveredElementCount * 5 + (usedCreation ? 10 : 0),
    coins: progress.coins + 10 + discoveredElementCount * 2 + (usedCreation ? 5 : 0),
  };
  return {
    progress: updateMilestones(next, catalog),
    result: { status: "new", discovery },
  };
}
