const canvas = document.getElementById("sky");
const ctx = canvas.getContext("2d");
const dpr = Math.min(window.devicePixelRatio || 1, 2);

const elements = {
  recordStatus: document.getElementById("recordStatus"),
  timelineStatus: document.getElementById("timelineStatus"),
  musicStatus: document.getElementById("musicStatus"),
  clock: document.getElementById("clock"),
  toggleGrid: document.getElementById("toggleGrid"),
  skyColorTop: document.getElementById("skyColorTop"),
  skyColorBottom: document.getElementById("skyColorBottom"),
  moonPhase: document.getElementById("moonPhase"),
  moonAltitude: document.getElementById("moonAltitude"),
  moonAzimuth: document.getElementById("moonAzimuth"),
  groundGlow: document.getElementById("groundGlow"),
  windDirection: document.getElementById("windDirection"),
  windPower: document.getElementById("windPower"),
  enableSound: document.getElementById("enableSound"),
  musicFile: document.getElementById("musicFile"),
  playMusic: document.getElementById("playMusic"),
  pauseMusic: document.getElementById("pauseMusic"),
  clearMusic: document.getElementById("clearMusic"),
  fireworkProfile: document.getElementById("fireworkProfile"),
  primaryColor: document.getElementById("primaryColor"),
  secondaryColor: document.getElementById("secondaryColor"),
  launchAngle: document.getElementById("launchAngle"),
  launchVelocity: document.getElementById("launchVelocity"),
  explosionDelay: document.getElementById("explosionDelay"),
  particleCount: document.getElementById("particleCount"),
  trailDuration: document.getElementById("trailDuration"),
  sparkleIntensity: document.getElementById("sparkleIntensity"),
  launchNow: document.getElementById("launchNow"),
  simulateSpread: document.getElementById("simulateSpread"),
  startRecording: document.getElementById("startRecording"),
  stopRecording: document.getElementById("stopRecording"),
  playSequence: document.getElementById("playSequence"),
  pauseSequence: document.getElementById("pauseSequence"),
  resetSequence: document.getElementById("resetSequence"),
  timelineList: document.getElementById("timelineList"),
  shuffleTimeline: document.getElementById("shuffleTimeline"),
  normalizeTiming: document.getElementById("normalizeTiming"),
  eventOffset: document.getElementById("eventOffset"),
  eventName: document.getElementById("eventName"),
  updateEvent: document.getElementById("updateEvent"),
  duplicateEvent: document.getElementById("duplicateEvent"),
  deleteEvent: document.getElementById("deleteEvent"),
  snapToBeat: document.getElementById("snapToBeat"),
  loopPlayback: document.getElementById("loopPlayback"),
  exportSequence: document.getElementById("exportSequence"),
  exportCSV: document.getElementById("exportCSV"),
  importSequence: document.getElementById("importSequence"),
  importFile: document.getElementById("importFile"),
  totalEvents: document.getElementById("totalEvents"),
  sequenceDuration: document.getElementById("sequenceDuration"),
  syncPoints: document.getElementById("syncPoints"),
  instructionPreview: document.getElementById("instructionPreview"),
  generateStoryboard: document.getElementById("generateStoryboard"),
  storyboardDialog: document.getElementById("storyboardDialog"),
  storyboardContent: document.getElementById("storyboardContent"),
  loadSample: document.getElementById("loadSample"),
  playMusicButton: document.getElementById("playMusic"),
  remixButton: document.getElementById("remixButton"),
  armageddonButton: document.getElementById("armageddonButton"),
};

/**
 * Global runtime state shared across UI handlers, the render loop, and
 * narrative subsystems. Properties are grouped to minimise re-renders and
 * facilitate feature-specific helpers (timeline, audio, Armageddon mode, etc.).
 */
const state = {
  width: canvas.clientWidth,
  height: canvas.clientHeight,
  stars: [],
  skyGradientTop: elements.skyColorTop.value,
  skyGradientBottom: elements.skyColorBottom.value,
  moon: {
    phase: parseFloat(elements.moonPhase.value),
    altitude: parseFloat(elements.moonAltitude.value),
    azimuth: parseFloat(elements.moonAzimuth.value),
    pulse: 0,
    ringPulse: Math.random() * Math.PI * 2,
    beamPhase: Math.random() * Math.PI * 2,
    sparkles: [],
  },
  groundGlow: parseFloat(elements.groundGlow.value),
  windDirection: parseFloat(elements.windDirection.value),
  windPower: parseFloat(elements.windPower.value),
  showGrid: false,
  previewOverlays: [],
  activeFireworks: [],
  ambientParticles: [],
  sparks: [],
  sequence: [],
  selectedEventId: null,
  isRecording: false,
  recordingStart: 0,
  playback: {
    active: false,
    start: 0,
    offset: 0,
    pausedAt: 0,
    timers: [],
  },
  manualLaunchPoint: null,
  manualLaunchFade: 0,
  audioCtx: null,
  musicTrack: null,
  musicBuffer: null,
  autoResumeAudio: false,
  armageddon: {
    active: false,
    intensity: 0,
    asteroid: null,
    ships: [],
    dragon: null,
    wizard: null,
    debris: [],
    emotionalTimer: 0,
    narrationPhase: 0,
    nextFirework: 0,
    mushroom: null,
    fissures: [],
    shockwaves: [],
    snowflakes: [],
    iceShards: [],
    auroraPhase: 0,
  },
};

/**
 * Baseline physics constants used by projectiles and particle simulations.
 * Values are tuned for the stylised aesthetic rather than real-world accuracy.
 */
const physics = {
  gravity: 120,
  drag: 0.995,
  velocityScale: 8,
  particleScale: 4,
};

/**
 * Represents a single launched firework projectile. Handles its ballistic
 * ascent, optional fountain emission, and orchestration of the explosion
 * particle system once the detonation criteria are met.
 */
class Firework {
  constructor(settings) {
    this.settings = settings;
    this.profile = settings.profile;
    this.colorPrimary = settings.primaryColor;
    this.colorSecondary = settings.secondaryColor;
    const origin = settings.launchPoint ?? { x: state.width / 2, y: state.height };
    this.x = origin.x;
    this.y = origin.y;
    this.explosionDelay = settings.explosionDelay;
    this.time = 0;
    this.exploded = false;
    this.alive = true;
    this.trail = [];
    this.trailDuration = settings.trailDuration;
    this.sparkleIntensity = settings.sparkleIntensity;
    this.kind = settings.profile;
    this.secondaryPhase = false;
    this.emitterClock = 0;
    this.emitterInterval = 1 / 60;

    if (this.kind === "fountain") {
      this.isEmitter = true;
      this.positionEmitter();
    } else {
      const angle = (settings.launchAngle * Math.PI) / 180;
      const speed = settings.launchVelocity * physics.velocityScale;
      this.vx = Math.cos(angle) * speed * (Math.random() * 0.15 + 0.925);
      this.vy = -Math.sin(angle) * speed;
    }
  }

  /**
   * Repositions a fountain-style firework to its launch origin and neutralises
   * velocity so it can emit particles from a stationary point on the ground.
   */
  positionEmitter() {
    const origin = this.settings.launchPoint ?? { x: state.width / 2, y: state.height - 2 };
    this.x = origin.x;
    this.y = origin.y;
    this.vx = 0;
    this.vy = 0;
  }

  /**
   * Advances firework simulation by `dt` seconds. Applies wind, gravity, and
   * drag, records trail data, and triggers the explosion when appropriate.
   */
  update(dt) {
    if (!this.alive) return;

    if (this.isEmitter) {
      this.emitterClock += dt;
      if (this.emitterClock >= this.emitterInterval) {
        this.emitterClock = 0;
        const count = Math.floor(this.settings.particleCount / 10);
        for (let i = 0; i < count; i++) {
          const spread = (Math.PI / 3) + Math.random() * (Math.PI / 6);
          const angle = -Math.PI / 2 + (Math.random() - 0.5) * spread;
          const speed = (this.settings.launchVelocity * 0.6 + Math.random() * 40);
          const color = randomColorVariation(this.colorPrimary, 0.15);
          state.ambientParticles.push(
            new Particle(this.x + (Math.random() - 0.5) * 40, this.y, angle, speed, color, {
              life: 1.2 + Math.random() * 0.8,
              gravity: physics.gravity * 0.7,
              fade: 0.93,
              twinkle: this.sparkleIntensity,
              trail: 0.25,
              size: 2.2,
            }),
          );
        }
      }
      this.time += dt;
      if (this.time >= this.explosionDelay + 1.5) {
        this.alive = false;
      }
      return;
    }

    const wind = getWindVector();
    this.vx += wind.x * dt * 10;
    this.vy += wind.y * dt * 10;
    this.vy += physics.gravity * dt;

    this.vx *= physics.drag;
    this.vy *= physics.drag;

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    this.time += dt;
    this.trail.unshift({ x: this.x, y: this.y, life: this.trailDuration });
    if (this.trail.length > 24) this.trail.pop();

    if (!this.exploded && (this.time >= this.explosionDelay || this.vy >= 0)) {
      this.explode();
    }

    if (this.exploded && this.particles) {
      this.particles.forEach((particle) => particle.update(dt));
      this.particles = this.particles.filter((p) => p.alive);
      if (this.particles.length === 0) {
        this.alive = false;
      }
    }
  }

  /**
   * Converts the projectile into an explosion by seeding profile-specific
   * particles and playing the appropriate audio cue.
   */
  explode() {
    this.exploded = true;
    playExplosionSound(this.kind);
    this.particles = createExplosion(this);
  }

  /**
   * Renders the projectile, its trail, and active explosion particles onto the
   * provided 2D canvas context.
   */
  draw(ctx) {
    if (this.isEmitter) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = this.colorPrimary;
      ctx.beginPath();
      ctx.ellipse(this.x, this.y, 16, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (!this.exploded) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 1; i < this.trail.length; i++) {
        const p = this.trail[i - 1];
        const q = this.trail[i];
        const alpha = Math.max(0, 1 - i / this.trail.length);
        ctx.strokeStyle = applyAlpha(this.colorPrimary, alpha * 0.65);
        ctx.lineWidth = Math.max(1, 3 - i * 0.1);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
      }
      ctx.fillStyle = this.colorPrimary;
      ctx.beginPath();
      ctx.arc(this.x, this.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (this.particles) {
      for (const particle of this.particles) {
        particle.draw(ctx);
      }
    }
  }
}

/**
 * Represents a fragment within an explosion or secondary effect. Particles
 * support twinkling, fading, behaviour hooks (e.g., crossette splits), and
 * wind-aware motion to produce varied visual styles.
 */
class Particle {
  constructor(x, y, angle, speed, color, options = {}) {
    this.x = x;
    this.y = y;
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed;
    this.color = color;
    this.life = options.life ?? 2.2;
    this.fade = options.fade ?? 0.9;
    this.size = options.size ?? 3;
    this.gravity = options.gravity ?? physics.gravity * 0.6;
    this.twinkle = options.twinkle ?? 0.3;
    this.trail = options.trail ?? 0.4;
    this.time = 0;
    this.alive = true;
    this.spark = Math.random() * Math.PI * 2;
    this.behavior = options.behavior ?? null;
    this.secondary = options.secondary ?? null;
  }

