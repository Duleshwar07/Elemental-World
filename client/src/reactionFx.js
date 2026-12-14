// Canvas particle engine for the full-screen reaction "movie".
//
// Timeline (ms): atoms fly in from their tiles (gather) -> spiral together while energy is sucked
// inward (fuse) -> the big moment at timing.burst (explode / burn / glow / known / fizzle)
// -> fade out by timing.done. Speeds are in px per 60fps frame and scaled by the real frame time.

const TAU = Math.PI * 2;
const WHITE = [255, 255, 255];
const BLACK = [0, 0, 0];

export const CATEGORY_COLORS = {
  "alkali metal": "#ff8a65",
  "alkaline earth metal": "#ffc857",
  "transition metal": "#6ec6ff",
  "post-transition metal": "#4dd4ac",
  metalloid: "#c3e86a",
  nonmetal: "#7ee08f",
  halogen: "#f783ac",
  "noble gas": "#b197fc",
};

const hexToRgb = (hex) => {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rgba = (c, alpha) => `rgba(${c[0] | 0}, ${c[1] | 0}, ${c[2] | 0}, ${alpha})`;
const clamp01 = (value) => Math.max(0, Math.min(1, value));
const rand = (min, max) => min + Math.random() * (max - min);
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Colour of a fire particle as it ages (0 = just born, 1 = burnt out): white-hot -> yellow -> reaction colour -> red -> soot.
function fireColor(fx, age) {
  const stops = [[0, WHITE], [0.12, [255, 240, 170]], [0.32, fx], [0.62, [255, 80, 30]], [1, [50, 28, 25]]];
  for (let index = 1; index < stops.length; index += 1) {
    if (age <= stops[index][0]) {
      const [start, from] = stops[index - 1];
      const [end, to] = stops[index];
      return mix(from, to, (age - start) / (end - start));
    }
  }
  return stops[stops.length - 1][1];
}

// Soft round glow sprites, cached per (quantised) colour, so hundreds of particles draw quickly.
const spriteCache = new Map();
function glowSprite(color) {
  const c = color.map((channel) => Math.min(255, Math.round(channel / 8) * 8));
  const key = c.join(",");
  let sprite = spriteCache.get(key);
  if (!sprite) {
    sprite = document.createElement("canvas");
    sprite.width = sprite.height = 64;
    const context = sprite.getContext("2d");
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, rgba(mix(c, WHITE, 0.35), 1));
    gradient.addColorStop(0.25, rgba(c, 0.85));
    gradient.addColorStop(0.6, rgba(c, 0.25));
    gradient.addColorStop(1, rgba(c, 0));
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
    if (spriteCache.size > 600) spriteCache.clear();
    spriteCache.set(key, sprite);
  }
  return sprite;
}
function drawGlow(context, color, x, y, radius, alpha) {
  if (alpha <= 0.003 || radius <= 0.5) return;
  context.globalAlpha = Math.min(1, alpha);
  context.drawImage(glowSprite(color), x - radius, y - radius, radius * 2, radius * 2);
}

function drawSphere(context, x, y, radius, color) {
  if (radius <= 0.5) return;
  const gradient = context.createRadialGradient(x - radius * 0.35, y - radius * 0.4, radius * 0.08, x, y, radius);
  gradient.addColorStop(0, "#ffffff");
  gradient.addColorStop(0.35, rgba(mix(color, WHITE, 0.25), 1));
  gradient.addColorStop(0.85, rgba(mix(color, BLACK, 0.3), 1));
  gradient.addColorStop(1, rgba(mix(color, BLACK, 0.5), 1));
  context.globalAlpha = 1;
  context.fillStyle = gradient;
  context.beginPath();
  context.arc(x, y, radius, 0, TAU);
  context.fill();
}

