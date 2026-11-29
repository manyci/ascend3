/* ASCEND — High-craft 2D Canvas Anatomical Demonstration for Neck Curls.
   Features a sculpted side-profile athlete on a studio bench, articulated cervical kinematics
   (chin-tuck initiation -> safe concentric curl -> controlled eccentric return),
   and dynamic orange + purple sternocleidomastoid (SCM) & anterior flexor activation. */
window.LM = window.LM || {};

(function () {
  const tr = (k, fb) => (LM.I18n && LM.I18n.content ? LM.I18n.content(k, fb) : LM.t ? LM.t(k, fb) : fb);
  const E = s => (LM.esc ? LM.esc(s) : String(s == null ? '' : s));

  const LOGICAL_W = 440;
  const LOGICAL_H = 264;
  const CYCLE_MS = 4600;
  const MAX_FLEX_DEG = 32;

  /* Persistent runtime state so phase switches & pause/resume interpolate smoothly without snapping */
  const runtime = {
    rafId: 0,
    lastTs: 0,
    cyclePos: 0.08,
    smoothFlex: 0,
    smoothChinTuck: 0,
    smoothActivation: 0,
    phase: 'all',
    paused: false,
    lastAnimKey: -1,
    activeCanvas: null,
    resizeObserver: null
  };

  function isReducedMotion() {
    try {
      if (document.documentElement.dataset.motion === 'off') return true;
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    } catch (e) {}
    return false;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeInOutCubic(t) {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function easeOutCubic(t) {
    const x = clamp(t, 0, 1);
    return 1 - Math.pow(1 - x, 3);
  }

  /* Compute biomechanical target pose from normalized cycle position u in [0, 1).
     Phases:
     - 0.00..0.12 : Neutral bench setup & relaxed jaw
     - 0.12..0.44 : Chin-tuck initiation + smooth concentric curl up to ~32 deg
     - 0.44..0.56 : Brief controlled isometric hold near peak flexion
     - 0.56..0.92 : Slow, controlled 2.5s-equivalent eccentric return (no drop)
     - 0.92..1.00 : Settle calmly back at neutral horizontal alignment */
  function sampleCycle(u) {
    const t = ((u % 1) + 1) % 1;
    let flex = 0;
    let chinTuck = 0;
    let activation = 0;
    let phaseTag = 'SETUP';

    if (t < 0.12) {
      const k = t / 0.12;
      flex = 0;
      chinTuck = easeInOutCubic(k) * 0.18;
      activation = 0.08;
      phaseTag = 'SETUP';
    } else if (t < 0.44) {
      const k = (t - 0.12) / 0.32;
      const tuckK = clamp(k / 0.35, 0, 1);
      chinTuck = lerp(0.18, 1.0, easeOutCubic(tuckK));
      flex = easeInOutCubic(k);
      activation = 0.22 + 0.78 * easeOutCubic(k);
      phaseTag = 'CONCENTRIC';
    } else if (t < 0.56) {
      const k = (t - 0.44) / 0.12;
      flex = 1.0 - 0.015 * Math.sin(k * Math.PI);
      chinTuck = 1.0;
      activation = 0.95 + 0.05 * Math.sin(k * Math.PI);
      phaseTag = 'HOLD';
    } else if (t < 0.92) {
      const k = (t - 0.56) / 0.36;
      flex = 1.0 - easeInOutCubic(k);
      chinTuck = lerp(1.0, 0.12, easeInOutCubic(clamp((k - 0.2) / 0.8, 0, 1)));
      activation = lerp(0.84, 0.16, easeInOutCubic(k));
      phaseTag = 'ECCENTRIC';
    } else {
      const k = (t - 0.92) / 0.08;
      flex = 0;
      chinTuck = lerp(0.12, 0.0, easeInOutCubic(k));
      activation = lerp(0.16, 0.08, k);
      phaseTag = 'SETUP';
    }

    return { flex, chinTuck, activation, phaseTag };
  }

  function targetForStaticPhase(phase, elapsedMs) {
    if (phase === 0) {
      return { flex: 0.0, chinTuck: 0.15, activation: 0.10, phaseTag: 'SETUP' };
    }
    if (phase === 1) {
      const micro = isReducedMotion() ? 0 : Math.sin(elapsedMs * 0.0024) * 0.04;
      return { flex: 0.96 + micro, chinTuck: 1.0, activation: 0.96, phaseTag: 'CONCENTRIC' };
    }
    if (phase === 2) {
      const micro = isReducedMotion() ? 0.42 : 0.42 + Math.sin(elapsedMs * 0.0018) * 0.12;
      return { flex: micro, chinTuck: 0.55, activation: 0.58, phaseTag: 'ECCENTRIC' };
    }
    return sampleCycle(runtime.cyclePos);
  }

  function deg2rad(d) {
    return (d * Math.PI) / 180;
  }

  function rotatePoint(px, py, ox, oy, rad) {
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    const dx = px - ox;
    const dy = py - oy;
    return { x: ox + dx * c - dy * s, y: oy + dx * s + dy * c };
  }

  function roundRectPath(ctx, x, y, w, h, radii) {
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, radii);
      return;
    }
    const r = Array.isArray(radii) ? radii : [radii, radii, radii, radii];
    const [tl, tr, br, bl] = [r[0] || 0, r[1] ?? r[0] ?? 0, r[2] ?? r[0] ?? 0, r[3] ?? r[1] ?? r[0] ?? 0];
    ctx.beginPath();
    ctx.moveTo(x + tl, y);
    ctx.lineTo(x + w - tr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
    ctx.lineTo(x + w, y + h - br);
    ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
    ctx.lineTo(x + bl, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
    ctx.lineTo(x, y + tl);
    ctx.quadraticCurveTo(x, y, x + tl, y);
    ctx.closePath();
  }

  /* Main 2D anatomical biomechanical draw routine */
  function drawFrame(ctx, w, h, state) {
    const scale = Math.min(w / LOGICAL_W, h / LOGICAL_H);
    const offX = (w - LOGICAL_W * scale) * 0.5;
    const offY = (h - LOGICAL_H * scale) * 0.5;

    ctx.save();
    ctx.clearRect(0, 0, w, h);

    /* 1. Studio obsidian backdrop & atmospheric lighting */
    const bgGrad = ctx.createRadialGradient(w * 0.56, h * 0.42, 16, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    bgGrad.addColorStop(0, '#181824');
    bgGrad.addColorStop(0.58, '#0f1017');
    bgGrad.addColorStop(1, '#08080c');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.translate(offX, offY);
    ctx.scale(scale, scale);

    const flex = clamp(state.flex, 0, 1.05);
    const chinTuck = clamp(state.chinTuck, 0, 1);
    const act = clamp(state.activation, 0, 1);
    const phaseTag = state.phaseTag || 'SETUP';

    /* Dual orange + purple ambient glow centered on cervical flexors & cranium */
    const orangeAura = ctx.createRadialGradient(268, 134 - flex * 22, 6, 268, 134 - flex * 22, 118);
    orangeAura.addColorStop(0, `rgba(255, 107, 26, ${(0.10 + act * 0.22).toFixed(3)})`);
    orangeAura.addColorStop(0.55, `rgba(255, 107, 26, ${(0.03 + act * 0.08).toFixed(3)})`);
    orangeAura.addColorStop(1, 'rgba(255, 107, 26, 0)');
    ctx.fillStyle = orangeAura;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    const purpleAura = ctx.createRadialGradient(322, 102 - flex * 34, 8, 322, 102 - flex * 34, 132);
    purpleAura.addColorStop(0, `rgba(167, 139, 250, ${(0.12 + act * 0.14).toFixed(3)})`);
    purpleAura.addColorStop(0.6, 'rgba(139, 92, 246, 0.04)');
    purpleAura.addColorStop(1, 'rgba(139, 92, 246, 0)');
    ctx.fillStyle = purpleAura;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    /* Subtle studio floor shadow & neutral horizontal reference line */
    ctx.save();
    const floorY = 236;
    const floorGrad = ctx.createLinearGradient(28, floorY, 396, floorY);
    floorGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    floorGrad.addColorStop(0.3, 'rgba(167, 139, 250, 0.14)');
    floorGrad.addColorStop(0.7, 'rgba(255, 107, 26, 0.14)');
    floorGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.strokeStyle = floorGrad;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(28, floorY);
    ctx.lineTo(396, floorY);
    ctx.stroke();

    /* Neutral cervical horizontal baseline */
    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.13)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(222, 148);
    ctx.lineTo(384, 148);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    /* 2. Studio Weight Bench (dark upholstered pad + brushed steel support) */
    ctx.save();
    /* Steel legs & crossbeam */
    ctx.fillStyle = '#14141c';
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.14)';
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, 78, 200, 14, 36, 3); ctx.fill(); ctx.stroke();
    roundRectPath(ctx, 210, 200, 14, 36, 3); ctx.fill(); ctx.stroke();
    roundRectPath(ctx, 62, 231, 46, 5, 2.5); ctx.fill(); ctx.stroke();
    roundRectPath(ctx, 194, 231, 46, 5, 2.5); ctx.fill(); ctx.stroke();

    /* Under-bench frame rail */
    ctx.fillStyle = '#1b1b26';
    roundRectPath(ctx, 64, 195, 174, 8, 3);
    ctx.fill();

    /* Upholstered bench cushion ending cleanly at x = 246 beneath shoulder blades */
    const padGrad = ctx.createLinearGradient(0, 172, 0, 200);
    padGrad.addColorStop(0, '#2c2c3a');
    padGrad.addColorStop(0.28, '#1d1d27');
    padGrad.addColorStop(1, '#121218');
    ctx.fillStyle = padGrad;
    roundRectPath(ctx, 38, 173, 208, 25, [8, 10, 8, 8]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.15;
    ctx.stroke();

    /* Subtle rim highlight on top edge of bench */
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.24)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(46, 174.5);
    ctx.lineTo(238, 174.5);
    ctx.stroke();
    ctx.restore();

    /* 3. Kinematic Anchors (Shoulder / C7 pivot -> Cervical Curve -> Occiput / Skull) */
    const c7Pivot = { x: 238, y: 151 }; // lower cervical pivot just over the shoulder/bench edge
    const neckLen = 53;
    const flexRad = deg2rad(MAX_FLEX_DEG * flex); // curls UPWARD (-y) toward chest (left/top)
    const neckAngle = -flexRad; // 0 rad = horizontal rightward; negative rotates counter-clockwise (upward)
    const headBase = {
      x: c7Pivot.x + Math.cos(neckAngle) * neckLen,
      y: c7Pivot.y + Math.sin(neckAngle) * neckLen
    };
    // Subtle initial chin-tuck rotation adds natural nodding flexion at atlanto-occipital joint
    const headAngle = neckAngle * 1.12 - deg2rad(9.5 * chinTuck);

    /* Safe ROM Motion Arc Guide (from 0 deg neutral up to 32 deg flexion) */
    ctx.save();
    const arcR = 114;
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.22)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.arc(c7Pivot.x, c7Pivot.y, arcR, -deg2rad(MAX_FLEX_DEG + 3), 0.03);
    ctx.stroke();
    ctx.setLineDash([]);

    /* Active progress sweep along arc */
    if (flex > 0.02) {
      const arcGrad = ctx.createLinearGradient(c7Pivot.x + arcR, c7Pivot.y, c7Pivot.x + arcR * 0.8, c7Pivot.y - 68);
      arcGrad.addColorStop(0, 'rgba(167, 139, 250, 0.72)');
      arcGrad.addColorStop(1, 'rgba(255, 107, 26, 0.95)');
      ctx.strokeStyle = arcGrad;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(c7Pivot.x, c7Pivot.y, arcR, -flexRad, 0);
      ctx.stroke();
    }

    /* End-stop tick marks on arc */
    const p0 = { x: c7Pivot.x + arcR, y: c7Pivot.y };
    const pMax = rotatePoint(c7Pivot.x + arcR, c7Pivot.y, c7Pivot.x, c7Pivot.y, -deg2rad(MAX_FLEX_DEG));
    ctx.fillStyle = 'rgba(245, 245, 247, 0.42)';
    ctx.beginPath();
    ctx.arc(p0.x, p0.y, 2.2, 0, Math.PI * 2);
    ctx.arc(pMax.x, pMax.y, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    /* 4. Athlete Upper Torso, Chest, Trapezius & Resting Arm (Static Anchor on Bench) */
    ctx.save();
    const torsoGrad = ctx.createLinearGradient(88, 114, 180, 176);
    torsoGrad.addColorStop(0, '#2a2b3a');
    torsoGrad.addColorStop(0.55, '#1d1e29');
    torsoGrad.addColorStop(1, '#14141c');
    ctx.fillStyle = torsoGrad;
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.42)';
    ctx.lineWidth = 1.75;
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(46, 173);
    ctx.lineTo(46, 138);
    ctx.bezierCurveTo(88, 135, 128, 124, 168, 116);
    ctx.bezierCurveTo(194, 111, 218, 115, 232, 126);
    ctx.bezierCurveTo(239, 132, 244, 144, 244, 159);
    ctx.bezierCurveTo(244, 170, 235, 173, 224, 173);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    /* Pectoral & clavicular contour highlights */
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(156, 125);
    ctx.quadraticCurveTo(195, 121, 224, 133);
    ctx.stroke();

    /* Deltoid cap + upper arm resting comfortably along the side */
    const armGrad = ctx.createLinearGradient(210, 136, 120, 172);
    armGrad.addColorStop(0, '#313244');
    armGrad.addColorStop(1, '#191a24');
    ctx.fillStyle = armGrad;
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.36)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(222, 136);
    ctx.bezierCurveTo(240, 136, 245, 158, 228, 167);
    ctx.bezierCurveTo(198, 172, 152, 172, 108, 170);
    ctx.bezierCurveTo(96, 169, 96, 155, 110, 154);
    ctx.bezierCurveTo(148, 152, 186, 146, 206, 139);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    /* 5. Articulated Neck & Highlighted Anterior Neck Muscles (SCM + Deep Flexors) */
    ctx.save();
    const napeBase = { x: 240, y: 170 };
    const throatBase = { x: 230, y: 127 };

    const napeHeadPt = rotatePoint(11, 14, 0, 0, headAngle);
    const throatHeadPt = rotatePoint(-2, -13, 0, 0, headAngle);
    const napeTopLocal = { x: headBase.x + napeHeadPt.x, y: headBase.y + napeHeadPt.y };
    const throatTopLocal = { x: headBase.x + throatHeadPt.x, y: headBase.y + throatHeadPt.y };

    const midCervix = {
      x: (c7Pivot.x + headBase.x) * 0.5 + Math.sin(neckAngle * 0.5) * 6,
      y: (c7Pivot.y + headBase.y) * 0.5 - Math.cos(neckAngle * 0.5) * 2
    };

    const neckGrad = ctx.createLinearGradient(throatBase.x, throatBase.y, napeTopLocal.x, napeTopLocal.y);
    neckGrad.addColorStop(0, '#373446');
    neckGrad.addColorStop(0.55, '#272634');
    neckGrad.addColorStop(1, '#1c1b26');

    ctx.fillStyle = neckGrad;
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.56)';
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    ctx.moveTo(throatBase.x, throatBase.y);
    ctx.quadraticCurveTo(
      (throatBase.x + throatTopLocal.x) * 0.5 + 2,
      (throatBase.y + throatTopLocal.y) * 0.5 + 3 * (1 - flex),
      throatTopLocal.x,
      throatTopLocal.y
    );
    ctx.lineTo(napeTopLocal.x, napeTopLocal.y);
    ctx.quadraticCurveTo(
      (napeBase.x + napeTopLocal.x) * 0.5 - 2,
      (napeBase.y + napeTopLocal.y) * 0.5 + 3,
      napeBase.x,
      napeBase.y
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    /* Subtle Cervical Spine Track (6 vertebral points showing healthy curved alignment) */
    ctx.save();
    for (let i = 0; i <= 5; i++) {
      const f = i / 5;
      const vx = lerp(c7Pivot.x + 2, headBase.x - 1, f) + Math.sin(f * Math.PI) * (-4 * flex + 2);
      const vy = lerp(c7Pivot.y + 4, headBase.y + 3, f) + Math.sin(f * Math.PI) * (-3 * flex + 1.5);
      ctx.fillStyle = i === 0 || i === 5 ? 'rgba(167, 139, 250, 0.72)' : 'rgba(167, 139, 250, 0.42)';
      ctx.beginPath();
      ctx.arc(vx, vy, i === 0 ? 2.4 : 1.7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    /* Anatomically Anchored Sternocleidomastoid (SCM) & Deep Anterior Flexor Highlight */
    const mastoidAnchor = rotatePoint(15, -7, 0, 0, headAngle);
    const mastoid = { x: headBase.x + mastoidAnchor.x, y: headBase.y + mastoidAnchor.y };
    const sternalOrigin = { x: 233, y: 132 };
    const clavicularOrigin = { x: 239, y: 145 };

    // Smooth GPU-friendly radial halo centered along SCM belly
    if (act > 0.05) {
      const haloCx = lerp(sternalOrigin.x, mastoid.x, 0.5);
      const haloCy = lerp(sternalOrigin.y, mastoid.y, 0.5);
      const haloGrad = ctx.createRadialGradient(haloCx, haloCy, 2, haloCx, haloCy, 34);
      haloGrad.addColorStop(0, `rgba(255, 107, 26, ${(0.22 + act * 0.36).toFixed(3)})`);
      haloGrad.addColorStop(0.55, `rgba(167, 139, 250, ${(0.10 + act * 0.16).toFixed(3)})`);
      haloGrad.addColorStop(1, 'rgba(255, 107, 26, 0)');
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(haloCx, haloCy, 34, 0, Math.PI * 2);
      ctx.fill();
    }

    // Main sculpted SCM muscle belly gradient (ASCEND orange -> violet)
    const scmGrad = ctx.createLinearGradient(sternalOrigin.x, sternalOrigin.y, mastoid.x, mastoid.y);
    scmGrad.addColorStop(0, `rgba(255, 107, 26, ${(0.28 + act * 0.68).toFixed(3)})`);
    scmGrad.addColorStop(0.58, `rgba(249, 115, 22, ${(0.24 + act * 0.62).toFixed(3)})`);
    scmGrad.addColorStop(1, `rgba(167, 139, 250, ${(0.26 + act * 0.64).toFixed(3)})`);

    ctx.fillStyle = scmGrad;
    ctx.strokeStyle = `rgba(255, 146, 72, ${(0.35 + act * 0.62).toFixed(3)})`;
    ctx.lineWidth = 1.2 + act * 0.8;
    ctx.beginPath();
    ctx.moveTo(sternalOrigin.x, sternalOrigin.y);
    ctx.quadraticCurveTo(
      lerp(sternalOrigin.x, mastoid.x, 0.5) - 2,
      lerp(sternalOrigin.y, mastoid.y, 0.5) - 3 - flex * 2.5,
      mastoid.x - 1,
      mastoid.y - 2
    );
    ctx.quadraticCurveTo(mastoid.x + 4, mastoid.y + 3, mastoid.x, mastoid.y + 7);
    ctx.quadraticCurveTo(
      lerp(clavicularOrigin.x, mastoid.x, 0.5) + 3,
      lerp(clavicularOrigin.y, mastoid.y, 0.5) + 2,
      clavicularOrigin.x,
      clavicularOrigin.y
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle longitudinal muscle fiber striations inside SCM
    ctx.strokeStyle = `rgba(255, 236, 214, ${(0.12 + act * 0.36).toFixed(3)})`;
    ctx.lineWidth = 0.9;
    for (let f = -1; f <= 1; f++) {
      ctx.beginPath();
      ctx.moveTo(lerp(sternalOrigin.x, clavicularOrigin.x, 0.5 + f * 0.35), lerp(sternalOrigin.y, clavicularOrigin.y, 0.5 + f * 0.35));
      ctx.quadraticCurveTo(
        lerp(sternalOrigin.x, mastoid.x, 0.5) + f * 1.4,
        lerp(sternalOrigin.y, mastoid.y, 0.5) + f * 2.0 - flex * 1.4,
        mastoid.x + f * 0.8,
        mastoid.y + 2.5 + f * 2.1
      );
      ctx.stroke();
    }

    // Deep anterior neck flexor accent along throat contour
    const deepGrad = ctx.createLinearGradient(throatBase.x, throatBase.y, throatTopLocal.x, throatTopLocal.y);
    deepGrad.addColorStop(0, `rgba(167, 139, 250, ${(0.18 + act * 0.48).toFixed(3)})`);
    deepGrad.addColorStop(1, `rgba(255, 107, 26, ${(0.22 + act * 0.56).toFixed(3)})`);
    ctx.strokeStyle = deepGrad;
    ctx.lineWidth = 2.2 + act * 1.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(throatBase.x + 2, throatBase.y + 1);
    ctx.quadraticCurveTo(
      (throatBase.x + throatTopLocal.x) * 0.5 + 3,
      (throatBase.y + throatTopLocal.y) * 0.5 + 3 * (1 - flex),
      throatTopLocal.x - 1,
      throatTopLocal.y + 1
    );
    ctx.stroke();
    ctx.restore();

    /* 6. Sculpted Side-Profile Head, Jawline, Cranium & Calm Facial Features */
    ctx.save();
    ctx.translate(headBase.x, headBase.y);
    ctx.rotate(headAngle);

    /* Head local coordinates:
       - Facing UPWARD (-y), crown toward RIGHT (+x), chin/submental toward LEFT (-x)
       - Neck connects around x in [-10..16], y in [8..20] */
    const skinGrad = ctx.createRadialGradient(8, -14, 8, 12, -4, 58);
    skinGrad.addColorStop(0, '#413e52');
    skinGrad.addColorStop(0.55, '#2b2938');
    skinGrad.addColorStop(1, '#1c1b26');

    ctx.fillStyle = skinGrad;
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.84)';
    ctx.lineWidth = 1.75;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    ctx.beginPath();
    // Submental / under-chin edge starting from anterior throat
    ctx.moveTo(-4, -15);
    // Clean jawline & chin tip (mental protuberance)
    ctx.quadraticCurveTo(-18, -17, -23, -24);
    ctx.quadraticCurveTo(-26, -29, -22, -31); // chin contour
    // Lower lip & mouth cleft (relaxed, unclenched!)
    ctx.lineTo(-19, -31.5);
    ctx.quadraticCurveTo(-21, -34, -18.5, -35.5);
    // Upper lip & philtrum
    ctx.quadraticCurveTo(-20.5, -37.5, -17.5, -39.5);
    // Nasal base -> nose tip -> nasal bridge
    ctx.lineTo(-19.5, -42.5);
    ctx.quadraticCurveTo(-27, -45.5, -24.5, -49.5);
    ctx.lineTo(-12.5, -55.5);
    // Brow ridge & forehead curving cleanly over cranium
    ctx.quadraticCurveTo(-13.5, -60, -8, -64.5);
    ctx.bezierCurveTo(4, -71, 28, -70, 44, -57);
    // Parietal -> occiput curving back down to nape
    ctx.bezierCurveTo(58, -45, 61, -22, 50, -6);
    ctx.bezierCurveTo(42, 6, 26, 15, 11, 16);
    ctx.quadraticCurveTo(3, 15, 0, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    /* Sculpted Hair & Crown Contour (layered editorial dark volume + violet rim glint) */
    const hairGrad = ctx.createLinearGradient(0, -70, 56, -4);
    hairGrad.addColorStop(0, '#232231');
    hairGrad.addColorStop(1, '#12121a');
    ctx.fillStyle = hairGrad;
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.42)';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(-5, -65);
    ctx.bezierCurveTo(8, -73, 33, -72, 48, -58);
    ctx.bezierCurveTo(61, -44, 63, -20, 51, -4);
    ctx.quadraticCurveTo(43, 8, 30, 12);
    ctx.bezierCurveTo(36, 1, 38, -14, 30, -24);
    ctx.quadraticCurveTo(22, -31, 18, -40);
    ctx.quadraticCurveTo(10, -56, -5, -65);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    /* Crisp Facial Landmarks: Brow, Calm Closed Eye, Ear, Jawline Edge */
    // Eyebrow
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.62)';
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    ctx.moveTo(-11.5, -57.5);
    ctx.quadraticCurveTo(-6, -59.5, -1, -56.5);
    ctx.stroke();

    // Calm focused profile eye
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.56)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(-11, -51);
    ctx.quadraticCurveTo(-7, -49.5, -3.5, -51.5);
    ctx.stroke();

    // Subtle relaxed lip line (shows unclenched jaw)
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.45)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-18.5, -35.5);
    ctx.quadraticCurveTo(-15, -35, -12.5, -36);
    ctx.stroke();

    // Realistic ear above mastoid/SCM origin
    ctx.fillStyle = '#2d2b3c';
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.68)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.ellipse(15, -18, 5.2, 8.2, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.34)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(15.2, -18.5, 2.8, -0.4, Math.PI * 1.1);
    ctx.stroke();

    // Mandibular / jawline border highlight (glows softly orange/purple during tuck & curl)
    ctx.strokeStyle = act > 0.25
      ? `rgba(255, 146, 72, ${(0.45 + act * 0.45).toFixed(3)})`
      : 'rgba(167, 139, 250, 0.48)';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(-19, -20);
    ctx.quadraticCurveTo(-6, -15, 7, -19);
    ctx.stroke();

    ctx.restore();

    /* 7. Minimal Corner Motion & Phase Readout (never obscures anatomy) */
    ctx.save();
    const hudX = 338;
    const hudY = 214;
    const angleDeg = Math.round(MAX_FLEX_DEG * flex);
    const gaugeR = 16;

    // Subtle angle gauge ring
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(hudX, hudY, gaugeR, 0, Math.PI * 2);
    ctx.stroke();

    if (flex > 0.01) {
      ctx.strokeStyle = phaseTag === 'ECCENTRIC' ? '#a78bfa' : '#ff6b1a';
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(hudX, hudY, gaugeR, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * clamp(flex, 0.02, 1));
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(245, 245, 247, 0.88)';
    ctx.font = '700 9.5px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(angleDeg + '°', hudX, hudY + 0.5);

    const tagLabel = phaseTag === 'CONCENTRIC'
      ? tr('demo.nc.tagLift', 'CURL ↑')
      : phaseTag === 'HOLD'
        ? tr('demo.nc.tagHold', 'HOLD')
        : phaseTag === 'ECCENTRIC'
          ? tr('demo.nc.tagLower', 'LOWER ↓')
          : tr('demo.nc.tagStart', 'NEUTRAL');
    ctx.textAlign = 'left';
    ctx.fillStyle = phaseTag === 'ECCENTRIC' ? '#c4b5fd' : phaseTag === 'SETUP' ? 'rgba(245, 245, 247, 0.72)' : '#ff8c4a';
    ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText(tagLabel, hudX + 24, hudY + 0.5);
    ctx.restore();

    ctx.restore();
  }

  function resizeCanvas(canvas) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(220, Math.round(rect.width || canvas.clientWidth || 340));
    const cssH = Math.max(132, Math.round(rect.height || Math.round(cssW * (LOGICAL_H / LOGICAL_W))));
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    return canvas.getContext('2d');
  }

  function renderOnce(canvas, nowMs) {
    const ctx = resizeCanvas(canvas);
    if (!ctx) return;
    drawFrame(ctx, canvas.width, canvas.height, {
      flex: runtime.smoothFlex,
      chinTuck: runtime.smoothChinTuck,
      activation: runtime.smoothActivation,
      phaseTag: targetForStaticPhase(runtime.phase, nowMs).phaseTag
    }, nowMs);
  }

  function stopLoop() {
    if (runtime.rafId) {
      cancelAnimationFrame(runtime.rafId);
      runtime.rafId = 0;
    }
    if (runtime.resizeObserver) {
      try { runtime.resizeObserver.disconnect(); } catch (e) {}
      runtime.resizeObserver = null;
    }
    runtime.activeCanvas = null;
  }

  function stepFrame(nowMs) {
    const canvas = runtime.activeCanvas;
    if (!canvas || !document.body.contains(canvas)) {
      stopLoop();
      return;
    }

    const dt = runtime.lastTs ? Math.min(64, Math.max(0, nowMs - runtime.lastTs)) : 16;
    runtime.lastTs = nowMs;

    const reduced = isReducedMotion();
    if (!runtime.paused && !reduced && runtime.phase === 'all') {
      runtime.cyclePos = (runtime.cyclePos + dt / CYCLE_MS) % 1;
    }

    const target = runtime.phase === 'all' && reduced
      ? { flex: 0.72, chinTuck: 0.85, activation: 0.82, phaseTag: 'CONCENTRIC' }
      : targetForStaticPhase(runtime.phase, nowMs);

    if (reduced) {
      runtime.smoothFlex = target.flex;
      runtime.smoothChinTuck = target.chinTuck;
      runtime.smoothActivation = target.activation;
    } else {
      const k = 1 - Math.exp(-dt * 0.011);
      runtime.smoothFlex = lerp(runtime.smoothFlex, target.flex, k);
      runtime.smoothChinTuck = lerp(runtime.smoothChinTuck, target.chinTuck, k);
      runtime.smoothActivation = lerp(runtime.smoothActivation, target.activation, k);
    }

    const ctx = resizeCanvas(canvas);
    if (ctx) {
      drawFrame(ctx, canvas.width, canvas.height, {
        flex: runtime.smoothFlex,
        chinTuck: runtime.smoothChinTuck,
        activation: runtime.smoothActivation,
        phaseTag: target.phaseTag
      }, nowMs);
    }

    const shouldKeepRunning = !reduced && (!runtime.paused || Math.abs(runtime.smoothFlex - target.flex) > 0.004 || runtime.phase !== 'all');
    if (shouldKeepRunning) {
      runtime.rafId = requestAnimationFrame(stepFrame);
    } else {
      runtime.rafId = 0;
    }
  }

  function startLoop(canvas) {
    if (!canvas) return;
    runtime.activeCanvas = canvas;
    runtime.lastTs = 0;
    if (runtime.rafId) {
      cancelAnimationFrame(runtime.rafId);
      runtime.rafId = 0;
    }
    if (typeof ResizeObserver !== 'undefined') {
      if (runtime.resizeObserver) {
        try { runtime.resizeObserver.disconnect(); } catch (e) {}
      }
      runtime.resizeObserver = new ResizeObserver(() => {
        if (runtime.activeCanvas && !runtime.rafId) {
          renderOnce(runtime.activeCanvas, performance.now());
        }
      });
      runtime.resizeObserver.observe(canvas);
    }
    const now = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    if (isReducedMotion()) {
      const target = runtime.phase === 'all'
        ? { flex: 0.72, chinTuck: 0.85, activation: 0.82, phaseTag: 'CONCENTRIC' }
        : targetForStaticPhase(runtime.phase, now);
      runtime.smoothFlex = target.flex;
      runtime.smoothChinTuck = target.chinTuck;
      runtime.smoothActivation = target.activation;
      renderOnce(canvas, now);
      return;
    }
    runtime.rafId = requestAnimationFrame(stepFrame);
  }

  LM.NeckCurlDemo = {
    hasCanvasDemo(step) {
      return !!(step && step.demo === 'neck-curls');
    },
    render(step, opts) {
      opts = opts || {};
      const phase = (opts.phase === 0 || opts.phase === 1 || opts.phase === 2) ? opts.phase : 'all';
      const paused = !!opts.paused;
      const animKey = Number(opts.animKey) || 0;
      const zoneText = tr('demo.zone.neckCurls', 'Anterior neck flexors (SCM)');
      const phaseLabel = phase !== 'all'
        ? (step && step.phases && step.phases[phase]
          ? tr('demo.phaseInspect', 'Phase {n}').replace('{n}', String(phase + 1)) + ' · ' + step.phases[phase]
          : tr('demo.phaseInspect', 'Phase {n}').replace('{n}', String(phase + 1)))
        : '';
      const statusPill = phase !== 'all'
        ? (paused ? phaseLabel + ' · ' + tr('practice.statusPaused', 'Paused') : phaseLabel)
        : (paused ? tr('practice.statusPaused', 'Paused') : tr('demo.liveTechnique', 'Technique loop'));

      const cls = [
        'demo-stage',
        'demo-stage-nc',
        phase === 'all' ? 'phase-all' : 'phase-' + phase,
        paused ? 'paused' : ''
      ].filter(Boolean).join(' ');

      return '<div class="' + cls + '" data-nc-phase="' + E(String(phase)) + '" data-nc-paused="' + (paused ? '1' : '0') + '" data-anim-key="' + animKey + '">' +
        '<div class="demo-stage-top">' +
          '<span class="demo-state-lbl">' + E(statusPill) + '</span>' +
        '</div>' +
        '<div class="nc-canvas-wrap">' +
          '<canvas class="nc-canvas" width="' + LOGICAL_W + '" height="' + LOGICAL_H + '" role="img" aria-label="' + E(tr('demo.nc.aria', 'Animated 2D side-profile demonstration of Neck Curls')) + '"></canvas>' +
        '</div>' +
        '<div class="demo-stage-foot">' +
          '<span class="demo-zone-lbl">' + E(tr('demo.targetZone', 'Zone')) + ': <b>' + E(zoneText) + '</b></span>' +
        '</div>' +
      '</div>';
    },
    syncDOM() {
      const stage = document.querySelector('.demo-stage-nc');
      if (!stage) {
        stopLoop();
        return;
      }
      const canvas = stage.querySelector('canvas.nc-canvas');
      if (!canvas) {
        stopLoop();
        return;
      }
      const rawPhase = stage.dataset.ncPhase;
      const phase = (rawPhase === '0' || rawPhase === '1' || rawPhase === '2') ? Number(rawPhase) : 'all';
      const paused = stage.dataset.ncPaused === '1';
      const animKey = Number(stage.dataset.animKey) || 0;

      if (animKey !== runtime.lastAnimKey) {
        runtime.lastAnimKey = animKey;
        if (phase === 'all') runtime.cyclePos = 0.04;
      }
      runtime.phase = phase;
      runtime.paused = paused;
      startLoop(canvas);
    },
    setPaused(paused) {
      runtime.paused = !!paused;
      const stage = document.querySelector('.demo-stage-nc');
      if (stage) {
        stage.dataset.ncPaused = runtime.paused ? '1' : '0';
        stage.classList.toggle('paused', runtime.paused);
      }
      if (!runtime.paused && runtime.activeCanvas && !runtime.rafId) {
        startLoop(runtime.activeCanvas);
      }
    },
    replay() {
      runtime.phase = 'all';
      runtime.paused = false;
      runtime.cyclePos = 0.02;
      if (runtime.activeCanvas) startLoop(runtime.activeCanvas);
    },
    destroy: stopLoop
  };
})();