  /**
   * Updates particle position, velocity, and lifecycle properties by `dt`
   * seconds. Applies wind drag, gravity, and optional behaviours.
   */
  update(dt) {
    if (!this.alive) return;
    this.time += dt;
    const wind = getWindVector();
    this.vx += wind.x * dt * 6;
    this.vy += wind.y * dt * 6;
    this.vy += this.gravity * dt;

    this.vx *= physics.drag;
    this.vy *= physics.drag;

    this.x += this.vx * dt * physics.particleScale;
    this.y += this.vy * dt * physics.particleScale;

    this.size *= this.fade;
    if (this.size < 0.25 || this.time >= this.life) {
      if (this.behavior === "crossette" && !this.secondary) {
        this.secondary = true;
        const fragments = [];
        for (let i = 0; i < 4; i++) {
          const angle = (Math.PI / 2) * i + Math.random() * 0.2;
          fragments.push(
            new Particle(
              this.x,
              this.y,
              angle,
              180 + Math.random() * 30,
              randomColorVariation(this.color, 0.2),
              {
                life: 1.2,
                gravity: physics.gravity * 0.5,
                fade: 0.92,
                size: 2.2,
                twinkle: this.twinkle,
              },
            ),
          );
        }
        state.ambientParticles.push(...fragments);
      }
      this.alive = false;
    }
  }

  /**
   * Renders the particle as an additive blended point with twinkle modulation.
   */
  draw(ctx) {
    if (!this.alive) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const flicker = 0.7 + Math.abs(Math.sin(this.time * 20 + this.spark * this.twinkle)) * 0.3;
    ctx.fillStyle = applyAlpha(this.color, Math.min(1, flicker));
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/**
 * Generates a colour variant by nudging each RGB channel by the supplied
 * fractional `amount`. Useful for creating varied yet harmonious explosions.
 */
function randomColorVariation(hex, amount) {
  const { r, g, b } = hexToRgb(hex);
  const mutate = (chan) => clamp(chan + (Math.random() - 0.5) * amount * 255, 0, 255);
  return rgbToHex(mutate(r), mutate(g), mutate(b));
}

/**
 * Converts a hex colour to an rgba string with the provided alpha multiplier.
 */
function applyAlpha(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Parses a hex colour string into discrete RGB channel integers.
 */
function hexToRgb(hex) {
  const value = hex.replace("#", "");
  const bigint = parseInt(value, 16);
  if (value.length === 3) {
    return {
      r: ((bigint >> 8) & 0xf) * 17,
      g: ((bigint >> 4) & 0xf) * 17,
      b: (bigint & 0xf) * 17,
    };
  }
  return {
    r: (bigint >> 16) & 255,
    g: (bigint >> 8) & 255,
    b: bigint & 255,
  };
}

/**
 * Converts 0-255 RGB channels into a hex colour string.
 */
function rgbToHex(r, g, b) {
  return `#${((1 << 24) + (Math.round(r) << 16) + (Math.round(g) << 8) + Math.round(b))
    .toString(16)
    .slice(1)}`;
}

/**
 * Clamps `value` between the inclusive bounds `[min, max]`.
 */
function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/**
 * Returns a floating point number between `min` and `max`.
 */
function randomRange(min, max) {
  return Math.random() * (max - min) + min;
}

/**
 * Selects a random element from the supplied array.
 */
function randomChoice(list) {
  return list[Math.floor(Math.random() * list.length)];
}

/**
 * Linear interpolation between `a` and `b` using factor `t`.
 */
function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Derives the current wind vector from UI sliders, returning a small force
 * applied to fireworks and particles each simulation step.
 */
function getWindVector() {
  const angle = (state.windDirection * Math.PI) / 180;
  const power = state.windPower / 10;
  return {
    x: Math.cos(angle) * power,
    y: Math.sin(angle) * power,
  };
}

/**
 * Synchronises the canvas resolution with its CSS size and regenerates the star
 * field to maintain density on resize.
 */
function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  state.width = rect.width;
  state.height = rect.height;
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  generateStars();
}

/**
 * Seeds the starfield and delegates to `generateMoonSparkles` so the night sky
 * remains reactive to viewport changes.
 */
function generateStars() {
  const count = Math.floor((state.width * state.height) / 1200);
  state.stars = Array.from({ length: count }, () => ({
    x: Math.random() * state.width,
    y: Math.random() * state.height * 0.7,
    size: Math.random() * 1.3 + 0.4,
    alpha: Math.random(),
    twinkle: Math.random() * 0.6 + 0.4,
  }));
  generateMoonSparkles();
}

/**
 * Creates subtle glow points around the moon to reinforce depth in the skybox.
 */
function generateMoonSparkles() {
  state.moon.sparkles = Array.from({ length: 18 }, () => ({
    angle: Math.random() * Math.PI * 2,
    radius: 1.1 + Math.random() * 0.9,
    size: 1.2 + Math.random() * 1.8,
    twinkle: 0.4 + Math.random() * 0.8,
  }));
}

/**
 * Populates Armageddon state with snowflake descriptors used to render the
 * cryogenic blizzard overlay.
 */
function seedBlizzard(count = 220) {
  const { width, height } = state;
  state.armageddon.snowflakes = Array.from({ length: count }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    speed: randomRange(35, 95),
    drift: randomRange(-35, 35),
    size: randomRange(1.2, 3.6),
    phase: Math.random() * Math.PI * 2,
  }));
}

/**
 * Produces animated fissure polylines radiating from the impact point. Each
 * fissure stores points and flicker metadata for subsequent draw calls.
 */
function generateFissures(centerX, baseY, width, height) {
  const count = 7;
  return Array.from({ length: count }, (_, index) => {
    const offset = (index - (count - 1) / 2) * width * 0.12 + randomRange(-40, 40);
    const segments = 4 + Math.floor(Math.random() * 3);
    const points = [{ x: centerX + offset, y: baseY }];
    let currentX = centerX + offset;
    let currentY = baseY;
    for (let s = 1; s <= segments; s++) {
      currentX += randomRange(-width * 0.05, width * 0.05);
      currentY -= height * 0.06 * (0.5 + Math.random() * 0.7);
      points.push({ x: currentX, y: currentY });
    }
    return {
      points,
      flicker: Math.random() * Math.PI * 2,
      glow: 0.6 + Math.random() * 0.4,
    };
  });
}

/**
 * Emits icy shards from the crater, used during the "ice-cold" finale to
 * complement the blizzard and aurora visuals.
 */
function spawnIceShards(x, y) {
  return Array.from({ length: 24 }, () => {
    const angle = randomRange(-Math.PI * 0.85, -Math.PI * 0.15);
    const speed = randomRange(state.height * 0.25, state.height * 0.45);
    return {
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      rotation: randomRange(0, Math.PI * 2),
      spin: randomRange(-2, 2),
      life: randomRange(2.4, 4.2),
      size: randomRange(24, 48),
    };
  });
}

/**
 * Renders the sky gradient, moon, stars, optional grid, and ground glow each
 * frame. Also manages manual launch reticle and preview overlays.
 */
function drawBackground(dt) {
  const gradient = ctx.createLinearGradient(0, 0, 0, state.height);
  gradient.addColorStop(0, state.skyGradientTop);
  gradient.addColorStop(0.7, state.skyGradientBottom);
  gradient.addColorStop(1, "#05020f");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, state.width, state.height);

  drawMoon(dt);

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const star of state.stars) {
    star.alpha += (Math.random() - 0.5) * star.twinkle * dt;
    star.alpha = clamp(star.alpha, 0.2, 1);
    ctx.fillStyle = `rgba(255, 255, 255, ${star.alpha})`;
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  if (state.showGrid) {
    drawGrid();
  }

  const glowHeight = state.height * 0.25;
  const glowGradient = ctx.createLinearGradient(0, state.height - glowHeight, 0, state.height);
  const glow = clamp(state.groundGlow, 0, 1);
  glowGradient.addColorStop(0, `rgba(120, 60, 180, ${glow * 0.4})`);
  glowGradient.addColorStop(1, `rgba(20, 10, 40, ${glow})`);
  ctx.fillStyle = glowGradient;
  ctx.fillRect(0, state.height - glowHeight, state.width, glowHeight);

  if (state.manualLaunchPoint) {
    state.manualLaunchFade = Math.max(0, state.manualLaunchFade - dt * 0.4);
    if (state.manualLaunchFade <= 0) {
      state.manualLaunchPoint = null;
    } else {
      drawLaunchReticle();
    }
  }

  state.previewOverlays = state.previewOverlays.filter((overlay) => {
    overlay.life -= dt;
    if (overlay.life <= 0) return false;
    overlay.renderAlpha = overlay.alpha * Math.pow(overlay.life / overlay.duration, 0.8);
    drawPreviewOverlay(overlay);
    return true;
  });
}

/**
 * Draws the optional horizon grid to help designers align trajectories during
 * manual tweaking.
 */