function drawLabel(context, text, x, y, size, color, alpha = 1) {
  if (!text || alpha <= 0) return;
  context.globalAlpha = alpha;
  context.fillStyle = color;
  context.font = `900 ${size}px "Nunito Variable", "Segoe UI", sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, x, y + size * 0.04);
}

export function startReactionFx(canvas, reaction) {
  const context = canvas.getContext("2d");
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = window.innerWidth;
  const height = window.innerHeight;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  const { kind, timing } = reaction;
  const fx = hexToRgb(reaction.color);
  const cx = width / 2;
  const cy = height / 2;
  const scale = Math.min(1, Math.max(0.6, Math.min(width, height) / 800));
  const gatherEnd = Math.min(560, timing.burst * 0.55);
  const coreSize = 46 * scale;

  const atoms = reaction.atoms.map((atom, index) => {
    const angle = (index / reaction.atoms.length) * TAU - Math.PI / 2;
    const start = { x: cx + atom.x, y: cy + atom.y };
    const orbit = { x: cx + Math.cos(angle) * 80 * scale, y: cy + Math.sin(angle) * 80 * scale };
    const dx = orbit.x - start.x;
    const dy = orbit.y - start.y;
    const bend = (index % 2 ? 1 : -1) * 0.35;
    return {
      ...atom,
      angle,
      color: hexToRgb(atom.color || CATEGORY_COLORS[atom.category] || "#8fa3ad"),
      start,
      orbit,
      control: { x: (start.x + orbit.x) / 2 - dy * bend, y: (start.y + orbit.y) / 2 + dx * bend },
      x: start.x,
      y: start.y,
    };
  });

  const hot = []; // additive, light-emitting particles (fire, sparks, trails)
  const smoke = []; // normal blending, dark puffs
  const rings = [];
  let burstDone = false;
  let flash = 0;
  let shake = 0;
  let previous = performance.now();
  const began = previous;
  let frame = 0;

  const addHot = (particle) => hot.push({ age: 0, drag: 0.94, gravity: 0, grow: 1, type: "glow", ...particle });
  const addSmoke = (particle) => smoke.push({ age: 0, drag: 0.96, rise: -0.25, grow: 1.012, ...particle });

  function burst() {
    burstDone = true;
    if (kind === "explode") {
      flash = 1;
      shake = 22 * scale;
      for (let index = 0; index < 200; index += 1) {
        const angle = rand(0, TAU);
        const speed = rand(3, 13) * scale;
        addHot({ type: "fire", x: cx, y: cy, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, size: rand(12, 34) * scale, grow: 1.02, drag: 0.9, life: rand(450, 1100), strength: 0.32 });
      }
      for (let index = 0; index < 110; index += 1) {
        const angle = rand(0, TAU);
        const speed = rand(6, 20) * scale;
        addHot({ type: "spark", x: cx, y: cy, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 2, size: rand(1.5, 3.2), drag: 0.955, gravity: 0.28, life: rand(500, 1300) });
      }
      for (let index = 0; index < 70; index += 1) {
        const angle = rand(0, TAU);
        const speed = rand(1, 5.5) * scale;
        addSmoke({ x: cx, y: cy, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, size: rand(30, 64) * scale, life: rand(1300, 2100), age: -rand(80, 260), shade: rand(45, 80) });
      }
      rings.push({ age: 0, life: 650, radius: 480 * scale, width: 7, color: mix(fx, WHITE, 0.5) });
      rings.push({ age: -110, life: 800, radius: 330 * scale, width: 4, color: fx });
    } else if (kind === "burn") {
      flash = 0.35;
      for (let index = 0; index < 90; index += 1) {
        const angle = rand(0, TAU);
        const speed = rand(3, 8) * scale;
        addHot({ type: "fire", x: cx, y: cy, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, size: rand(14, 30) * scale, grow: 1.01, drag: 0.88, life: rand(300, 600) });
      }
      rings.push({ age: 0, life: 500, radius: 220 * scale, width: 8, color: fx });
    } else if (kind === "glow" || kind === "known") {
      const count = kind === "glow" ? 70 : 30;
      for (let index = 0; index < count; index += 1) {
        const angle = rand(0, TAU);
        const speed = rand(0.6, kind === "glow" ? 3.2 : 2.2) * scale;
        addHot({ type: "twinkle", x: cx, y: cy, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, size: rand(1.6, 3.6), drag: 0.985, life: rand(900, 1700), phase: rand(0, TAU) });
      }
      rings.push({ age: 0, life: 900, radius: 260 * scale, width: 5, color: mix(fx, WHITE, 0.4), soft: true });
      rings.push({ age: -260, life: 1000, radius: 340 * scale, width: 3, color: fx, soft: true });
    } else {
      // Fizzle: a few weak sparks drop, some grey puffs, and the core sputters out.
      for (let index = 0; index < 18; index += 1) {
        const angle = rand(-Math.PI, 0);
        const speed = rand(1, 3.5) * scale;
        addHot({ type: "spark", x: cx, y: cy, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, size: rand(1, 2), drag: 0.97, gravity: 0.2, life: rand(500, 900), dim: 0.5 });
      }
      for (let index = 0; index < 9; index += 1) {
        addSmoke({ x: cx + rand(-20, 20), y: cy + rand(-10, 10), vx: rand(-1, 1), vy: rand(-1.5, -0.4), size: rand(26, 48) * scale, life: rand(900, 1500), age: -index * 50, shade: rand(150, 185) });
      }
    }
  }

  function tick(now) {
    const dt = Math.min(34, now - previous);
    previous = now;
    const k = dt / 16.667;
    const t = now - began;

    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    if (shake > 0.3) {
      context.translate(rand(-shake, shake), rand(-shake, shake));
      shake *= Math.pow(0.88, k);
    }

    // ---- Phase 1 & 2: atoms fly in, then spiral together while energy is pulled inward.
    if (t < timing.burst) {
      const fuse = clamp01((t - gatherEnd) / (timing.burst - gatherEnd));
      if (t > gatherEnd * 0.6) {
        const intake = kind === "explode" ? 2.5 : kind === "unknown" ? 0.6 : 1.4;
        for (let index = 0; index < intake * k; index += 1) {
          const angle = rand(0, TAU);
          const distance = rand(150, 280) * scale;
          const travel = Math.max(120, timing.burst - t);
          const speed = (distance / travel) * 16.667;
          addHot({ type: "streak", x: cx + Math.cos(angle) * distance, y: cy + Math.sin(angle) * distance, vx: -Math.cos(angle) * speed, vy: -Math.sin(angle) * speed, size: rand(1, 2.2), drag: 1, life: travel, color: kind === "unknown" ? [170, 160, 150] : mix(fx, WHITE, 0.3) });
        }
      }
      for (const atom of atoms) {
        let x;
        let y;
        if (t < gatherEnd) {
          const u = easeInOutCubic(clamp01(t / gatherEnd));
          const inv = 1 - u;
          x = inv * inv * atom.start.x + 2 * inv * u * atom.control.x + u * u * atom.orbit.x;
          y = inv * inv * atom.start.y + 2 * inv * u * atom.control.y + u * u * atom.orbit.y;
        } else {
          const spin = atom.angle + Math.pow(fuse, 1.6) * TAU * 1.6;
          const radius = 80 * scale * Math.pow(1 - fuse, 1.3);
          x = cx + Math.cos(spin) * radius;
          y = cy + Math.sin(spin) * radius;
        }
        // Light trail behind each moving atom.
        addHot({ type: "glow", x: atom.x, y: atom.y, vx: 0, vy: 0, size: rand(8, 14) * scale, grow: 0.96, drag: 1, life: 260, color: atom.color, strength: 0.5 });
        atom.x = x;
        atom.y = y;
      }
    } else if (!burstDone) {
      burst();
    }

    // ---- The core: forms during the fuse, pops at the burst, then carries the formula.
    const fuse = clamp01((t - gatherEnd * 0.85) / (timing.burst - gatherEnd * 0.85));
    let coreRadius = 0;
    if (t < timing.burst) {
      coreRadius = coreSize * 0.75 * easeInOutCubic(fuse);
    } else if (kind === "unknown") {
      const after = clamp01((t - timing.burst) / 650);
      coreRadius = coreSize * 0.75 * (1 - easeInOutCubic(after)) * (1 + Math.sin(t * 0.06) * 0.08);
    } else {
      const after = (t - timing.burst) / 1000;
      const pop = Math.exp(-after * 7) * Math.sin(after * 22);
      coreRadius = coreSize * (1 + 0.35 * pop);
    }
    const coreColor = kind === "unknown" ? [165, 155, 145] : fx;
    let coreX = cx;
    let coreY = cy;
    if (kind === "explode" && t < timing.burst && fuse > 0.3) {
      const tremble = 5 * scale * fuse;
      coreX += rand(-tremble, tremble);
      coreY += rand(-tremble, tremble);
    }
    if (kind === "unknown" && t > timing.burst) coreX += Math.sin(t * 0.09) * 4;
    context.globalCompositeOperation = "lighter";
    drawGlow(context, coreColor, coreX, coreY, coreRadius * 3.4, kind === "unknown" ? 0.35 : 0.75);
    context.globalCompositeOperation = "source-over";

    if (kind === "burn" && coreRadius > 1) drawSphere(context, coreX, coreY, coreRadius, coreColor);

    // ---- Smoke (under everything else).
    context.globalCompositeOperation = "source-over";
    for (let index = smoke.length - 1; index >= 0; index -= 1) {
      const puff = smoke[index];
      puff.age += dt;
      if (puff.age < 0) continue;
      const life = puff.age / puff.life;
      if (life >= 1) { smoke.splice(index, 1); continue; }
      puff.vx *= Math.pow(puff.drag, k);
      puff.vy = puff.vy * Math.pow(puff.drag, k) + puff.rise * 0.04 * k;
      puff.x += puff.vx * k;
      puff.y += puff.vy * k;
      puff.size *= Math.pow(puff.grow, k);
      const shade = puff.shade;
      context.globalAlpha = 0.38 * Math.sin(Math.PI * Math.min(1, life * 1.4 + 0.08)) * (1 - life);
      context.drawImage(glowSprite([shade, shade, shade + 8]), puff.x - puff.size, puff.y - puff.size, puff.size * 2, puff.size * 2);
    }

    // ---- Light: everything below adds light (overlapping particles get brighter).
    context.globalCompositeOperation = "lighter";

    // Burn: a living flame column with embers, from the burst until shortly before the end.
    if (kind === "burn" && burstDone && t < timing.done - 450) {
      for (let index = 0; index < 15 * k; index += 1) {
        const spread = rand(-1, 1);
        addHot({ type: "fire", x: cx + spread * 52 * scale, y: cy + coreSize * (0.75 - Math.abs(spread) * 0.35) + rand(0, 10), vx: -spread * 0.6, vy: -rand(2.8, 5.6) * scale, size: rand(20, 42) * scale, grow: 0.982, drag: 0.985, life: rand(500, 900), wobble: rand(0, TAU), strength: 0.24 });
      }
      if (Math.random() < 0.6 * k) addHot({ type: "ember", x: cx + rand(-30, 30) * scale, y: cy - rand(0, 40) * scale, vx: rand(-0.6, 0.6), vy: -rand(1.4, 3.2) * scale, size: rand(1.2, 2.4), drag: 0.995, life: rand(900, 1600), wobble: rand(0, TAU) });
      if (Math.random() < 0.25 * k) addSmoke({ x: cx + rand(-20, 20), y: cy - 120 * scale, vx: rand(-0.4, 0.4), vy: -rand(0.8, 1.6), size: rand(26, 44) * scale, life: rand(1000, 1500), shade: rand(40, 60) });
    }

    // Glow: slowly turning light rays that swell up to the burst and linger.
    if (kind === "glow" && t > gatherEnd * 0.8) {
      const strength = clamp01((t - gatherEnd * 0.8) / (timing.burst - gatherEnd * 0.8 + 300)) * clamp01((timing.done - 250 - t) / 500);
      const rayLength = 330 * scale * (0.6 + 0.4 * strength);
      const gradient = context.createRadialGradient(cx, cy, 0, cx, cy, rayLength);
      gradient.addColorStop(0, rgba(mix(fx, WHITE, 0.3), 0.5 * strength));
      gradient.addColorStop(1, rgba(fx, 0));
      context.globalAlpha = 1;
      context.fillStyle = gradient;
      const turn = t * 0.00035;
      for (let index = 0; index < 14; index += 1) {
        const angle = turn + (index / 14) * TAU;
        const spread = 0.07 + 0.03 * Math.sin(t * 0.004 + index);
        context.beginPath();
        context.moveTo(cx, cy);
        context.lineTo(cx + Math.cos(angle - spread) * rayLength, cy + Math.sin(angle - spread) * rayLength);
        context.lineTo(cx + Math.cos(angle + spread) * rayLength, cy + Math.sin(angle + spread) * rayLength);
        context.closePath();
        context.fill();
      }
    }

    // Expanding shockwave / light rings.
    for (let index = rings.length - 1; index >= 0; index -= 1) {
      const ringFx = rings[index];
      ringFx.age += dt;
      if (ringFx.age < 0) continue;
      const life = ringFx.age / ringFx.life;
      if (life >= 1) { rings.splice(index, 1); continue; }
      const radius = ringFx.radius * easeOutCubic(life);
      // A soft wide halo plus a thin bright edge reads as a wave of light, not a drawn circle.
      context.strokeStyle = rgba(ringFx.color, 1);
      for (const [widthFactor, alphaFactor] of [[4, 0.12], [2, 0.22], [1, 0.7]]) {
        context.globalAlpha = (1 - life) * (ringFx.soft ? 0.6 : 1) * alphaFactor;
        context.lineWidth = Math.max(1, ringFx.width * widthFactor * (1 - life * 0.7) * scale);
        context.beginPath();
        context.arc(cx, cy, radius, 0, TAU);
        context.stroke();
      }
    }

    // Particles.
    for (let index = hot.length - 1; index >= 0; index -= 1) {
      const particle = hot[index];
      particle.age += dt;
      const life = particle.age / particle.life;
      if (life >= 1) { hot.splice(index, 1); continue; }
      const lastX = particle.x;
      const lastY = particle.y;
      particle.vx *= Math.pow(particle.drag, k);
      particle.vy = particle.vy * Math.pow(particle.drag, k) + particle.gravity * k;
      if (particle.wobble !== undefined) particle.vx += Math.sin(particle.age * 0.012 + particle.wobble) * 0.08 * k;
      particle.x += particle.vx * k;
      particle.y += particle.vy * k;
      particle.size *= Math.pow(particle.grow, k);
      if (particle.type === "fire") {
        drawGlow(context, fireColor(fx, life), particle.x, particle.y, particle.size, (particle.strength || 0.45) * (1 - life * 0.7));
      } else if (particle.type === "spark" || particle.type === "streak") {
        const color = particle.color || mix([255, 230, 150], fx, life);
        const alpha = (particle.dim || 1) * (particle.type === "streak" ? Math.min(1, life * 4) * 0.8 : 1 - life);
        // Short motion trail, capped so fast particles read as comets rather than needles.
        const dx = particle.x - lastX;
        const dy = particle.y - lastY;
        const length = Math.hypot(dx, dy) || 1;
        const tail = Math.min(length * 2.5, particle.type === "streak" ? 12 : 26) / length;
        context.globalAlpha = alpha;
        context.strokeStyle = rgba(color, 1);
        context.lineWidth = particle.size;
        context.lineCap = "round";
        context.beginPath();
        context.moveTo(particle.x - dx * tail, particle.y - dy * tail);
        context.lineTo(particle.x, particle.y);
        context.stroke();
        drawGlow(context, color, particle.x, particle.y, particle.size * 3, alpha * 0.6);
      } else if (particle.type === "twinkle") {
        const sparkle = Math.abs(Math.sin(particle.age * 0.012 + particle.phase)) * (1 - life);
        const color = mix(fx, WHITE, 0.5);
        drawGlow(context, color, particle.x, particle.y, particle.size * 4, sparkle * 0.9);
        context.globalAlpha = sparkle;
        context.strokeStyle = "#ffffff";
        context.lineWidth = 1;
        const arm = particle.size * 3.2 * sparkle;
        context.beginPath();
        context.moveTo(particle.x - arm, particle.y); context.lineTo(particle.x + arm, particle.y);
        context.moveTo(particle.x, particle.y - arm); context.lineTo(particle.x, particle.y + arm);
        context.stroke();
      } else if (particle.type === "ember") {
        const flicker = 0.6 + 0.4 * Math.sin(particle.age * 0.03 + particle.wobble);
        drawGlow(context, [255, 190, 90], particle.x, particle.y, particle.size * 3, (1 - life) * flicker);
      } else {
        drawGlow(context, particle.color || fx, particle.x, particle.y, particle.size, (particle.strength || 0.8) * (1 - life));
      }
    }

    context.globalCompositeOperation = "source-over";
    for (const atom of atoms) {
      if (t >= timing.burst) break;
      const fade = 1 - clamp01((fuse - 0.55) / 0.45);
      const size = 30 * scale * (1 - 0.6 * fuse);
      if (fade <= 0) continue;
      context.globalCompositeOperation = "lighter";
      drawGlow(context, atom.color, atom.x, atom.y, size * 2.2, 0.6 * fade);
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = fade;
      drawSphere(context, atom.x, atom.y, size, atom.color);
      drawLabel(context, atom.symbol, atom.x, atom.y, size * 0.95 * Math.min(1, 2.2 / Math.max(1, atom.symbol.length * 0.75)), "#10171e", fade);
    }
    if (coreRadius > 1) {
      if (kind !== "burn") drawSphere(context, coreX, coreY, coreRadius, coreColor);
      const reveal = clamp01((t - timing.burst - 80) / 260);
      const label = kind === "unknown" ? "?" : reaction.formula;
      const fontSize = Math.min(coreRadius * 0.72, (coreRadius * 1.7) / Math.max(1.6, (label || "").length * 0.55));
      drawLabel(context, label, coreX, coreY, fontSize, "#10171e", kind === "unknown" ? clamp01(fuse * 2 - 1) : reveal);
    }

    // ---- Flash of light at the big moment.
    if (flash > 0.01) {
      context.globalCompositeOperation = "lighter";
      const gradient = context.createRadialGradient(cx, cy, 0, cx, cy, Math.max(width, height) * 0.75);
      gradient.addColorStop(0, rgba(WHITE, flash));
      gradient.addColorStop(0.35, rgba(mix(fx, WHITE, 0.4), flash * 0.7));
      gradient.addColorStop(1, rgba(fx, 0));
      context.globalAlpha = 1;
      context.fillStyle = gradient;
      context.fillRect(-50, -50, width + 100, height + 100);
      flash *= Math.pow(0.86, k);
    }
    context.globalCompositeOperation = "source-over";
    context.globalAlpha = 1;

    if (t < timing.done) frame = requestAnimationFrame(tick);
  }

  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}
