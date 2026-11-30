/* ASCEND — High-craft 2D Canvas Anatomical Demonstration for Neck Curls.
   Medical/fitness-illustrator grade side-profile athlete on a studio bench,
   natural human head/face/neck/torso proportions, articulated cervical kinematics
   (chin-tuck initiation -> safe concentric curl -> slow eccentric return),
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
    demoId: 'neck-curls',
    view: 'profile',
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

    /* 1. Studio Obsidian Backdrop & Dual Rim Lighting */
    const bgGrad = ctx.createRadialGradient(w * 0.56, h * 0.40, 14, w * 0.50, h * 0.50, Math.max(w, h) * 0.75);
    bgGrad.addColorStop(0, '#191926');
    bgGrad.addColorStop(0.56, '#0f1018');
    bgGrad.addColorStop(1, '#08080c');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.translate(offX, offY);
    ctx.scale(scale, scale);

    const flex = clamp(state.flex, 0, 1.05);
    const chinTuck = clamp(state.chinTuck, 0, 1);
    const act = clamp(state.activation, 0, 1);
    const phaseTag = state.phaseTag || 'SETUP';

    /* Atmospheric ASCEND orange (anterior flexor energy) + violet (studio rim) aura */
    const orangeAura = ctx.createRadialGradient(252, 132 - flex * 22, 6, 252, 132 - flex * 22, 128);
    orangeAura.addColorStop(0, `rgba(255, 107, 26, ${(0.09 + act * 0.22).toFixed(3)})`);
    orangeAura.addColorStop(0.55, `rgba(255, 107, 26, ${(0.03 + act * 0.08).toFixed(3)})`);
    orangeAura.addColorStop(1, 'rgba(255, 107, 26, 0)');
    ctx.fillStyle = orangeAura;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    const purpleAura = ctx.createRadialGradient(312, 118 - flex * 34, 8, 312, 118 - flex * 34, 146);
    purpleAura.addColorStop(0, `rgba(167, 139, 250, ${(0.11 + act * 0.13).toFixed(3)})`);
    purpleAura.addColorStop(0.6, 'rgba(139, 92, 246, 0.04)');
    purpleAura.addColorStop(1, 'rgba(139, 92, 246, 0)');
    ctx.fillStyle = purpleAura;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    /* Floor baseline + neutral horizontal cervical alignment guide */
    ctx.save();
    const floorY = 240;
    const floorGrad = ctx.createLinearGradient(20, floorY, 408, floorY);
    floorGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    floorGrad.addColorStop(0.28, 'rgba(167, 139, 250, 0.15)');
    floorGrad.addColorStop(0.68, 'rgba(255, 107, 26, 0.15)');
    floorGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.strokeStyle = floorGrad;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(20, floorY);
    ctx.lineTo(408, floorY);
    ctx.stroke();

    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.13)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(214, 151);
    ctx.lineTo(392, 151);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    /* 2. Studio Weight Bench (dark stitched upholstery + brushed steel support) */
    ctx.save();
    ctx.fillStyle = '#13131b';
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.14)';
    ctx.lineWidth = 1.15;
    roundRectPath(ctx, 64, 206, 13, 34, 3); ctx.fill(); ctx.stroke();
    roundRectPath(ctx, 200, 206, 13, 34, 3); ctx.fill(); ctx.stroke();
    roundRectPath(ctx, 48, 235, 44, 5, 2.5); ctx.fill(); ctx.stroke();
    roundRectPath(ctx, 184, 235, 44, 5, 2.5); ctx.fill(); ctx.stroke();

    /* Under-bench frame rail */
    ctx.fillStyle = '#1b1b26';
    roundRectPath(ctx, 50, 201, 174, 7, 3);
    ctx.fill();

    /* Upholstered bench pad ending squarely at x = 236 beneath upper scapulae */
    const padGrad = ctx.createLinearGradient(0, 181, 0, 206);
    padGrad.addColorStop(0, '#2e2e3d');
    padGrad.addColorStop(0.28, '#1e1e29');
    padGrad.addColorStop(1, '#121219');
    ctx.fillStyle = padGrad;
    roundRectPath(ctx, 26, 181, 210, 23, [8, 9, 8, 8]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.17)';
    ctx.lineWidth = 1.15;
    ctx.stroke();

    /* Rim glint along top bench seam */
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(34, 182.5);
    ctx.lineTo(228, 182.5);
    ctx.stroke();
    ctx.restore();

    /* 3. Kinematic Anchors (C7/T1 base -> Cervical column -> Atlanto-occipital head pivot) */
    const c7Pivot = { x: 230, y: 151 };
    const neckLen = 46;
    const flexRad = deg2rad(MAX_FLEX_DEG * flex);
    const neckAngle = -flexRad;
    const headBase = {
      x: c7Pivot.x + Math.cos(neckAngle) * neckLen,
      y: c7Pivot.y + Math.sin(neckAngle) * neckLen
    };
    const headAngle = neckAngle * 1.10 - deg2rad(8.5 * chinTuck);

    /* Safe ROM Motion Arc Guide (0 deg -> 32 deg flexion) */
    ctx.save();
    const arcR = 114;
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.22)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.arc(c7Pivot.x, c7Pivot.y, arcR, -deg2rad(MAX_FLEX_DEG + 3), 0.03);
    ctx.stroke();
    ctx.setLineDash([]);

    if (flex > 0.02) {
      const arcGrad = ctx.createLinearGradient(c7Pivot.x + arcR, c7Pivot.y, c7Pivot.x + arcR * 0.82, c7Pivot.y - 66);
      arcGrad.addColorStop(0, 'rgba(167, 139, 250, 0.72)');
      arcGrad.addColorStop(1, 'rgba(255, 107, 26, 0.96)');
      ctx.strokeStyle = arcGrad;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(c7Pivot.x, c7Pivot.y, arcR, -flexRad, 0);
      ctx.stroke();
    }

    const p0 = { x: c7Pivot.x + arcR, y: c7Pivot.y };
    const pMax = rotatePoint(c7Pivot.x + arcR, c7Pivot.y, c7Pivot.x, c7Pivot.y, -deg2rad(MAX_FLEX_DEG));
    ctx.fillStyle = 'rgba(245, 245, 247, 0.44)';
    ctx.beginPath();
    ctx.arc(p0.x, p0.y, 2.2, 0, Math.PI * 2);
    ctx.arc(pMax.x, pMax.y, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    /* 4. Sculpted Athletic Upper Torso, Pectoralis Major, Clavicle, Trapezius & Resting Arm */
    ctx.save();
    /* Main ribcage & pectoralis mass resting squarely on bench */
    const torsoGrad = ctx.createLinearGradient(70, 110, 196, 184);
    torsoGrad.addColorStop(0, '#3a343b');
    torsoGrad.addColorStop(0.45, '#27242c');
    torsoGrad.addColorStop(0.82, '#1a1820');
    torsoGrad.addColorStop(1, '#121118');

    ctx.fillStyle = torsoGrad;
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.56)';
    ctx.lineWidth = 1.65;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(30, 181);
    ctx.lineTo(30, 128);
    // Lower ribcage -> sculpted pectoralis curve -> upper chest -> suprasternal notch
    ctx.bezierCurveTo(66, 124, 106, 114, 148, 113);
    ctx.bezierCurveTo(178, 112, 198, 118, 214, 126);
    // Suprasternal / clavicular transition into neck base
    ctx.bezierCurveTo(222, 130, 229, 138, 232, 150);
    // Upper trapezius & rear scapular contour resting onto bench edge
    ctx.bezierCurveTo(234, 162, 231, 175, 223, 181);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    /* Subtle warm studio rim light along anterior chest peak */
    ctx.strokeStyle = 'rgba(255, 178, 132, 0.22)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(46, 127);
    ctx.bezierCurveTo(88, 120, 126, 114, 158, 114);
    ctx.bezierCurveTo(184, 114, 200, 119, 213, 126.5);
    ctx.stroke();

    /* Pectoralis major & clavicular anatomical contours */
    ctx.strokeStyle = 'rgba(14, 13, 20, 0.58)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(118, 148);
    ctx.bezierCurveTo(150, 149, 180, 143, 202, 134);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(245, 245, 247, 0.18)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(120, 146.5);
    ctx.bezierCurveTo(152, 147, 182, 141, 203, 132.5);
    ctx.stroke();

    /* Subtle clavicle ridge & sternocleidomastoid origin shadow */
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.24)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(212, 128);
    ctx.quadraticCurveTo(220, 135, 222, 145);
    ctx.stroke();

    /* Subtle serratus / ribcage volume shading */
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.14)';
    ctx.lineWidth = 1.2;
    for (let r = 0; r < 3; r++) {
      ctx.beginPath();
      ctx.moveTo(68 + r * 17, 154 + r * 2);
      ctx.quadraticCurveTo(82 + r * 17, 161 + r * 2, 96 + r * 17, 158 + r * 2);
      ctx.stroke();
    }

    /* Soft left-edge studio fade ONLY on torso crop (drawn beneath arm/hand so hand stays crisp) */
    const leftFade = ctx.createLinearGradient(24, 0, 56, 0);
    leftFade.addColorStop(0, 'rgba(10, 10, 15, 0.96)');
    leftFade.addColorStop(0.55, 'rgba(10, 10, 15, 0.52)');
    leftFade.addColorStop(1, 'rgba(10, 10, 15, 0)');
    ctx.fillStyle = leftFade;
    ctx.fillRect(22, 108, 36, 74);

    /* Sculpted Deltoid + Upper Arm + Forearm + Relaxed Hand resting along bench */
    const armGrad = ctx.createLinearGradient(204, 134, 72, 180);
    armGrad.addColorStop(0, '#413a44');
    armGrad.addColorStop(0.48, '#2b2732');
    armGrad.addColorStop(1, '#1a1822');

    ctx.fillStyle = armGrad;
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.50)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    // Anterior deltoid cap -> triceps -> elbow -> muscular forearm -> relaxed hand on bench
    ctx.moveTo(205, 136);
    ctx.bezierCurveTo(223, 138, 229, 153, 222, 167);
    ctx.bezierCurveTo(216, 178, 200, 181, 180, 180);
    ctx.bezierCurveTo(158, 179, 138, 178, 120, 177);
    // Forearm underside -> wrist -> palm & relaxed fingers resting calmly on bench
    ctx.bezierCurveTo(100, 177, 82, 178, 66, 177);
    ctx.bezierCurveTo(59, 176.5, 58, 169, 66, 167);
    ctx.bezierCurveTo(78, 165, 96, 164, 114, 163);
    // Forearm brachioradialis -> antecubital crease -> biceps up to deltoid groove
    ctx.bezierCurveTo(136, 157, 162, 148, 182, 141);
    ctx.quadraticCurveTo(194, 136, 205, 136);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    /* Subtle thumb & finger contour on relaxed hand */
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.28)';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(76, 166.5);
    ctx.quadraticCurveTo(70, 169, 64, 171.5);
    ctx.moveTo(71, 173.5);
    ctx.quadraticCurveTo(66, 174.5, 62, 174);
    ctx.stroke();

    /* Deltoid separation & biceps contour line */
    ctx.strokeStyle = 'rgba(255, 178, 132, 0.17)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(186, 142);
    ctx.quadraticCurveTo(204, 140, 217, 147);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(12, 12, 18, 0.55)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(184, 144);
    ctx.quadraticCurveTo(189, 154, 183, 164);
    ctx.stroke();
    ctx.restore();

    /* 5. Articulated Neck Column & Highlighted Anterior Neck Flexors (SCM + Deep Flexors) */
    ctx.save();
    const throatBase = { x: 214, y: 127 };
    const napeBase = { x: 229, y: 170 };

    const throatHeadPt = rotatePoint(-11.5, -16, 0, 0, headAngle);
    const napeHeadPt = rotatePoint(-9, 14, 0, 0, headAngle);
    const throatTopLocal = { x: headBase.x + throatHeadPt.x, y: headBase.y + throatHeadPt.y };
    const napeTopLocal = { x: headBase.x + napeHeadPt.x, y: headBase.y + napeHeadPt.y };

    // Anchor neck slightly inside both torso and skull base so zero seam gap appears at any angle
    const neckHeadCenter = rotatePoint(6, 0, 0, 0, headAngle);
    const neckIntoHead = { x: headBase.x + neckHeadCenter.x, y: headBase.y + neckHeadCenter.y };

    const neckGrad = ctx.createLinearGradient(throatBase.x, throatBase.y - 6, napeTopLocal.x, napeTopLocal.y + 4);
    neckGrad.addColorStop(0, '#3e383f');
    neckGrad.addColorStop(0.45, '#2b2831');
    neckGrad.addColorStop(1, '#1c1a24');

    ctx.fillStyle = neckGrad;
    ctx.beginPath();
    ctx.moveTo(throatBase.x - 4, throatBase.y + 3);
    ctx.quadraticCurveTo(
      lerp(throatBase.x, throatTopLocal.x, 0.5) + 1.5,
      lerp(throatBase.y, throatTopLocal.y, 0.5) + 3.2 * (1 - flex * 0.6),
      throatTopLocal.x,
      throatTopLocal.y
    );
    ctx.lineTo(neckIntoHead.x, neckIntoHead.y);
    ctx.lineTo(napeTopLocal.x, napeTopLocal.y);
    ctx.quadraticCurveTo(
      lerp(napeBase.x, napeTopLocal.x, 0.5) - 2,
      lerp(napeBase.y, napeTopLocal.y, 0.5) + 2.2,
      napeBase.x - 4,
      napeBase.y + 2
    );
    ctx.closePath();
    ctx.fill();

    /* Clean external neck contours (throat & posterior nuchal outline) */
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.62)';
    ctx.lineWidth = 1.65;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(throatBase.x, throatBase.y);
    ctx.quadraticCurveTo(
      lerp(throatBase.x, throatTopLocal.x, 0.5) + 1.5,
      lerp(throatBase.y, throatTopLocal.y, 0.5) + 3.2 * (1 - flex * 0.6),
      throatTopLocal.x,
      throatTopLocal.y
    );
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(napeTopLocal.x, napeTopLocal.y);
    ctx.quadraticCurveTo(
      lerp(napeBase.x, napeTopLocal.x, 0.5) - 2,
      lerp(napeBase.y, napeTopLocal.y, 0.5) + 2.2,
      napeBase.x,
      napeBase.y
    );
    ctx.stroke();

    /* Subtle Cervical Spine Alignment Dots (C7 -> C1) */
    ctx.save();
    for (let i = 0; i <= 5; i++) {
      const f = i / 5;
      const vx = lerp(c7Pivot.x - 2, headBase.x - 3, f) + Math.sin(f * Math.PI) * (-3.5 * flex + 1.5);
      const vy = lerp(c7Pivot.y + 4, headBase.y + 3, f) + Math.sin(f * Math.PI) * (-2.5 * flex + 1.2);
      ctx.fillStyle = i === 0 || i === 5 ? 'rgba(167, 139, 250, 0.68)' : 'rgba(167, 139, 250, 0.36)';
      ctx.beginPath();
      ctx.arc(vx, vy, i === 0 ? 2.2 : 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    /* Anatomically Anchored Sternocleidomastoid (SCM): Sternal + Clavicular heads -> Mastoid Process */
    const mastoidAnchor = rotatePoint(5, 2, 0, 0, headAngle);
    const mastoid = { x: headBase.x + mastoidAnchor.x, y: headBase.y + mastoidAnchor.y };
    const sternalOrigin = { x: 217, y: 129 };
    const clavicularOrigin = { x: 224, y: 141 };

    // Soft GPU-friendly muscle activation halo
    if (act > 0.05) {
      const haloCx = lerp(sternalOrigin.x, mastoid.x, 0.52);
      const haloCy = lerp(sternalOrigin.y, mastoid.y, 0.52);
      const haloGrad = ctx.createRadialGradient(haloCx, haloCy, 2, haloCx, haloCy, 34);
      haloGrad.addColorStop(0, `rgba(255, 107, 26, ${(0.22 + act * 0.36).toFixed(3)})`);
      haloGrad.addColorStop(0.55, `rgba(167, 139, 250, ${(0.10 + act * 0.16).toFixed(3)})`);
      haloGrad.addColorStop(1, 'rgba(255, 107, 26, 0)');
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(haloCx, haloCy, 34, 0, Math.PI * 2);
      ctx.fill();
    }

    // Main SCM muscle belly (orange at sternoclavicular tension -> violet toward mastoid insertion)
    const scmGrad = ctx.createLinearGradient(sternalOrigin.x, sternalOrigin.y, mastoid.x, mastoid.y);
    scmGrad.addColorStop(0, `rgba(255, 107, 26, ${(0.28 + act * 0.68).toFixed(3)})`);
    scmGrad.addColorStop(0.55, `rgba(249, 115, 22, ${(0.24 + act * 0.62).toFixed(3)})`);
    scmGrad.addColorStop(1, `rgba(167, 139, 250, ${(0.26 + act * 0.64).toFixed(3)})`);

    ctx.fillStyle = scmGrad;
    ctx.strokeStyle = `rgba(255, 146, 72, ${(0.36 + act * 0.60).toFixed(3)})`;
    ctx.lineWidth = 1.15 + act * 0.75;
    ctx.beginPath();
    ctx.moveTo(sternalOrigin.x, sternalOrigin.y);
    ctx.quadraticCurveTo(
      lerp(sternalOrigin.x, mastoid.x, 0.5) - 1,
      lerp(sternalOrigin.y, mastoid.y, 0.5) - 3.2 - flex * 2.0,
      mastoid.x - 1,
      mastoid.y - 2.8
    );
    ctx.quadraticCurveTo(mastoid.x + 3.2, mastoid.y + 0.8, mastoid.x, mastoid.y + 4.0);
    ctx.quadraticCurveTo(
      lerp(clavicularOrigin.x, mastoid.x, 0.5) + 2,
      lerp(clavicularOrigin.y, mastoid.y, 0.5) + 1.4,
      clavicularOrigin.x,
      clavicularOrigin.y
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Longitudinal SCM muscle fiber striations
    ctx.strokeStyle = `rgba(255, 236, 214, ${(0.12 + act * 0.36).toFixed(3)})`;
    ctx.lineWidth = 0.85;
    for (let f = -1; f <= 1; f++) {
      ctx.beginPath();
      ctx.moveTo(
        lerp(sternalOrigin.x, clavicularOrigin.x, 0.45 + f * 0.32),
        lerp(sternalOrigin.y, clavicularOrigin.y, 0.45 + f * 0.32)
      );
      ctx.quadraticCurveTo(
        lerp(sternalOrigin.x, mastoid.x, 0.5) + f * 1.1,
        lerp(sternalOrigin.y, mastoid.y, 0.5) + f * 1.7 - flex * 1.1,
        mastoid.x + f * 0.5,
        mastoid.y + 0.7 + f * 1.6
      );
      ctx.stroke();
    }

    // Subtle deep anterior flexor glow along anterior cervical curve
    const deepGrad = ctx.createLinearGradient(throatBase.x, throatBase.y, throatTopLocal.x, throatTopLocal.y);
    deepGrad.addColorStop(0, `rgba(167, 139, 250, ${(0.18 + act * 0.44).toFixed(3)})`);
    deepGrad.addColorStop(1, `rgba(255, 107, 26, ${(0.22 + act * 0.52).toFixed(3)})`);
    ctx.strokeStyle = deepGrad;
    ctx.lineWidth = 2.0 + act * 1.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(throatBase.x + 2, throatBase.y + 2);
    ctx.quadraticCurveTo(
      lerp(throatBase.x, throatTopLocal.x, 0.5) + 2.5,
      lerp(throatBase.y, throatTopLocal.y, 0.5) + 3.2 * (1 - flex * 0.6) + 2,
      throatTopLocal.x,
      throatTopLocal.y + 2
    );
    ctx.stroke();
    ctx.restore();

    /* 6. Realistic Human Side-Profile Head, Cranium, Facial Landmarks & Hair
          Local head coordinates around headBase (atlanto-occipital joint):
          +x = superior (toward crown/vertex), -x = inferior (toward chest/chin)
          -y = anterior (face pointing upward toward ceiling), +y = posterior (occiput)
          Proportional height (-13.5..+54.5 = 68px) / cranial depth (-43.8..+14.5 = 58.3px) = ~1.17
          Balanced facial thirds: chin->subnasale (18px), subnasale->brow (18.5px), brow->hairline (17.5px) */
    ctx.save();
    ctx.translate(headBase.x, headBase.y);
    ctx.rotate(headAngle);

    /* Subtle cast shadow under mandible onto upper submental neck */
    ctx.fillStyle = 'rgba(10, 9, 15, 0.42)';
    ctx.beginPath();
    ctx.moveTo(-11.5, -16);
    ctx.quadraticCurveTo(-13.5, -28, -12.5, -34);
    ctx.quadraticCurveTo(-4, -21, 5, -13);
    ctx.lineTo(-4, -9);
    ctx.closePath();
    ctx.fill();

    /* Sculpted human skin & cranial shading */
    const skinGrad = ctx.createRadialGradient(14, -25, 6, 18, -10, 56);
    skinGrad.addColorStop(0, '#4c4149');
    skinGrad.addColorStop(0.52, '#352e37');
    skinGrad.addColorStop(0.86, '#232029');
    skinGrad.addColorStop(1, '#17151e');

    const traceHeadSilhouette = (closeInsideNeck) => {
      ctx.beginPath();
      // Submental plane rising cleanly toward menton
      ctx.moveTo(-11.5, -16);
      ctx.quadraticCurveTo(-13, -26.5, -13.5, -35.5);
      // Menton -> natural athletic chin (pogonion)
      ctx.quadraticCurveTo(-13.0, -40.8, -9.0, -41.6);
      // Mentolabial sulcus -> lower lip -> relaxed mouth cleft
      ctx.quadraticCurveTo(-7.2, -39.4, -6.2, -39.0);
      ctx.quadraticCurveTo(-4.8, -42.0, -3.4, -41.6);
      ctx.lineTo(-1.6, -38.4);
      // Upper lip -> philtrum -> subnasale
      ctx.quadraticCurveTo(-0.2, -42.4, 1.4, -42.2);
      ctx.quadraticCurveTo(3.2, -40.6, 4.5, -40.0);
      // Columella -> natural nose tip -> straight nasal bridge -> nasion
      ctx.quadraticCurveTo(5.6, -50.8, 7.2, -51.4);
      ctx.quadraticCurveTo(12.2, -46.2, 18.2, -40.2);
      // Supraorbital brow ridge (glabella) -> forehead -> hairline
      ctx.quadraticCurveTo(20.6, -43.8, 23.0, -43.8);
      ctx.bezierCurveTo(29.5, -43.8, 35.5, -42.4, 40.5, -39.0);
      // Vertex / cranial dome -> parietal -> occipital curve -> nape junction
      ctx.bezierCurveTo(49.5, -33.0, 55.5, -19.5, 54.0, -4.5);
      ctx.bezierCurveTo(52.2, 8.5, 38.5, 16.5, 16.5, 15.8);
      ctx.bezierCurveTo(4.0, 15.6, -3.5, 15.2, -9.0, 14.0);
      if (closeInsideNeck) {
        ctx.quadraticCurveTo(-11, 0, -11.5, -16);
        ctx.closePath();
      }
    };

    ctx.fillStyle = skinGrad;
    traceHeadSilhouette(true);
    ctx.fill();

    /* Warm anterior studio rim highlight along nose, brow, lips & chin */
    ctx.strokeStyle = 'rgba(255, 196, 160, 0.34)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-10.5, -41.2);
    ctx.quadraticCurveTo(-5, -41.2, 0.5, -41.8);
    ctx.moveTo(7.1, -50.8);
    ctx.quadraticCurveTo(12.2, -45.6, 18.0, -39.9);
    ctx.quadraticCurveTo(20.8, -43.4, 24.0, -43.4);
    ctx.stroke();

    /* Crisp facial silhouette outline (omitting inner neck seam line!) */
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.86)';
    ctx.lineWidth = 1.7;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    traceHeadSilhouette(false);
    ctx.stroke();

    /* Natural Textured Hair (clean modern short athletic crop + temple/nape fade) */
    const hairGrad = ctx.createLinearGradient(20, -40, 48, 15);
    hairGrad.addColorStop(0, '#292435');
    hairGrad.addColorStop(0.55, '#191722');
    hairGrad.addColorStop(1, '#100f16');
    ctx.fillStyle = hairGrad;
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.44)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    // Hairline -> slightly sculpted short front crop -> crown -> tight occipital taper
    ctx.moveTo(39.5, -40.2);
    ctx.bezierCurveTo(45.5, -42.5, 55.0, -34.5, 57.5, -19.5);
    ctx.bezierCurveTo(58.8, -4.5, 52.5, 10.5, 36.5, 16.5);
    ctx.bezierCurveTo(23.5, 19.5, 8.0, 17.5, -3.5, 14.5);
    // Clean taper fade around back of ear & temple sideburn
    ctx.bezierCurveTo(8.5, 11.5, 20.0, 6.5, 22.0, -1.5);
    ctx.quadraticCurveTo(23.0, -9.0, 19.5, -13.5);
    ctx.quadraticCurveTo(25.5, -17.5, 30.5, -24.5);
    ctx.quadraticCurveTo(35.5, -32.0, 39.5, -40.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle textured hair lock highlights on crown
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.24)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(42.5, -32.0);
    ctx.quadraticCurveTo(48.5, -25.0, 50.5, -15.0);
    ctx.moveTo(37.5, -23.0);
    ctx.quadraticCurveTo(44.0, -16.0, 46.5, -5.5);
    ctx.stroke();

    /* Crisp Anatomical Facial Landmarks */
    // Zygomatic / cheekbone soft plane highlight
    ctx.strokeStyle = 'rgba(255, 196, 160, 0.18)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(9.0, -30.5);
    ctx.quadraticCurveTo(11.5, -25.0, 13.5, -19.5);
    ctx.stroke();

    // Natural arched eyebrow sitting cleanly on supraorbital ridge
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.74)';
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.moveTo(22.6, -39.5);
    ctx.quadraticCurveTo(23.8, -34.5, 21.0, -29.5);
    ctx.stroke();

    // Realistic horizontal side-profile eye (upper lid crease, lashes & alert pupil)
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.72)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(19.0, -37.2);
    ctx.quadraticCurveTo(19.5, -34.0, 17.2, -30.8);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.34)';
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    ctx.moveTo(17.0, -36.8);
    ctx.quadraticCurveTo(16.6, -33.8, 17.2, -30.8);
    ctx.stroke();
    ctx.fillStyle = 'rgba(232, 230, 244, 0.52)';
    ctx.beginPath();
    ctx.ellipse(18.1, -35.7, 1.45, 0.95, 0.12, 0, Math.PI * 2);
    ctx.fill();

    // Subtle nostril wing
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.44)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(5.8, -41.4, 1.35, -Math.PI * 0.75, Math.PI * 0.35);
    ctx.stroke();

    // Relaxed lip line (confirms unclenched jaw)
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.48)';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(-1.6, -38.4);
    ctx.quadraticCurveTo(-1.8, -35.2, -2.4, -32.8);
    ctx.stroke();

    // Sculpted human ear (anatomical span nose-base..brow, aligned behind ramus & above mastoid)
    ctx.save();
    ctx.translate(13.2, -6.8);
    ctx.rotate(-0.14);
    ctx.fillStyle = '#36303a';
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.72)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(-7.2, 0.6);
    ctx.bezierCurveTo(-7.6, -2.6, -3.2, -4.4, 1.8, -4.2);
    ctx.bezierCurveTo(6.4, -4.0, 8.2, -1.6, 7.6, 1.4);
    ctx.bezierCurveTo(7.0, 3.8, 3.6, 4.4, -1.2, 3.6);
    ctx.bezierCurveTo(-4.8, 3.0, -6.8, 2.4, -7.2, 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Antihelix & concha curve
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.36)';
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    ctx.arc(0.8, 0.1, 3.0, -Math.PI * 0.8, Math.PI * 0.45);
    ctx.stroke();
    ctx.restore();

    // Crisp mandibular jawline border highlight (gonial angle -> ascending ramus)
    ctx.strokeStyle = act > 0.25
      ? `rgba(255, 146, 72, ${(0.44 + act * 0.44).toFixed(3)})`
      : 'rgba(167, 139, 250, 0.46)';
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.moveTo(-11.8, -35.5);
    ctx.quadraticCurveTo(-6.2, -23.5, -3.2, -16.2);
    ctx.quadraticCurveTo(1.2, -13.5, 6.8, -11.8);
    ctx.stroke();

    ctx.restore();

    /* 7. Minimal Corner Angle & Phase Readout HUD (clear of anatomy) */
    ctx.save();
    const hudX = 338;
    const hudY = 216;
    const angleDeg = Math.round(MAX_FLEX_DEG * flex);
    const gaugeR = 16;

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

    ctx.fillStyle = 'rgba(245, 245, 247, 0.9)';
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
    ctx.fillStyle = phaseTag === 'ECCENTRIC' ? '#c4b5fd' : phaseTag === 'SETUP' ? 'rgba(245, 245, 247, 0.74)' : '#ff8c4a';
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
    const fe = LM.FaceEyeDemos;
    if (runtime.demoId !== 'neck-curls' && fe && fe.has(runtime.demoId)) {
      const reduced = isReducedMotion();
      fe.draw(runtime.demoId, ctx, canvas.width, canvas.height, {
        u: (reduced && runtime.phase === 'all') ? 0.45 : runtime.cyclePos,
        phase: runtime.phase,
        view: runtime.view,
        reduced,
        nowMs: nowMs || 0
      });
      return;
    }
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
    const fe = LM.FaceEyeDemos;
    const isFaceEye = runtime.demoId !== 'neck-curls' && fe && fe.has(runtime.demoId);

    if (isFaceEye) {
      const meta = fe.meta(runtime.demoId);
      const cycleMs = (meta && meta.cycleMs) || 4800;
      if (!runtime.paused && !reduced) {
        runtime.cyclePos = (runtime.cyclePos + dt / cycleMs) % 1;
      }
      const ctx = resizeCanvas(canvas);
      if (ctx) {
        fe.draw(runtime.demoId, ctx, canvas.width, canvas.height, {
          u: (reduced && runtime.phase === 'all') ? 0.45 : runtime.cyclePos,
          phase: runtime.phase,
          view: runtime.view,
          reduced,
          nowMs
        });
      }
      if (!reduced && !runtime.paused) {
        runtime.rafId = requestAnimationFrame(stepFrame);
      } else {
        runtime.rafId = 0;
      }
      return;
    }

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
    const fe = LM.FaceEyeDemos;
    const isFaceEye = runtime.demoId !== 'neck-curls' && fe && fe.has(runtime.demoId);
    if (isReducedMotion()) {
      if (!isFaceEye) {
        const target = runtime.phase === 'all'
          ? { flex: 0.72, chinTuck: 0.85, activation: 0.82, phaseTag: 'CONCENTRIC' }
          : targetForStaticPhase(runtime.phase, now);
        runtime.smoothFlex = target.flex;
        runtime.smoothChinTuck = target.chinTuck;
        runtime.smoothActivation = target.activation;
      }
      renderOnce(canvas, now);
      return;
    }
    runtime.rafId = requestAnimationFrame(stepFrame);
  }

  LM.NeckCurlDemo = {
    hasCanvasDemo(step) {
      if (!step || !step.demo) return false;
      if (step.demo === 'neck-curls') return true;
      return !!(LM.FaceEyeDemos && LM.FaceEyeDemos.has(step.demo));
    },
    render(step, opts) {
      opts = opts || {};
      const demoId = (step && step.demo) || 'neck-curls';
      const fe = LM.FaceEyeDemos;
      const feMeta = (demoId !== 'neck-curls' && fe && fe.meta) ? fe.meta(demoId) : null;
      const views = feMeta && feMeta.views ? feMeta.views : ['profile'];
      const view = opts.view && views.indexOf(opts.view) >= 0 ? opts.view : ((feMeta && feMeta.defaultView) || 'profile');
      const phase = (opts.phase === 0 || opts.phase === 1 || opts.phase === 2) ? opts.phase : 'all';
      const paused = !!opts.paused;
      const animKey = Number(opts.animKey) || 0;
      const zoneText = feMeta
        ? tr(feMeta.zoneKey, feMeta.zoneFallback)
        : tr('demo.zone.neckCurls', 'Anterior neck flexors (SCM)');
      const ariaText = feMeta
        ? tr(feMeta.ariaKey, feMeta.ariaFallback)
        : tr('demo.nc.aria', 'Animated 2D side-profile demonstration of Neck Curls');
      const phaseLabel = phase !== 'all'
        ? (step && step.phases && step.phases[phase]
          ? tr('demo.phaseInspect', 'Phase {n}').replace('{n}', String(phase + 1)) + ' · ' + step.phases[phase]
          : tr('demo.phaseInspect', 'Phase {n}').replace('{n}', String(phase + 1)))
        : '';
      const statusPill = phase !== 'all'
        ? (paused ? phaseLabel + ' · ' + tr('practice.statusPaused', 'Paused') : phaseLabel)
        : (paused ? tr('practice.statusPaused', 'Paused') : tr('demo.liveTechnique', 'Technique loop'));

      const isJawChinTuck = !!(step && step.rig && step.rig.id === 'jaw-chin-tuck');
      const cls = [
        'demo-stage',
        'demo-stage-nc',
        isJawChinTuck ? 'demo-stage-rich' : '',
        'view-' + view,
        phase === 'all' ? 'phase-all' : 'phase-' + phase,
        paused ? 'paused' : ''
      ].filter(Boolean).join(' ');

      return '<div class="' + cls + '" data-nc-demo="' + E(demoId) + '" data-nc-view="' + E(view) + '" data-nc-phase="' + E(String(phase)) + '" data-nc-paused="' + (paused ? '1' : '0') + '" data-anim-key="' + animKey + '">' +
        '<div class="demo-stage-top">' +
          '<span class="demo-state-lbl">' + E(statusPill) + '</span>' +
        '</div>' +
        '<div class="nc-canvas-wrap">' +
          '<canvas class="nc-canvas" width="' + LOGICAL_W + '" height="' + LOGICAL_H + '" role="img" aria-label="' + E(ariaText) + '"></canvas>' +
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
      const demoId = stage.dataset.ncDemo || 'neck-curls';
      const view = stage.dataset.ncView || 'profile';
      const rawPhase = stage.dataset.ncPhase;
      const phase = (rawPhase === '0' || rawPhase === '1' || rawPhase === '2') ? Number(rawPhase) : 'all';
      const paused = stage.dataset.ncPaused === '1';
      const animKey = Number(stage.dataset.animKey) || 0;

      if (animKey !== runtime.lastAnimKey || demoId !== runtime.demoId) {
        runtime.lastAnimKey = animKey;
        if (phase === 'all') runtime.cyclePos = 0.04;
      }
      runtime.demoId = demoId;
      runtime.view = view;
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