function drawGrid() {
  ctx.save();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
  ctx.lineWidth = 1;
  const horizon = state.height * 0.65;
  ctx.beginPath();
  ctx.moveTo(0, horizon);
  ctx.lineTo(state.width, horizon);
  ctx.stroke();

  const step = 80;
  for (let x = 0; x <= state.width; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, horizon);
    ctx.lineTo(x, state.height);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Shows a fading reticle at the user-selected launch origin on the canvas.
 */
function drawLaunchReticle() {
  const { x, y } = state.manualLaunchPoint;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const alpha = state.manualLaunchFade;
  ctx.strokeStyle = `rgba(255, 200, 120, ${alpha})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, 30 * alpha, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 25 * alpha, y);
  ctx.lineTo(x + 25 * alpha, y);
  ctx.moveTo(x, y - 25 * alpha);
  ctx.lineTo(x, y + 25 * alpha);
  ctx.stroke();
  ctx.restore();
}

/**
 * Animates and renders the moon, including glow, phase shadow, rim light,
 * crater highlights, aurora beam, and orbiting sparkles.
 */
function drawMoon(dt) {
  const moon = state.moon;
  moon.pulse += dt * 0.4;
  moon.ringPulse += dt * 0.8;
  moon.beamPhase += dt * 0.6;

  const phase = clamp(moon.phase, 0, 1);
  const radius = Math.max(32, state.width * 0.028);
  const x = state.width * clamp(moon.azimuth, 0.05, 0.95);
  const y = state.height * clamp(moon.altitude, 0.1, 0.6);

  const shadowStrength = 1 - phase;
  const shadowOffset = (phase - 0.5) * radius * 2.1;

  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const outerGlow = ctx.createRadialGradient(x, y, radius * 0.6, x, y, radius * 3.2);
  outerGlow.addColorStop(0, "rgba(255, 240, 220, 0.25)");
  outerGlow.addColorStop(0.45, "rgba(183, 126, 255, 0.18)");
  outerGlow.addColorStop(1, "rgba(120, 60, 255, 0)");
  ctx.fillStyle = outerGlow;
  ctx.beginPath();
  ctx.arc(x, y, radius * 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  const bodyGradient = ctx.createRadialGradient(x - radius * 0.25, y - radius * 0.28, radius * 0.2, x, y, radius);
  bodyGradient.addColorStop(0, "rgba(255, 254, 245, 0.98)");
  bodyGradient.addColorStop(0.55, "rgba(245, 240, 220, 0.95)");
  bodyGradient.addColorStop(0.95, "rgba(220, 210, 190, 0.92)");
  ctx.fillStyle = bodyGradient;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();

  if (shadowStrength > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.globalAlpha = Math.pow(shadowStrength, 0.65);
    const shadowRadiusX = radius * (0.85 + shadowStrength * 0.65);
    ctx.beginPath();
    ctx.ellipse(x + shadowOffset, y, shadowRadiusX, radius * 1.05, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.globalCompositeOperation = "multiply";
  const darkSide = ctx.createRadialGradient(x + radius * 0.4, y + radius * 0.18, radius * 0.2, x, y, radius * 1.35);
  darkSide.addColorStop(0, "rgba(20, 12, 40, 0.18)");
  darkSide.addColorStop(0.65, "rgba(10, 6, 20, 0.45)");
  darkSide.addColorStop(1, "rgba(4, 3, 10, 0.85)");
  ctx.fillStyle = darkSide;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const litSide = shadowOffset >= 0 ? -1 : 1;
  const craterTemplate = [
    { u: 0.38, v: -0.22, r: 0.11 },
    { u: 0.25, v: 0.18, r: 0.08 },
    { u: 0.42, v: 0.05, r: 0.07 },
    { u: 0.18, v: -0.05, r: 0.05 },
  ];
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  craterTemplate.forEach((crater, index) => {
    const cx = x + litSide * crater.u * radius;
    const cy = y + crater.v * radius;
    const size = radius * crater.r;
    const craterGradient = ctx.createRadialGradient(cx, cy, size * 0.2, cx, cy, size);
    craterGradient.addColorStop(0, `rgba(255, 248, 235, ${0.25 + index * 0.05})`);
    craterGradient.addColorStop(0.7, "rgba(190, 180, 165, 0.05)");
    craterGradient.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = craterGradient;
    ctx.beginPath();
    ctx.arc(cx, cy, size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-shadowOffset / (radius * 2.3));
  ctx.globalCompositeOperation = "lighter";
  const rimGradient = ctx.createLinearGradient(0, -radius, 0, radius);
  rimGradient.addColorStop(0, "rgba(255, 255, 255, 0)");
  rimGradient.addColorStop(0.45, "rgba(255, 255, 220, 0.35)");
  rimGradient.addColorStop(0.55, "rgba(255, 255, 220, 0.45)");
  rimGradient.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.strokeStyle = rimGradient;
  ctx.lineWidth = radius * 0.18;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.92, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
  ctx.restore();

  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  const ringAlpha = 0.18 + Math.sin(moon.ringPulse) * 0.08;
  ctx.lineWidth = radius * 0.045;
  ctx.strokeStyle = `rgba(175, 146, 255, ${ringAlpha})`;
  const wobble = 1.16 + Math.sin(moon.ringPulse * 0.8) * 0.05;
  ctx.beginPath();
  ctx.arc(x, y, radius * wobble, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = radius * 0.02;
  ctx.strokeStyle = `rgba(255, 210, 240, ${ringAlpha * 1.4})`;
  ctx.beginPath();
  ctx.arc(x, y, radius * (wobble + 0.12), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  moon.sparkles.forEach((sparkle, index) => {
    const angle = sparkle.angle + moon.pulse * (0.3 + sparkle.twinkle * 0.4);
    const distance = radius * (sparkle.radius + 0.12 * Math.sin(moon.pulse + index));
    const sx = x + Math.cos(angle) * distance;
    const sy = y + Math.sin(angle) * distance;
    const alpha = 0.18 + Math.abs(Math.sin((moon.pulse + sparkle.twinkle) * 4 + index)) * 0.35;
    ctx.fillStyle = `rgba(255, 230, 255, ${alpha})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sparkle.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();

  ctx.save();
  const beamAngle = Math.PI * 1.1 + Math.sin(moon.beamPhase) * 0.06;
  const beamLength = Math.max(state.height * 0.85 - y, radius * 4);
  const startX = x + Math.cos(beamAngle) * radius * 0.92;
  const startY = y + Math.sin(beamAngle) * radius * 0.92;
  const endX = x + Math.cos(beamAngle) * beamLength;
  const endY = y + Math.sin(beamAngle) * beamLength;
  ctx.globalCompositeOperation = "screen";
  const beamGradient = ctx.createLinearGradient(startX, startY, endX, endY);
  const beamMidAlpha = 0.28 + Math.sin(moon.beamPhase * 2.2) * 0.12;
  beamGradient.addColorStop(0, "rgba(120, 255, 220, 0.55)");
  beamGradient.addColorStop(0.5, `rgba(95, 255, 210, ${beamMidAlpha})`);
  beamGradient.addColorStop(1, "rgba(0, 160, 255, 0)");
  ctx.strokeStyle = beamGradient;
  ctx.lineWidth = Math.max(2.4, radius * 0.07);
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.lineTo(endX, endY);
  ctx.stroke();

  const orbPulse = 0.55 + Math.sin(moon.beamPhase * 1.5) * 0.2;
  ctx.fillStyle = `rgba(120, 255, 200, ${orbPulse})`;
  ctx.beginPath();
  ctx.arc(startX, startY, radius * 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Visualises a prospective explosion radius and direction before commitment,
 * providing designers immediate feedback on spread and heading.
 */
function drawPreviewOverlay({ apex, radius, angle, profile, colors, renderAlpha }) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = `rgba(255, 255, 255, ${renderAlpha})`;
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(apex.x, apex.y, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = `rgba(255, 255, 255, ${renderAlpha})`;
  ctx.font = "12px Fira Sans, sans-serif";
  ctx.fillText(`${profile.toUpperCase()} spread`, apex.x - radius, apex.y - radius - 4);

  ctx.translate(apex.x, apex.y);
  ctx.rotate(angle);
  ctx.strokeStyle = applyAlpha(colors.primary, renderAlpha);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(radius, 0);
  ctx.stroke();
  ctx.restore();
}

/**
 * Generates particles for the firework's explosion phase based on the selected
 * profile. Returns an array consumed by the Firework instance for rendering.
 */
function createExplosion(firework) {
  const { profile, particleCount, sparkleIntensity, trailDuration } = firework.settings;
  const particles = [];
  const baseCount = particleCount;
  const colorPrimary = firework.colorPrimary;
  const colorSecondary = firework.colorSecondary;

  const centerX = firework.x;
  const centerY = firework.y;

  const makeParticle = (angle, speed, color, options = {}) => {
    particles.push(
      new Particle(centerX, centerY, angle, speed, color, {
        life: options.life ?? 2.5,
        fade: options.fade ?? 0.94,
        size: options.size ?? 3,
        twinkle: sparkleIntensity,
        trail: trailDuration,
        behavior: options.behavior ?? null,
        gravity: options.gravity ?? physics.gravity * 0.8,
      }),
    );
  };

  switch (profile) {
    case "burst": {
      for (let i = 0; i < baseCount; i++) {
        const angle = (Math.PI * 2 * i) / baseCount + Math.random() * 0.1;
        const speed = 120 + Math.random() * 60;
        const color = i % 3 === 0 ? colorSecondary : randomColorVariation(colorPrimary, 0.2);
        makeParticle(angle, speed, color, { fade: 0.93 + Math.random() * 0.03 });
      }
      break;
    }
    case "peony": {
      for (let ring = 0; ring < 3; ring++) {
        const fraction = (ring + 1) / 3;
        for (let i = 0; i < baseCount / 3; i++) {
          const angle = (Math.PI * 2 * i) / (baseCount / 3) + Math.random() * 0.1;
          const speed = 80 + fraction * 120 + Math.random() * 30;
          const color = ring % 2 === 0 ? colorPrimary : colorSecondary;
          makeParticle(angle, speed, color, { size: 2.8 - ring * 0.4, fade: 0.94 + ring * 0.01 });
        }
      }
      break;
    }
    case "willow": {
      for (let i = 0; i < baseCount; i++) {
        const angle = (Math.PI * 2 * i) / baseCount + Math.random() * 0.05;
        const speed = 100 + Math.random() * 30;
        makeParticle(angle, speed, randomColorVariation(colorPrimary, 0.15), {
          fade: 0.975,
          gravity: physics.gravity * 0.55,
          life: 3.5,
        });
      }
      break;
    }
    case "crossette": {
      for (let i = 0; i < baseCount / 4; i++) {
        const angle = (Math.PI * 2 * i) / (baseCount / 4);
        const speed = 160 + Math.random() * 40;
        makeParticle(angle, speed, randomColorVariation(colorPrimary, 0.1), {
          life: 1.1 + Math.random() * 0.3,
          behavior: "crossette",
        });
      }
      break;
    }
    case "palm": {
      const spokes = 10;
      for (let i = 0; i < spokes; i++) {
        const angle = (Math.PI * 2 * i) / spokes;
        for (let j = 0; j < baseCount / spokes; j++) {
          const speed = 110 + j * 8 + Math.random() * 10;
          makeParticle(angle + Math.random() * 0.06, speed, colorPrimary, {
            size: 3.5,
            gravity: physics.gravity * 0.75,
          });
        }
      }
      break;
    }
    case "ring": {
      const radiusLayers = 3;
      for (let layer = 0; layer < radiusLayers; layer++) {
        const count = baseCount / radiusLayers;
        for (let i = 0; i < count; i++) {
          const angle = (Math.PI * 2 * i) / count;
          const speed = 120 + layer * 20;
          const color = layer % 2 === 0 ? colorPrimary : colorSecondary;
          makeParticle(angle, speed, color, {
            fade: 0.95,
            gravity: physics.gravity * 0.6,
          });
        }
      }
      break;
    }
    case "comet": {
      for (let i = 0; i < baseCount; i++) {
        const angle = (Math.random() - 0.5) * Math.PI * 0.3;
        const speed = 150 + Math.random() * 40;
        makeParticle(angle, speed, colorPrimary, {
          fade: 0.96,
          gravity: physics.gravity * 0.65,
          life: 2 + Math.random(),
        });
      }
      break;
    }
    default: {
      for (let i = 0; i < baseCount; i++) {
        const angle = (Math.PI * 2 * i) / baseCount + Math.random() * 0.05;
        const speed = 120 + Math.random() * 60;
        makeParticle(angle, speed, randomColorVariation(colorPrimary, 0.2), {
          fade: 0.93 + Math.random() * 0.03,
        });
      }
      break;
    }
  }

  return particles;
}

/**
 * Instantiates and launches a firework using the provided settings. Optionally
 * records the launch into the active sequence when recording is enabled.
 */
function launchFirework(settings, options = {}) {
  const fireworkSettings = {
    ...settings,
    launchPoint:
      settings.launchPoint ??
      state.manualLaunchPoint ?? { x: state.width * (0.2 + Math.random() * 0.6), y: state.height - 5 },
  };
  const firework = new Firework(fireworkSettings);
  state.activeFireworks.push(firework);
  playLaunchSound();

  state.sparks.push({
    x: fireworkSettings.launchPoint.x,
    y: state.height - 4,
    life: 0.3,
    color: fireworkSettings.primaryColor,
  });

  if (options.record && state.isRecording) {
    const offset = (performance.now() - state.recordingStart) / 1000;
    addEventToSequence(fireworkSettings, {
      offset,
      name: options.name ?? `${settings.profile} firework`,
    });
  }
}

/**
 * Persists a launch configuration into the sequence timeline, capturing both
 * effect parameters and environment context for reproducibility/export.
 */
function addEventToSequence(settings, meta = {}) {
  const id = `evt-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  const event = {
    id,
    time: meta.offset ?? 0,
    name: meta.name ?? "",
    profile: settings.profile,
    colors: { primary: settings.primaryColor, secondary: settings.secondaryColor },
    controls: {
      launchAngle: settings.launchAngle,
      launchVelocity: settings.launchVelocity,
      explosionDelay: settings.explosionDelay,
      particleCount: settings.particleCount,
      trailDuration: settings.trailDuration,
      sparkleIntensity: settings.sparkleIntensity,
    },
    environment: {
      skyTop: state.skyGradientTop,
      skyBottom: state.skyGradientBottom,
      windDirection: state.windDirection,
      windPower: state.windPower,
    },
    createdAt: new Date().toISOString(),
  };

  state.sequence.push(event);
  state.sequence.sort((a, b) => a.time - b.time);
  renderTimeline();
  updateStats();
  updateInstructionPreview();
}

/**
 * Refreshes timeline summary indicators (event count, duration, sync points).
 */
function updateStats() {
  elements.totalEvents.textContent = state.sequence.length.toString();
  const duration = state.sequence.reduce((max, evt) => Math.max(max, evt.time), 0);
  elements.sequenceDuration.textContent = `${duration.toFixed(2)}s`;
  const syncCount = state.sequence.filter((evt) => evt.name && evt.name.trim().length > 0).length;
  elements.syncPoints.textContent = syncCount.toString();
}

/**
 * Rebuilds the timeline list UI from the current `state.sequence`, attaching
 * selection handlers to drive the sequence editor panel.
 */
function renderTimeline() {
  elements.timelineList.innerHTML = "";
  state.sequence.forEach((event) => {
    const item = document.createElement("div");
    item.className = "timeline-item";
    if (event.id === state.selectedEventId) item.classList.add("active");
    item.dataset.eventId = event.id;

    const timeBlock = document.createElement("strong");
    timeBlock.textContent = formatTime(event.time);
    item.appendChild(timeBlock);

    const profileBlock = document.createElement("span");
    profileBlock.textContent = event.profile.toUpperCase();
    item.appendChild(profileBlock);

    const nameBlock = document.createElement("span");
    nameBlock.textContent = event.name || "—";
    item.appendChild(nameBlock);

    const colorChip = document.createElement("div");
    colorChip.className = "color-chip";
    colorChip.style.background = `linear-gradient(135deg, ${event.colors.primary}, ${event.colors.secondary})`;
    item.appendChild(colorChip);

    item.addEventListener("click", () => {
      state.selectedEventId = event.id;
      elements.eventOffset.value = event.time.toFixed(2);
      elements.eventName.value = event.name ?? "";
      enableEditorActions(true);
      renderTimeline();
    });

    elements.timelineList.appendChild(item);
  });
}

function enableEditorActions(enabled) {
  elements.updateEvent.disabled = !enabled;
  elements.duplicateEvent.disabled = !enabled;
  elements.deleteEvent.disabled = !enabled;
}

/**
 * Formats a floating-point second count into `mm:ss.mmm` for display.
 */
function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${remainder.toFixed(3).padStart(6, "0")}`;
}

/**
 * Arms the recorder, clearing any previous sequence and preparing the timeline
 * to capture real-time launch events.
 */
function startRecording() {
  if (state.isRecording) return;
  state.isRecording = true;
  state.recordingStart = performance.now();
  state.sequence = [];
  state.selectedEventId = null;
  renderTimeline();
  updateStats();
  updateInstructionPreview();
  state.playback.active = false;
  clearPlaybackTimers();
  updateStatusIndicators();
  elements.stopRecording.disabled = false;
  elements.startRecording.disabled = true;
  elements.timelineStatus.textContent = "Timeline: Recording";
}

/**
 * Finalises the current recording session and restores idle UI state.
 */
function stopRecording() {
  if (!state.isRecording) return;
  state.isRecording = false;
  elements.startRecording.disabled = false;
  elements.stopRecording.disabled = true;
  elements.timelineStatus.textContent = "Timeline: Ready";
  updateStatusIndicators();
}

/**
 * Plays back the current sequence from the stored offset, scheduling launches
 * and synchronising optional soundtrack audio.
 */
function playSequence() {
  if (state.sequence.length === 0) return;

  if (state.playback.active) {
    return;
  }

  if (!state.playback.pausedAt) {
    state.playback.offset = 0;
  }

  const sorted = [...state.sequence].sort((a, b) => a.time - b.time);
  state.playback.active = true;
  state.playback.start = performance.now() - state.playback.offset * 1000;
  state.playback.pausedAt = 0;

  if (state.musicTrack) {
    state.musicTrack.currentTime = state.playback.offset;
    void state.musicTrack.play();
  }

  elements.timelineStatus.textContent = "Timeline: Playing";
  elements.pauseSequence.disabled = false;
  scheduleEvents(sorted, state.playback.offset);
}

/**
 * Schedules individual firework launches relative to the current playback
 * offset. Ensures timers are tracked for later cancellation.
 */
function scheduleEvents(events, offsetSeconds) {
  clearPlaybackTimers();
  const now = performance.now();

  const startIndex = events.findIndex((evt) => evt.time >= offsetSeconds - 0.05);
  const filtered = startIndex === -1 ? [] : events.slice(startIndex);

  filtered.forEach((event) => {
    const delay = Math.max(0, (event.time - offsetSeconds) * 1000);
    const timer = window.setTimeout(() => {
      launchFirework({
        profile: event.profile,
        primaryColor: event.colors.primary,
        secondaryColor: event.colors.secondary,
        launchAngle: event.controls.launchAngle,
        launchVelocity: event.controls.launchVelocity,
        explosionDelay: event.controls.explosionDelay,
        particleCount: event.controls.particleCount,
        trailDuration: event.controls.trailDuration,
        sparkleIntensity: event.controls.sparkleIntensity,
        launchPoint: { x: state.width * (0.2 + Math.random() * 0.6), y: state.height - 6 },
      });
    }, delay);
    state.playback.timers.push(timer);
  });

  const duration = events.reduce((max, evt) => Math.max(max, evt.time), 0);
  const finishDelay = Math.max(0, (duration - offsetSeconds) * 1000);
  const finisher = window.setTimeout(() => {
    if (elements.loopPlayback.checked) {
      resetSequence(false);
      state.playback.offset = 0;
      playSequence();
    } else {
      resetSequence();
    }
  }, finishDelay + 100);
  state.playback.timers.push(finisher);
}

/**
 * Pauses the timeline, capturing the elapsed offset and halting music/timers.
 */
function pauseSequence() {
  if (!state.playback.active) return;
  const elapsed = (performance.now() - state.playback.start) / 1000;
  state.playback.active = false;
  state.playback.pausedAt = elapsed;
  state.playback.offset = elapsed;
  clearPlaybackTimers();
  if (state.musicTrack) {
    state.musicTrack.pause();
  }
  elements.timelineStatus.textContent = "Timeline: Paused";
  elements.pauseSequence.disabled = true;
}

/**
 * Stops playback, clears timers, and optionally rewinds the soundtrack.
 */
function resetSequence(stopMusic = true) {
  state.playback.active = false;
  state.playback.offset = 0;
  state.playback.pausedAt = 0;
  clearPlaybackTimers();
  elements.timelineStatus.textContent = "Timeline: Idle";
  elements.pauseSequence.disabled = true;
  if (stopMusic && state.musicTrack) {
    state.musicTrack.pause();
    state.musicTrack.currentTime = 0;
  }
}

/**
 * Cancels all outstanding playback timers to avoid duplicate launches or leaks.
 */
function clearPlaybackTimers() {
  state.playback.timers.forEach((timer) => window.clearTimeout(timer));
  state.playback.timers = [];
}

function getPlaybackTime() {
  if (!state.playback.active) return state.playback.offset;
  return (performance.now() - state.playback.start) / 1000;
}

/**
 * Updates header pills indicating recording status, playback state, and music
 * attachment for quick operator feedback.
 */
function updateStatusIndicators() {
  elements.recordStatus.textContent = state.isRecording ? "Record: On" : "Record: Off";
  elements.recordStatus.style.color = state.isRecording ? "#ffb347" : "rgba(220, 221, 232, 0.7)";

  if (state.musicTrack) {
    const name = state.musicTrack.dataset.name ?? "Custom track";
    elements.musicStatus.textContent = `Music: ${name}`;
  } else {
    elements.musicStatus.textContent = "Music: None";
  }
}

/**
 * Serialises current metadata and the cue list for display/export.
 */
function updateInstructionPreview() {
  const metadata = {
    generatedAt: new Date().toISOString(),
    totalEvents: state.sequence.length,
    duration: state.sequence.reduce((max, evt) => Math.max(max, evt.time), 0),
    wind: {
      direction: state.windDirection,
      strength: state.windPower,
    },
  };
  const payload = {
    metadata,
    sequence: state.sequence,
  };
  elements.instructionPreview.value = JSON.stringify(payload, null, 2);
}

/**
 * Reads the current launch parameter form controls into a settings object.
 */
function getSettingsFromControls() {
  return {
    profile: elements.fireworkProfile.value,
    primaryColor: elements.primaryColor.value,
    secondaryColor: elements.secondaryColor.value,
    launchAngle: parseFloat(elements.launchAngle.value),
    launchVelocity: parseFloat(elements.launchVelocity.value),
    explosionDelay: parseFloat(elements.explosionDelay.value),
    particleCount: parseInt(elements.particleCount.value, 10),
    trailDuration: parseFloat(elements.trailDuration.value),
    sparkleIntensity: parseFloat(elements.sparkleIntensity.value),
  };
}

/**
 * Calculates and displays a predicted explosion apex/spread without launching.
 */
function simulateSpread() {
  const settings = getSettingsFromControls();
  const launchPoint =
    state.manualLaunchPoint ?? { x: state.width * 0.5, y: state.height - 5 };
  const angle = (settings.launchAngle * Math.PI) / 180;
  const velocity = settings.launchVelocity * physics.velocityScale;

  const timeToApex = settings.explosionDelay;
  const apexX = clamp(
    launchPoint.x + Math.cos(angle) * velocity * timeToApex,
    60,
    state.width - 60,
  );
  const apexY = clamp(
    launchPoint.y - Math.sin(angle) * velocity * timeToApex + 0.5 * physics.gravity * timeToApex ** 2,
    40,
    state.height * 0.95,
  );
  const radius = (settings.particleCount / 200) * 180 + settings.launchVelocity * 1.2;

  state.previewOverlays.push({
    apex: { x: apexX, y: apexY },
    radius,
    angle,
    profile: settings.profile,
    colors: { primary: settings.primaryColor },
    alpha: 0.65,
    life: 2.5,
    duration: 2.5,
  });
}

/**
 * Stores a manual launch point when the user clicks the canvas area.
 */
function handleCanvasClick(event) {
  const rect = canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left);
  const y = state.height - 4;
  state.manualLaunchPoint = { x, y };
  state.manualLaunchFade = 1;
}

/**
 * Updates the HUD clock to reflect recording duration or playback progress.
 */
function updateClock() {
  let seconds = 0;
  if (state.isRecording) {
    seconds = (performance.now() - state.recordingStart) / 1000;
  } else if (state.playback.active) {
    seconds = getPlaybackTime();
  } else if (state.playback.pausedAt) {
    seconds = state.playback.pausedAt;
  }
  elements.clock.textContent = formatTime(seconds);
}

/**
 * Primary render loop driven by `requestAnimationFrame`. Computes delta time,
 * updates/draws background, effects, particles, and schedules the next frame.
 */
function animate(timestamp) {
  if (!animate.lastTime) animate.lastTime = timestamp;
  const dt = clamp((timestamp - animate.lastTime) / 1000, 0, 0.1);
  animate.lastTime = timestamp;

  drawBackground(dt);

  updateArmageddon(dt);

  state.activeFireworks = state.activeFireworks.filter((fw) => {
    fw.update(dt);
    fw.draw(ctx);
    return fw.alive;
  });

  state.ambientParticles = state.ambientParticles.filter((particle) => {
    particle.update(dt);
    particle.draw(ctx);
    return particle.alive;
  });

  state.sparks = state.sparks.filter((spark) => {
    spark.life -= dt;
    if (spark.life <= 0) return false;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = applyAlpha(spark.color, spark.life);
    ctx.beginPath();
    ctx.arc(spark.x, spark.y, 12 * spark.life, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return true;
  });

  updateClock();
  requestAnimationFrame(animate);
}

function ensureAudioContext() {
  if (state.audioCtx) return;
  state.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
}

function playLaunchSound() {
  if (!elements.enableSound.checked) return;
  ensureAudioContext();
  if (state.audioCtx.state === "suspended") {
    state.audioCtx.resume().catch(() => {});
  }
  const ctx = state.audioCtx;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = 220;
  osc.type = "sawtooth";
  gain.gain.setValueAtTime(0.0001, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.05);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.3);
  osc.frequency.exponentialRampToValueAtTime(110, ctx.currentTime + 0.3);
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.35);
}

function playExplosionSound(profile) {
  if (!elements.enableSound.checked) return;
  ensureAudioContext();
  if (state.audioCtx.state === "suspended") {
    state.audioCtx.resume().catch(() => {});
  }
  const ctx = state.audioCtx;
  const bufferSize = ctx.sampleRate * 0.5;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    const decay = 1 - i / bufferSize;
    data[i] = (Math.random() * 2 - 1) * Math.pow(decay, profile === "willow" ? 2 : 1.5);
  }
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.001, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.4, ctx.currentTime + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.8);
  source.buffer = buffer;
  source.connect(gain).connect(ctx.destination);
  source.start();
}

function handleMusicUpload(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  if (state.musicTrack) {
    URL.revokeObjectURL(state.musicTrack.src);
  }
  const audio = new Audio(url);
  audio.dataset.name = file.name;
  audio.addEventListener("ended", () => {
    elements.musicStatus.textContent = "Music: Stopped";
  });
  state.musicTrack = audio;
  elements.playMusic.disabled = false;
  elements.pauseMusic.disabled = false;
  elements.clearMusic.disabled = false;
  updateStatusIndicators();
}

function clearMusic() {
  if (state.musicTrack) {
    state.musicTrack.pause();
    URL.revokeObjectURL(state.musicTrack.src);
    state.musicTrack = null;
  }
  elements.playMusic.disabled = true;
  elements.pauseMusic.disabled = true;
  elements.clearMusic.disabled = true;
  updateStatusIndicators();
}

function exportJSON() {
  const title = prompt("Name your instruction file", "showcase-sequence");
  const filename = `${title || "firework-sequence"}.json`;
  const blob = new Blob([elements.instructionPreview.value], { type: "application/json" });
  triggerDownload(blob, filename);
}

function exportCSV() {
  const lines = [
    "time,profile,primaryColor,secondaryColor,launchAngle,launchVelocity,explosionDelay,particleCount,trailDuration,sparkleIntensity,name",
  ];
  state.sequence.forEach((evt) => {
    lines.push(
      [
        evt.time.toFixed(3),
        evt.profile,
        evt.colors.primary,
        evt.colors.secondary,
        evt.controls.launchAngle,
        evt.controls.launchVelocity,
        evt.controls.explosionDelay,
        evt.controls.particleCount,
        evt.controls.trailDuration,
        evt.controls.sparkleIntensity,
        `"${(evt.name || "").replace(/"/g, '""')}"`,
      ].join(","),
    );
  });
  const blob = new Blob([lines.join("\n")], { type: "text/csv" });
  triggerDownload(blob, "firework-sequence.csv");
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function importFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      if (file.name.toLowerCase().endsWith(".json")) {
        const payload = JSON.parse(reader.result);
        if (Array.isArray(payload.sequence)) {
          state.sequence = payload.sequence;
        } else if (Array.isArray(payload)) {
          state.sequence = payload;
        } else {
          throw new Error("Invalid JSON format");
        }
      } else if (file.name.toLowerCase().endsWith(".csv")) {
        const rows = reader.result.split(/\r?\n/).slice(1);
        state.sequence = rows
          .filter(Boolean)
          .map((row) => {
            const [
              time,
              profile,
              primaryColor,
              secondaryColor,
              launchAngle,
              launchVelocity,
              explosionDelay,
              particleCount,
              trailDuration,
              sparkleIntensity,
              name,
            ] = row.split(",");
            return {
              id: `evt-import-${Math.random().toString(16).slice(2)}`,
              time: parseFloat(time),
              profile: profile.trim(),
              colors: { primary: primaryColor, secondary: secondaryColor },
              controls: {
                launchAngle: parseFloat(launchAngle),
                launchVelocity: parseFloat(launchVelocity),
                explosionDelay: parseFloat(explosionDelay),
                particleCount: parseInt(particleCount, 10),
                trailDuration: parseFloat(trailDuration),
                sparkleIntensity: parseFloat(sparkleIntensity),
              },
              name: name?.replace(/^"|"$/g, ""),
              environment: {
                skyTop: state.skyGradientTop,
                skyBottom: state.skyGradientBottom,
                windDirection: state.windDirection,
                windPower: state.windPower,
              },
              createdAt: new Date().toISOString(),
            };
          });
      }
      state.sequence.sort((a, b) => a.time - b.time);
      renderTimeline();
      updateStats();
      updateInstructionPreview();
      enableEditorActions(false);
      state.selectedEventId = null;
      elements.importFile.value = "";
    } catch (error) {
      alert(`Unable to import file: ${error.message}`);
    }
  };
  reader.readAsText(file);
}

function updateSelectedEvent() {
  if (!state.selectedEventId) return;
  const event = state.sequence.find((evt) => evt.id === state.selectedEventId);
  if (!event) return;
  const offset = parseFloat(elements.eventOffset.value);
  if (!Number.isFinite(offset)) {
    alert("Offset must be a number");
    return;
  }
  event.time = Math.max(0, offset);
  event.name = elements.eventName.value.trim();
  state.sequence.sort((a, b) => a.time - b.time);
  renderTimeline();
  updateStats();
  updateInstructionPreview();
}

function duplicateSelectedEvent() {
  if (!state.selectedEventId) return;
  const source = state.sequence.find((evt) => evt.id === state.selectedEventId);
  if (!source) return;
  const clone = JSON.parse(JSON.stringify(source));
  clone.id = `evt-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  clone.time += 0.5;
  clone.name = `${clone.name || source.profile} (copy)`;
  state.sequence.push(clone);
  state.sequence.sort((a, b) => a.time - b.time);
  renderTimeline();
  updateStats();
  updateInstructionPreview();
}

function deleteSelectedEvent() {
  if (!state.selectedEventId) return;
  state.sequence = state.sequence.filter((evt) => evt.id !== state.selectedEventId);
  state.selectedEventId = null;
  renderTimeline();
  updateStats();
  updateInstructionPreview();
  enableEditorActions(false);
}

function shuffleSequence() {
  if (state.sequence.length < 2) return;
  const shuffled = [...state.sequence];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const spacing = 1.5;
  shuffled.forEach((evt, index) => {
    evt.time = index * spacing;
  });
  state.sequence = shuffled.sort((a, b) => a.time - b.time);
  renderTimeline();
  updateStats();
  updateInstructionPreview();
}

function normalizeTiming() {
  if (state.sequence.length < 2) return;
  state.sequence.sort((a, b) => a.time - b.time);
  const totalDuration = state.sequence[state.sequence.length - 1].time;
  const averageSpacing = totalDuration / (state.sequence.length - 1 || 1) || 1.5;
  let time = 0;
  state.sequence.forEach((evt, index) => {
    evt.time = index === 0 ? 0 : time + averageSpacing;
    time = evt.time;
  });
  renderTimeline();
  updateStats();
  updateInstructionPreview();
}

function snapToBeatGrid() {
  if (state.sequence.length === 0) return;
  const bpmInput = prompt("Enter BPM for beat grid", "120");
  const bpm = parseFloat(bpmInput);
  if (!Number.isFinite(bpm) || bpm <= 0) return;
  const beatDuration = 60 / bpm;
  state.sequence.forEach((evt) => {
    evt.time = Math.round(evt.time / beatDuration) * beatDuration;
  });
  state.sequence.sort((a, b) => a.time - b.time);
  renderTimeline();
  updateStats();
  updateInstructionPreview();
}

function generateStoryboard() {
  if (state.sequence.length === 0) {
    alert("Record or add events to generate a storyboard.");
    return;
  }
  const lines = state.sequence.map((evt, index) => {
    const time = formatTime(evt.time);
    const description =
      evt.name && evt.name.length > 0
        ? evt.name
        : `${evt.profile.toUpperCase()} burst with ${evt.controls.particleCount} particles`;
    const colorDescriptor = `Palette ${evt.colors.primary} → ${evt.colors.secondary}`;
    return `<p><strong>${index + 1} • ${time}</strong><br>${description}<br><em>${colorDescriptor}</em></p>`;
  });
  elements.storyboardContent.innerHTML = lines.join("");
  elements.storyboardDialog.showModal();
}

function loadSampleShowcase() {
  const sample = [
    {
      profile: "burst",
      primaryColor: "#ff3366",
      secondaryColor: "#ffd166",
      launchAngle: 90,
      launchVelocity: 80,
      explosionDelay: 1.5,
      particleCount: 160,
      trailDuration: 0.6,
      sparkleIntensity: 0.6,
      name: "Opening salvo",
      offset: 0.5,
    },
    {
      profile: "ring",
      primaryColor: "#33d7ff",
      secondaryColor: "#f72585",
      launchAngle: 88,
      launchVelocity: 85,
      explosionDelay: 1.7,
      particleCount: 180,
      trailDuration: 0.5,
      sparkleIntensity: 0.7,
      name: "Halo bloom",
      offset: 2.5,
    },
    {
      profile: "willow",
      primaryColor: "#ffd166",
      secondaryColor: "#fcbf49",
      launchAngle: 95,
      launchVelocity: 70,
      explosionDelay: 1.9,
      particleCount: 210,
      trailDuration: 0.8,
      sparkleIntensity: 0.75,
      name: "Golden cascade",
      offset: 5.1,
    },
    {
      profile: "palm",
      primaryColor: "#4cc9f0",
      secondaryColor: "#7209b7",
      launchAngle: 100,
      launchVelocity: 90,
      explosionDelay: 1.6,
      particleCount: 200,
      trailDuration: 0.7,
      sparkleIntensity: 0.6,
      name: "Spoke flourish",
      offset: 7.3,
    },
    {
      profile: "crossette",
      primaryColor: "#ff9f1c",
      secondaryColor: "#ffbf69",
      launchAngle: 85,
      launchVelocity: 95,
      explosionDelay: 1.4,
      particleCount: 180,
      trailDuration: 0.4,
      sparkleIntensity: 0.5,
      name: "Criss-cross crackle",
      offset: 9.8,
    },
    {
      profile: "fountain",
      primaryColor: "#f21b3f",
      secondaryColor: "#fde12d",
      launchAngle: 90,
      launchVelocity: 45,
      explosionDelay: 2.5,
      particleCount: 240,
      trailDuration: 0.3,
      sparkleIntensity: 0.85,
      name: "Finale fountain",
      offset: 12.4,
    },
  ];

  state.sequence = [];
  sample.forEach((settings) => addEventToSequence(settings, settings));
  renderTimeline();
  updateStats();
  updateInstructionPreview();
  elements.moonPhase.value = "0.8";
  elements.moonAltitude.value = "0.32";
  elements.moonAzimuth.value = "0.68";
  state.moon.phase = 0.8;
  state.moon.altitude = 0.32;
  state.moon.azimuth = 0.68;
}

function triggerRemixMayhem() {
  elements.remixButton.classList.remove("flash");
  if (document.activeElement === elements.remixButton) {
    elements.remixButton.blur();
  }
  if (state.isRecording) {
    stopRecording();
  }
  resetSequence();
  state.sequence = [];
  state.selectedEventId = null;
  enableEditorActions(false);

  const remixSkyTop = "#160033";
  const remixSkyBottom = "#42005e";
  state.skyGradientTop = remixSkyTop;
  state.skyGradientBottom = remixSkyBottom;
  elements.skyColorTop.value = remixSkyTop;
  elements.skyColorBottom.value = remixSkyBottom;

  const remixGlow = 0.75;
  elements.groundGlow.value = remixGlow.toString();
  state.groundGlow = remixGlow;

  elements.windDirection.value = "0";
  elements.windPower.value = "3";
  state.windDirection = 0;
  state.windPower = 3;

  const palettes = [
    ["#ff3366", "#ffe066"],
    ["#72efdd", "#ff006e"],
    ["#ffe45c", "#ff1755"],
    ["#5a00ff", "#00f0ff"],
    ["#ff7b00", "#ffd60a"],
    ["#43ff64", "#0dcaf0"],
  ];
  const cueNames = [
    "Sky Ripper",
    "Neon Thunder",
    "Chaos Bloom",
    "Overdrive Halo",
    "Meteor Storm",
    "Inferno Spiral",
    "Fission Finale",
    "Chromatic Burst",
    "Shockwave Volley",
  ];
  const profiles = ["burst", "peony", "willow", "crossette", "palm", "ring", "comet", "fountain"];

  let timeCursor = 0.25;
  const volleyCount = 26;
  for (let i = 0; i < volleyCount; i++) {
    timeCursor += randomRange(0.18, 0.55);
    const palette = randomChoice(palettes);
    const settings = {
      profile: randomChoice(profiles),
      primaryColor: randomColorVariation(palette[0], 0.35),
      secondaryColor: randomColorVariation(palette[1], 0.35),
      launchAngle: clamp(randomRange(55, 125), 30, 150),
      launchVelocity: randomRange(72, 118),
      explosionDelay: randomRange(0.9, 2.2),
      particleCount: Math.floor(randomRange(150, 245)),
      trailDuration: randomRange(0.45, 0.9),
      sparkleIntensity: randomRange(0.55, 0.95),
    };
    addEventToSequence(settings, {
      offset: parseFloat(timeCursor.toFixed(2)),
      name: randomChoice(cueNames),
    });
  }

  const finaleOffset = parseFloat((timeCursor + 1.2).toFixed(2));
  for (let i = 0; i < 6; i++) {
    const palette = randomChoice(palettes);
    const settings = {
      profile: randomChoice(["burst", "ring", "peony", "palm"]),
      primaryColor: randomColorVariation(palette[0], 0.25),
      secondaryColor: randomColorVariation(palette[1], 0.25),
      launchAngle: clamp(randomRange(70, 110), 30, 150),
      launchVelocity: randomRange(90, 125),
      explosionDelay: randomRange(1.2, 2.4),
      particleCount: Math.floor(randomRange(220, 260)),
      trailDuration: randomRange(0.6, 0.95),
      sparkleIntensity: randomRange(0.7, 0.98),
    };
    addEventToSequence(settings, {
      offset: finaleOffset + i * 0.05,
      name: `Finale Shockwave ${i + 1}`,
    });
  }

  renderTimeline();
  updateStats();
  updateInstructionPreview();

  const instantVolley = 18;
  for (let i = 0; i < instantVolley; i++) {
    const delay = i * 90;
    const timer = window.setTimeout(() => {
      const palette = randomChoice(palettes);
      launchFirework({
        profile: randomChoice(profiles),
        primaryColor: randomColorVariation(palette[0], 0.4),
        secondaryColor: randomColorVariation(palette[1], 0.4),
        launchAngle: clamp(randomRange(50, 130), 30, 150),
        launchVelocity: randomRange(70, 125),
        explosionDelay: randomRange(0.85, 2.1),
        particleCount: Math.floor(randomRange(140, 260)),
        trailDuration: randomRange(0.45, 0.95),
        sparkleIntensity: randomRange(0.5, 0.95),
        launchPoint: { x: state.width * randomRange(0.1, 0.9), y: state.height - 6 },
      });
    }, delay);
    state.playback.timers.push(timer);
  }

  state.playback.offset = 0;
  state.playback.pausedAt = 0;
  elements.timelineStatus.textContent = "Timeline: Remix queued";
  const startTimer = window.setTimeout(() => {
    playSequence();
  }, instantVolley * 90 + 250);
  state.playback.timers.push(startTimer);
}

/**
 * Initialises the Armageddon narrative mode, seeding all cinematic actors
 * (asteroid, starfighters, dragon, wizard, blizzard) and locking the button
 * until the sequence concludes.
 */
function triggerArmageddon() {
  if (state.armageddon.active) return;
  const width = state.width;
  const height = state.height;

  state.armageddon.active = true;
  state.armageddon.intensity = 0;
  state.armageddon.emotionalTimer = 0;
  state.armageddon.narrationPhase = 0;
  state.armageddon.nextFirework = 0;
  state.armageddon.debris = [];
  state.armageddon.mushroom = null;
  state.armageddon.fissures = [];
  state.armageddon.shockwaves = [];
  state.armageddon.iceShards = [];
  state.armageddon.auroraPhase = 0;
  seedBlizzard();

  state.armageddon.asteroid = {
    x: -width * 0.2,
    y: -height * 0.45,
    vx: width * 0.23,
    vy: height * 0.12,
    radius: Math.max(60, width * 0.055),
    rotation: 0,
    impact: false,
    alive: true,
    glow: 0,
    trail: [],
  };

  const shipCount = 4;
  state.armageddon.ships = Array.from({ length: shipCount }, (_, i) => ({
    x: width * (0.1 + i * 0.18),
    y: height + 80 + i * 14,
    vx: 0,
    vy: -height * (0.18 + i * 0.02),
    speed: height * 0.25,
    angle: -Math.PI / 2,
    beam: 0,
    hero: i === 1,
  }));

  state.armageddon.dragon = {
    x: width + 200,
    y: height * (0.27 + Math.random() * 0.08),
    vx: -width * 0.16,
    wing: 0,
    flame: 0,
    sorrow: 0,
    scale: 1.45,
  };

  state.armageddon.wizard = {
    x: width * 0.15,
    y: height - 62,
    staff: 0,
    aura: 0,
    hope: 0,
  };

  elements.timelineStatus.textContent = "Timeline: Humanity's last stand";
  elements.armageddonButton.disabled = true;
}

/**
 * Advances the Armageddon narrative by `dt` seconds, updating all constituent
 * effects and drawing them in the correct order.
 */
function updateArmageddon(dt) {
  if (!state.armageddon.active) return;
  const scenario = state.armageddon;
  scenario.intensity = clamp(scenario.intensity + dt * 0.25, 0, 1);
  scenario.emotionalTimer += dt;

  drawAurora(dt);

  const { width, height } = state;
  const asteroid = scenario.asteroid;
  if (asteroid && asteroid.alive) {
    asteroid.glow = 0.4 + Math.sin(performance.now() * 0.002) * 0.2;
    asteroid.rotation += dt * 0.6;
    asteroid.vy += dt * height * 0.05;
    asteroid.vx += dt * width * 0.005;
    asteroid.x += asteroid.vx * dt;
    asteroid.y += asteroid.vy * dt;
    asteroid.radius *= 1 + dt * 0.002;

    asteroid.trail.unshift({
      x: asteroid.x,
      y: asteroid.y,
      life: 0.9,
      rotation: asteroid.rotation + Math.random() * 0.6,
      size: asteroid.radius * (0.6 + Math.random() * 0.3),
    });
    if (asteroid.trail.length > 60) asteroid.trail.pop();

    if (!asteroid.impact && asteroid.y >= height * 0.72) {
      asteroid.impact = true;
      asteroid.alive = false;
      scenario.mushroom = {
        x: asteroid.x,
        y: height * 0.76,
        age: 0,
        power: 1,
      };
      scenario.shockwaves.push({
        x: asteroid.x,
        y: height * 0.75,
        age: 0,
        maxRadius: Math.hypot(width, height) * 0.8,
      });
      scenario.fissures = generateFissures(asteroid.x, height * 0.78, width, height);
      scenario.iceShards = spawnIceShards(asteroid.x, height * 0.76);
      for (let i = 0; i < 6; i++) {
        launchFirework({
          profile: randomChoice(["burst", "ring", "palm", "willow"]),
          primaryColor: randomChoice(["#ff4b5c", "#ffb84d", "#ffd166"]),
          secondaryColor: randomChoice(["#ff006e", "#f77f00", "#ffbe0b"]),
          launchAngle: randomRange(70, 110),
          launchVelocity: randomRange(95, 125),
          explosionDelay: randomRange(1.1, 1.8),
          particleCount: Math.floor(randomRange(220, 280)),
          trailDuration: randomRange(0.6, 0.9),
          sparkleIntensity: randomRange(0.75, 0.95),
          launchPoint: { x: width * (0.2 + 0.6 * (i / 6)), y: height - 6 },
        });
      }
      for (let i = 0; i < 40; i++) {
        scenario.debris.push({
          x: asteroid.x,
          y: asteroid.y,
          vx: randomRange(-width * 0.25, width * 0.25),
          vy: randomRange(-height * 0.45, -height * 0.12),
          life: randomRange(1.4, 2.2),
          color: randomChoice(["rgba(255,180,80,0.9)", "rgba(255,120,60,0.85)", "rgba(255,220,180,0.65)"]),
          radius: randomRange(6, 14),
        });
      }
    }
  }

  if (asteroid) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const aliveTrail = [];
    asteroid.trail.forEach((spark) => {
      spark.life -= dt;
      if (spark.life <= 0) return;
      ctx.save();
      ctx.translate(spark.x, spark.y);
      ctx.rotate(spark.rotation);
      ctx.globalAlpha = clamp(spark.life, 0, 1);
      const gradient = ctx.createRadialGradient(0, 0, spark.size * 0.2, 0, 0, spark.size);
      gradient.addColorStop(0, "rgba(255, 255, 255, 0.55)");
      gradient.addColorStop(0.5, "rgba(255, 180, 120, 0.35)");
      gradient.addColorStop(1, "rgba(120, 40, 20, 0)");
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.ellipse(0, 0, spark.size, spark.size * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      aliveTrail.push(spark);
    });
    asteroid.trail = aliveTrail;
    ctx.restore();
  }

  scenario.debris = scenario.debris.filter((chunk) => {
    chunk.life -= dt;
    if (chunk.life <= 0) return false;
    chunk.vy += height * 0.12 * dt;
    chunk.x += chunk.vx * dt;
    chunk.y += chunk.vy * dt;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = chunk.color;
    ctx.beginPath();
    ctx.arc(chunk.x, chunk.y, chunk.radius * (chunk.life / 2), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return chunk.y < height + 80;
  });

  if (asteroid && asteroid.alive) {
    drawAsteroid(asteroid);
  } else if (asteroid && asteroid.impact) {
    drawCrater(asteroid);
  }

  updateShockwaves(dt);
  drawFissures(dt);
  updateMushroomCloud(scenario.mushroom, dt);
  drawIceShards(dt);

  updateShips(dt);
  drawShips();

  updateDragon(dt);
  drawDragon();

  updateWizard(dt);
  drawWizard();

  updateBlizzard(dt);
  sustainArmageddonFireworks(dt);

  const finaleTime = 28;
  if (scenario.emotionalTimer > finaleTime && scenario.asteroid && scenario.asteroid.impact) {
    scenario.active = false;
    elements.timelineStatus.textContent = "Timeline: Echoes remain";
    elements.armageddonButton.disabled = false;
  }
}

function drawAsteroid(asteroid) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const flicker = 0.6 + Math.sin(performance.now() * 0.004) * 0.2;
  const glow = ctx.createRadialGradient(asteroid.x, asteroid.y, asteroid.radius * 0.4, asteroid.x, asteroid.y, asteroid.radius * 1.6);
  glow.addColorStop(0, `rgba(255, 200, 120, ${0.45 * flicker})`);
  glow.addColorStop(1, "rgba(60, 10, 0, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(asteroid.x, asteroid.y, asteroid.radius * 1.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  ctx.save();
  ctx.translate(asteroid.x, asteroid.y);
  ctx.rotate(asteroid.rotation);
  const bodyGradient = ctx.createRadialGradient(-asteroid.radius * 0.3, -asteroid.radius * 0.2, asteroid.radius * 0.2, 0, 0, asteroid.radius);
  bodyGradient.addColorStop(0, "rgba(255, 220, 180, 0.9)");
  bodyGradient.addColorStop(0.7, "rgba(115, 65, 45, 0.95)");
  bodyGradient.addColorStop(1, "rgba(20, 8, 4, 0.95)");
  ctx.fillStyle = bodyGradient;
  ctx.beginPath();
  ctx.ellipse(0, 0, asteroid.radius * 1.05, asteroid.radius * 0.92, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawCrater(asteroid) {
  ctx.save();
  const radius = asteroid.radius * 1.4;
  const x = asteroid.x;
  const y = state.height * 0.76;
  const craterGradient = ctx.createRadialGradient(x, y, radius * 0.2, x, y, radius);
  craterGradient.addColorStop(0, "rgba(255, 210, 160, 0.55)");
  craterGradient.addColorStop(0.7, "rgba(80, 20, 10, 0.65)");
  craterGradient.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = craterGradient;
  ctx.beginPath();
  ctx.ellipse(x, y, radius * 2.1, radius, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function updateShockwaves(dt) {
  const scenario = state.armageddon;
  scenario.shockwaves = scenario.shockwaves.filter((wave) => {
    wave.age += dt;
    const progress = wave.age / 3.2;
    if (progress > 1.4) return false;
    const radius = wave.maxRadius * Math.min(progress, 1.25);
    const alpha = Math.max(0, 0.35 - progress * 0.25);
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.strokeStyle = `rgba(255, 250, 220, ${alpha})`;
    ctx.lineWidth = 6 + radius * 0.02;
    ctx.beginPath();
    ctx.arc(wave.x, wave.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return true;
  });
}

function drawFissures(dt = 0) {
  const scenario = state.armageddon;
  if (!scenario.fissures) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  scenario.fissures.forEach((fissure) => {
    fissure.flicker += dt * 6;
    ctx.lineWidth = 3;
    ctx.strokeStyle = `rgba(255, 120, 80, ${0.45 + Math.sin(fissure.flicker) * 0.25})`;
    ctx.beginPath();
    fissure.points.forEach((pt, index) => {
      if (index === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y - Math.sin(fissure.flicker + index) * 4);
    });
    ctx.stroke();

    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(20, 8, 30, 0.8)";
    ctx.beginPath();
    fissure.points.forEach((pt, index) => {
      if (index === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y + 3);
    });
    ctx.stroke();
  });
  ctx.restore();
}

function updateMushroomCloud(mushroom, dt) {
  if (!mushroom) return;
  mushroom.age += dt;
  const rise = Math.min(1, mushroom.age / 3.5);
  const spread = Math.min(1, Math.max(0, (mushroom.age - 0.8) / 4));
  const dissipation = Math.max(0, mushroom.age - 10) / 6;
  const trunkHeight = lerp(0, state.height * 0.32, rise);
  const stemWidth = lerp(state.width * 0.02, state.width * 0.05, rise);
  const capRadius = lerp(state.width * 0.05, state.width * 0.24, spread);
  const capHeight = lerp(state.height * 0.04, state.height * 0.18, spread);
  const topY = mushroom.y - trunkHeight;

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  const stemGradient = ctx.createLinearGradient(mushroom.x, mushroom.y, mushroom.x, topY);
  stemGradient.addColorStop(0, `rgba(255, 120, 80, ${0.6 - dissipation * 0.3})`);
  stemGradient.addColorStop(0.4, `rgba(255, 190, 120, ${0.45 - dissipation * 0.3})`);
  stemGradient.addColorStop(1, `rgba(240, 240, 255, ${0.35 - dissipation * 0.25})`);
  ctx.fillStyle = stemGradient;
  ctx.beginPath();
  ctx.moveTo(mushroom.x - stemWidth, mushroom.y);
  ctx.lineTo(mushroom.x - stemWidth * 0.6, topY);
  ctx.lineTo(mushroom.x + stemWidth * 0.6, topY);
  ctx.lineTo(mushroom.x + stemWidth, mushroom.y);
  ctx.closePath();
  ctx.fill();

  const capGradient = ctx.createRadialGradient(mushroom.x, topY - capHeight * 0.2, capRadius * 0.3, mushroom.x, topY, capRadius * 1.1);
  capGradient.addColorStop(0, `rgba(255, 255, 255, ${0.4 - dissipation * 0.2})`);
  capGradient.addColorStop(0.5, `rgba(240, 180, 120, ${0.45 - dissipation * 0.2})`);
  capGradient.addColorStop(1, `rgba(80, 40, 20, ${0.3 - dissipation * 0.2})`);
  ctx.fillStyle = capGradient;
  ctx.beginPath();
  ctx.ellipse(mushroom.x, topY, capRadius, capHeight, 0, 0, Math.PI * 2);
  ctx.fill();

  const plumeAlpha = Math.max(0, 0.25 - dissipation * 0.2);
  if (plumeAlpha > 0) {
    ctx.fillStyle = `rgba(255, 255, 255, ${plumeAlpha})`;
    ctx.beginPath();
    ctx.ellipse(mushroom.x, topY - capHeight * 0.6, capRadius * 0.6, capHeight * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  if (mushroom.age > 18) {
    state.armageddon.mushroom = null;
  }
}

/**
 * Animates the snowfall overlay, looping flakes when they exit the viewport.
 */
function updateBlizzard(dt) {
  const flakes = state.armageddon.snowflakes;
  if (!flakes || flakes.length === 0) return;
  const { width, height } = state;
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  flakes.forEach((flake) => {
    flake.phase += dt * 1.3;
    flake.y += flake.speed * dt;
    flake.x += Math.sin(flake.phase) * flake.drift * dt;
    if (flake.y > height + 10) {
      flake.y = -10;
      flake.x = Math.random() * width;
    }
    if (flake.x < -10) flake.x = width + 10;
    if (flake.x > width + 10) flake.x = -10;
    const alpha = 0.15 + Math.sin(flake.phase * 2) * 0.1;
    ctx.fillStyle = `rgba(180, 220, 255, ${alpha})`;
    ctx.beginPath();
    ctx.arc(flake.x, flake.y, flake.size, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/**
 * Paints dynamic aurora ribbons across the sky using additive gradients.
 */
function drawAurora(dt) {
  const scenario = state.armageddon;
  scenario.auroraPhase += dt * 0.25;
  const { width, height } = state;
  const auroraHeight = height * 0.28;
  const pulses = 4;
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  for (let i = 0; i < pulses; i++) {
    const phase = scenario.auroraPhase + i * 1.2;
    const gradient = ctx.createLinearGradient(0, 0, width, 0);
    gradient.addColorStop(0, "rgba(0, 0, 0, 0)");
    gradient.addColorStop(0.2, `rgba(120, 255, 255, ${0.08 + 0.05 * Math.sin(phase * 1.5)})`);
    gradient.addColorStop(0.5, `rgba(80, 180, 255, ${0.16 + 0.08 * Math.sin(phase * 2)})`);
    gradient.addColorStop(0.8, `rgba(190, 160, 255, ${0.1 + 0.06 * Math.cos(phase * 1.3)})`);
    gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = gradient;
    const offsetY = Math.sin(phase * 2.6 + i) * 40;
    ctx.beginPath();
    ctx.moveTo(0, auroraHeight + offsetY);
    for (let x = 0; x <= width; x += 40) {
      const warp = Math.sin((x / width) * Math.PI * 2 + phase) * 40;
      ctx.lineTo(x, auroraHeight + offsetY + warp - Math.cos((x / width) * Math.PI + phase) * 20);
    }
    ctx.lineTo(width, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Animates and renders crystalline shards that erupt from the impact crater.
 */
function drawIceShards(dt) {
  const scenario = state.armageddon;
  scenario.iceShards = scenario.iceShards.filter((shard) => {
    shard.life -= dt;
    if (shard.life <= 0) return false;
    shard.vy += state.height * 0.25 * dt;
    shard.x += shard.vx * dt;
    shard.y += shard.vy * dt;
    shard.rotation += shard.spin * dt;
    ctx.save();
    ctx.translate(shard.x, shard.y);
    ctx.rotate(shard.rotation);
    ctx.globalCompositeOperation = "lighter";
    const gradient = ctx.createLinearGradient(0, -shard.size, 0, shard.size);
    gradient.addColorStop(0, "rgba(200, 255, 255, 0.8)");
    gradient.addColorStop(0.4, "rgba(120, 220, 255, 0.6)");
    gradient.addColorStop(1, "rgba(20, 120, 200, 0.0)");
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(0, -shard.size);
    ctx.lineTo(shard.size * 0.4, shard.size * 0.9);
    ctx.lineTo(-shard.size * 0.4, shard.size * 0.9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return shard.y < state.height + 120;
  });
}
function updateShips(dt) {
  const scenario = state.armageddon;
  if (!scenario.ships || scenario.ships.length === 0) return;
  const target = scenario.asteroid && scenario.asteroid.alive ? scenario.asteroid : { x: state.width * 0.55, y: state.height * 0.6, radius: 80 };
  scenario.ships.forEach((ship) => {
    const dx = target.x - ship.x;
    const dy = target.y - ship.y;
    const dist = Math.max(0.001, Math.hypot(dx, dy));
    const directionX = dx / dist;
    const directionY = dy / dist;

    ship.vx += directionX * ship.speed * dt * 0.5;
    ship.vy += directionY * ship.speed * dt * 0.5;
    ship.vx *= 0.92;
    ship.vy *= 0.92;
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    ship.angle = Math.atan2(ship.vy, ship.vx);

    const interceptRadius = target.radius * 1.8;
    if (dist < interceptRadius && !scenario.asteroid?.impact) {
      ship.beam = 0.35;
      scenario.debris.push({
        x: ship.x + Math.cos(ship.angle) * 12,
        y: ship.y + Math.sin(ship.angle) * 12,
        vx: randomRange(-40, 40),
        vy: randomRange(-120, -40),
        life: randomRange(0.45, 0.8),
        color: "rgba(120, 240, 255, 0.8)",
        radius: randomRange(2, 5),
      });
      if (scenario.asteroid) {
        scenario.asteroid.vx += directionX * -state.width * 0.02 * dt;
        scenario.asteroid.vy += directionY * -state.height * 0.02 * dt;
      }
    } else {
      ship.beam = Math.max(0, ship.beam - dt);
    }
  });
}

function drawShips() {
  const scenario = state.armageddon;
  if (!scenario.ships) return;
  scenario.ships.forEach((ship) => {
    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.rotate(ship.angle);
    ctx.globalCompositeOperation = "lighter";
    const hullGradient = ctx.createLinearGradient(-18, 0, 18, 0);
    hullGradient.addColorStop(0, "rgba(80, 150, 255, 0.2)");
    hullGradient.addColorStop(0.5, "rgba(180, 240, 255, 0.9)");
    hullGradient.addColorStop(1, "rgba(110, 160, 255, 0.2)");
    ctx.fillStyle = hullGradient;
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-16, -10);
    ctx.lineTo(-12, 0);
    ctx.lineTo(-16, 10);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "rgba(120, 255, 240, 0.8)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-10, -8);
    ctx.lineTo(-12, 8);
    ctx.stroke();

    if (ship.beam > 0) {
      const beamLength = 120;
      ctx.strokeStyle = `rgba(120, 255, 255, ${ship.beam * 2})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(18, 0);
      ctx.lineTo(18 + beamLength, 0);
      ctx.stroke();
    }

    ctx.restore();
  });
}

/**
 * Moves the dragon companion through the scene, aligning it with the asteroid
 * threat and modulating flame output based on the battle state.
 */
function updateDragon(dt) {
  const scenario = state.armageddon;
  const dragon = scenario.dragon;
  if (!dragon) return;
  dragon.wing += dt * 4;
  const targetSpeed = -state.width * (0.1 + scenario.intensity * 0.1 + (scenario.asteroid?.impact ? 0.04 : 0));
  dragon.vx = lerp(dragon.vx, targetSpeed, dt * 1.8);
  dragon.x += dragon.vx * dt;
  const anchorY = scenario.asteroid && scenario.asteroid.alive ? scenario.asteroid.y - state.height * 0.28 : state.height * 0.34;
  dragon.y += (anchorY - dragon.y) * dt * 0.6;
  dragon.y += Math.sin(dragon.wing * 0.7) * 24 * dt;
  dragon.sorrow = clamp(dragon.sorrow + (scenario.asteroid?.impact ? dt * 0.3 : dt * 0.15), 0, 1);
  if (scenario.asteroid && !scenario.asteroid.impact) {
    dragon.flame = lerp(dragon.flame, 1, dt * 0.8);
  } else {
    dragon.flame = lerp(dragon.flame, 0, dt * 0.5);
  }
  if (dragon.x < -260) {
    dragon.x = state.width + 200;
    dragon.y = state.height * (0.26 + Math.random() * 0.12);
  }
}

/**
 * Renders the dragon silhouette, wings, flame breath, and trailing shimmer.
 */
function drawDragon() {
  const dragon = state.armageddon.dragon;
  if (!dragon) return;
  ctx.save();
  ctx.translate(dragon.x, dragon.y);
  ctx.scale(dragon.scale ?? 1.3, dragon.scale ?? 1.3);
  ctx.strokeStyle = "rgba(90, 220, 255, 0.9)";
  ctx.fillStyle = "rgba(70, 190, 255, 0.6)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-60, 12);
  ctx.quadraticCurveTo(-30, -32 - Math.sin(dragon.wing) * 20, 20, -18);
  ctx.quadraticCurveTo(52, -4, 78, 12);
  ctx.lineTo(60, 18);
  ctx.quadraticCurveTo(28, 4, -60, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "rgba(30, 150, 255, 0.7)";
  ctx.beginPath();
  ctx.moveTo(70, -4);
  ctx.lineTo(98, 4);
  ctx.lineTo(96, 18);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
  ctx.beginPath();
  ctx.arc(70, -2, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(0, 120, 255, 0.9)";
  ctx.beginPath();
  ctx.arc(72, -2, 3, 0, Math.PI * 2);
  ctx.fill();

  if (dragon.flame > 0.05) {
    const flameGradient = ctx.createLinearGradient(78, 0, 140, 0);
    flameGradient.addColorStop(0, `rgba(255, 255, 255, ${dragon.flame})`);
    flameGradient.addColorStop(0.4, `rgba(120, 255, 255, ${dragon.flame * 0.75})`);
    flameGradient.addColorStop(1, "rgba(0, 200, 255, 0)");
    ctx.fillStyle = flameGradient;
    ctx.beginPath();
    ctx.moveTo(78, -4);
    ctx.quadraticCurveTo(140, 0, 168, -16);
    ctx.quadraticCurveTo(136, 4, 78, 6);
    ctx.fill();
  }
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.strokeStyle = `rgba(120, 200, 255, ${0.45 + 0.35 * (1 - dragon.sorrow)})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(dragon.x - 110, dragon.y + 8);
  ctx.lineTo(dragon.x - 170, dragon.y + 32 + Math.sin(dragon.wing) * 10);
  ctx.stroke();
  ctx.restore();
}

/**
 * Updates the moonlit wizard guardian, driving staff animation and hope aura.
 */
function updateWizard(dt) {
  const scenario = state.armageddon;
  const wizard = scenario.wizard;
  if (!wizard) return;
  wizard.staff += dt * 1.6;
  wizard.aura = Math.sin(wizard.staff) * 0.5 + 0.5;
  wizard.hope = clamp(wizard.hope + (scenario.asteroid?.impact ? dt * -0.05 : dt * 0.25), 0, 1);
}

/**
 * Draws the wizard, staff glow, and protective aura on the horizon line.
 */
function drawWizard() {
  const wizard = state.armageddon.wizard;
  if (!wizard) return;
  const { x, y } = wizard;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "rgba(80, 70, 180, 0.9)";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-26, 48);
  ctx.lineTo(26, 48);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "rgba(220, 210, 235, 0.95)";
  ctx.beginPath();
  ctx.arc(0, -16, 12, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "rgba(180, 150, 255, 0.9)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-6, 4);
  ctx.lineTo(-6, -42);
  ctx.stroke();

  const staffGlow = 0.45 + wizard.aura * 0.4;
  ctx.fillStyle = `rgba(180, 150, 255, ${staffGlow})`;
  ctx.beginPath();
  ctx.arc(-6, -46, 8 + Math.sin(wizard.staff * 2) * 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalCompositeOperation = "lighter";
  ctx.lineWidth = 2;
  ctx.strokeStyle = `rgba(120, 220, 255, ${0.5 + wizard.hope * 0.3})`;
  ctx.beginPath();
  ctx.moveTo(-6, -46);
  ctx.lineTo(-6, -160 - wizard.hope * 40);
  ctx.stroke();

  ctx.globalCompositeOperation = "screen";
  ctx.fillStyle = `rgba(90, 160, 255, ${0.25 + wizard.hope * 0.35})`;
  ctx.beginPath();
  ctx.ellipse(0, 38, 34, 18, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Keeps celebratory fireworks firing throughout Armageddon, swapping palettes
 * based on the emotional phase (hopeful vs. icefall aftermath).
 */
function sustainArmageddonFireworks(dt) {
  const scenario = state.armageddon;
  scenario.nextFirework -= dt;
  if (scenario.nextFirework > 0) return;

  const hopeful = !(scenario.asteroid && scenario.asteroid.impact);
  const icePhase = scenario.iceShards && scenario.iceShards.length > 0;
  const palettes = icePhase
    ? [
        ["#c7f9ff", "#72ddf7"],
        ["#e0f2ff", "#8ec5ff"],
        ["#b8c0ff", "#80ffdb"],
      ]
    : hopeful
      ? [
          ["#7fffd4", "#e0f7fa"],
          ["#a5f3fc", "#fcd34d"],
          ["#94d2bd", "#ee9b00"],
        ]
      : [
          ["#ff6b6b", "#ffe66d"],
          ["#ffadad", "#ffd6a5"],
          ["#ff4d6d", "#c9184a"],
        ];
  const profileOptions = icePhase ? ["ring", "comet", "palm"] : hopeful ? ["ring", "peony", "palm"] : ["willow", "burst", "crossette"];
  const palette = randomChoice(palettes);
  const sparkle = icePhase ? randomRange(0.7, 0.95) : randomRange(0.6, 0.9);
  launchFirework({
    profile: randomChoice(profileOptions),
    primaryColor: palette[0],
    secondaryColor: palette[1],
    launchAngle: randomRange(65, 115),
    launchVelocity: randomRange(82, 118),
    explosionDelay: randomRange(1.1, 1.9),
    particleCount: Math.floor(randomRange(180, 260)),
    trailDuration: randomRange(0.55, 0.8),
    sparkleIntensity: sparkle,
    launchPoint: { x: state.width * randomRange(0.2, 0.8), y: state.height - 6 },
  });
  scenario.nextFirework = randomRange(0.18, 0.38);
}

/**
 * Registers all UI event handlers, wiring DOM controls to state mutations and
 * feature entry points.
 */
function setupEventListeners() {
  elements.toggleGrid.addEventListener("click", () => {
    state.showGrid = !state.showGrid;
    elements.toggleGrid.textContent = state.showGrid ? "Hide Horizon Grid" : "Toggle Horizon Grid";
  });

  elements.skyColorTop.addEventListener("input", () => {
    state.skyGradientTop = elements.skyColorTop.value;
    updateInstructionPreview();
  });

  elements.skyColorBottom.addEventListener("input", () => {
    state.skyGradientBottom = elements.skyColorBottom.value;
    updateInstructionPreview();
  });

  const updateMoon = () => {
    state.moon.phase = parseFloat(elements.moonPhase.value);
    state.moon.altitude = parseFloat(elements.moonAltitude.value);
    state.moon.azimuth = parseFloat(elements.moonAzimuth.value);
  };
  elements.moonPhase.addEventListener("input", updateMoon);
  elements.moonAltitude.addEventListener("input", updateMoon);
  elements.moonAzimuth.addEventListener("input", updateMoon);

  elements.groundGlow.addEventListener("input", () => {
    state.groundGlow = parseFloat(elements.groundGlow.value);
  });

  elements.windDirection.addEventListener("input", () => {
    state.windDirection = parseFloat(elements.windDirection.value);
    updateInstructionPreview();
  });

  elements.windPower.addEventListener("input", () => {
    state.windPower = parseFloat(elements.windPower.value);
    updateInstructionPreview();
  });

  elements.launchNow.addEventListener("click", () => {
    launchFirework(getSettingsFromControls(), { record: true, name: elements.eventName.value });
  });

  elements.simulateSpread.addEventListener("click", simulateSpread);

  elements.startRecording.addEventListener("click", startRecording);
  elements.stopRecording.addEventListener("click", stopRecording);
  elements.playSequence.addEventListener("click", playSequence);
  elements.pauseSequence.addEventListener("click", pauseSequence);
  elements.resetSequence.addEventListener("click", () => resetSequence());

  elements.shuffleTimeline.addEventListener("click", shuffleSequence);
  elements.normalizeTiming.addEventListener("click", normalizeTiming);

  elements.updateEvent.addEventListener("click", updateSelectedEvent);
  elements.duplicateEvent.addEventListener("click", duplicateSelectedEvent);
  elements.deleteEvent.addEventListener("click", deleteSelectedEvent);
  elements.snapToBeat.addEventListener("click", snapToBeatGrid);

  elements.exportSequence.addEventListener("click", exportJSON);
  elements.exportCSV.addEventListener("click", exportCSV);
  elements.importSequence.addEventListener("click", () => elements.importFile.click());
  elements.importFile.addEventListener("change", importFile);

  elements.musicFile.addEventListener("change", handleMusicUpload);
  elements.playMusic.addEventListener("click", () => {
    if (state.musicTrack) {
      state.musicTrack.play();
      elements.musicStatus.textContent = `Music: Playing (${state.musicTrack.dataset.name ?? "track"})`;
    }
  });
  elements.pauseMusic.addEventListener("click", () => {
    if (state.musicTrack) {
      state.musicTrack.pause();
      elements.musicStatus.textContent = "Music: Paused";
    }
  });
  elements.clearMusic.addEventListener("click", clearMusic);

  elements.generateStoryboard.addEventListener("click", generateStoryboard);
  elements.loadSample.addEventListener("click", loadSampleShowcase);
  elements.remixButton.addEventListener("click", triggerRemixMayhem);
  elements.armageddonButton.addEventListener("click", triggerArmageddon);
  canvas.addEventListener("click", handleCanvasClick);
}

window.addEventListener("load", () => {
  resizeCanvas();
  setupEventListeners();
  updateStatusIndicators();
  updateInstructionPreview();
  enableEditorActions(false);
  window.addEventListener("resize", () => {
    resizeCanvas();
  });
  requestAnimationFrame(animate);
  window.setTimeout(() => {
    elements.remixButton.classList.remove("flash");
  }, 7000);
});
