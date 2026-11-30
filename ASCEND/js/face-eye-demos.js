/* ASCEND — 2D Canvas Anatomical Demonstrations for Chin Tucks, Eye Exercises, and Facial Massages.
   Matches the visual standard of Neck Curls (neck-curl-demo.js):
   obsidian studio lighting, purple (#a78bfa) + orange (#ff6b1a) biomechanical cues,
   natural human anatomy, smooth continuous kinematics, and clear directional arrows. */
window.LM = window.LM || {};

(function () {
  const tr = (k, fb) => (LM.I18n && LM.I18n.content ? LM.I18n.content(k, fb) : LM.t ? LM.t(k, fb) : fb);

  const LOGICAL_W = 440;
  const LOGICAL_H = 264;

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

  function roundRectPath(ctx, x, y, w, h, radii) {
    const r = Array.isArray(radii) ? radii : [radii, radii, radii, radii];
    const [tl, trR, br, bl] = [r[0] || 0, r[1] ?? r[0] ?? 0, r[2] ?? r[0] ?? 0, r[3] ?? r[1] ?? r[0] ?? 0];
    ctx.beginPath();
    ctx.moveTo(x + tl, y);
    ctx.lineTo(x + w - trR, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + trR);
    ctx.lineTo(x + w, y + h - br);
    ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
    ctx.lineTo(x + bl, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
    ctx.lineTo(x, y + tl);
    ctx.quadraticCurveTo(x, y, x + tl, y);
    ctx.closePath();
  }

  function drawStudioStage(ctx, w, h, orangeX, orangeY, purpleX, purpleY, act) {
    ctx.clearRect(0, 0, w, h);

    const bgGrad = ctx.createRadialGradient(w * 0.54, h * 0.42, 14, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
    bgGrad.addColorStop(0, '#191926');
    bgGrad.addColorStop(0.56, '#0f1018');
    bgGrad.addColorStop(1, '#08080c');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const scale = Math.min(w / LOGICAL_W, h / LOGICAL_H);
    const offX = (w - LOGICAL_W * scale) * 0.5;
    const offY = (h - LOGICAL_H * scale) * 0.5;

    ctx.translate(offX, offY);
    ctx.scale(scale, scale);

    const oAura = ctx.createRadialGradient(orangeX, orangeY, 6, orangeX, orangeY, 132);
    oAura.addColorStop(0, `rgba(255, 107, 26, ${(0.08 + act * 0.16).toFixed(3)})`);
    oAura.addColorStop(0.55, `rgba(255, 107, 26, ${(0.02 + act * 0.06).toFixed(3)})`);
    oAura.addColorStop(1, 'rgba(255, 107, 26, 0)');
    ctx.fillStyle = oAura;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    const pAura = ctx.createRadialGradient(purpleX, purpleY, 8, purpleX, purpleY, 152);
    pAura.addColorStop(0, `rgba(167, 139, 250, ${(0.10 + act * 0.10).toFixed(3)})`);
    pAura.addColorStop(0.6, 'rgba(139, 92, 246, 0.03)');
    pAura.addColorStop(1, 'rgba(139, 92, 246, 0)');
    ctx.fillStyle = pAura;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
  }

  function drawArrowHead(ctx, tipX, tipY, angle, size, color) {
    const s = size || 6;
    ctx.save();
    ctx.translate(tipX, tipY);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-s * 1.35, -s * 0.72);
    ctx.lineTo(-s * 0.95, 0);
    ctx.lineTo(-s * 1.35, s * 0.72);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawLineArrow(ctx, x1, y1, x2, y2, opts) {
    opts = opts || {};
    const color = opts.color || '#ff6b1a';
    const lw = opts.width || 2.1;
    const head = opts.head || 6.2;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    if (opts.dash) ctx.setLineDash(opts.dash);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);
    const ang = Math.atan2(y2 - y1, x2 - x1);
    drawArrowHead(ctx, x2, y2, ang, head, color);
    if (opts.both) {
      drawArrowHead(ctx, x1, y1, ang + Math.PI, head, color);
    }
    ctx.restore();
  }

  function drawQuadArrow(ctx, x1, y1, cx, cy, x2, y2, opts) {
    opts = opts || {};
    const color = opts.color || '#ff6b1a';
    const lw = opts.width || 2.2;
    const head = opts.head || 6.2;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    if (opts.dash) ctx.setLineDash(opts.dash);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(cx, cy, x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);
    const ang = Math.atan2(y2 - cy, x2 - cx);
    drawArrowHead(ctx, x2, y2, ang, head, color);
    ctx.restore();
  }

  function drawCircularArrow(ctx, cx, cy, r, startAng, endAng, ccw, color) {
    ctx.save();
    ctx.strokeStyle = color || '#ff8c4a';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, r, startAng, endAng, !!ccw);
    ctx.stroke();
    const tipX = cx + Math.cos(endAng) * r;
    const tipY = cy + Math.sin(endAng) * r;
    const tangent = endAng + (ccw ? -Math.PI * 0.5 : Math.PI * 0.5);
    drawArrowHead(ctx, tipX, tipY, tangent, 5.5, color || '#ff8c4a');
    ctx.restore();
  }

  function drawStatusPill(ctx, text, x, y, tone) {
    ctx.save();
    ctx.font = '600 9.5px "JetBrains Mono", ui-monospace, monospace';
    const tw = Math.ceil(ctx.measureText(text).width);
    const pw = tw + 18;
    const ph = 20;
    const bx = x - pw * 0.5;
    const by = y - ph * 0.5;

    ctx.fillStyle = 'rgba(11, 11, 17, 0.84)';
    ctx.strokeStyle = tone === 'purple'
      ? 'rgba(167, 139, 250, 0.45)'
      : tone === 'green'
        ? 'rgba(52, 211, 153, 0.48)'
        : 'rgba(255, 107, 26, 0.48)';
    ctx.lineWidth = 1.1;
    roundRectPath(ctx, bx, by, pw, ph, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = tone === 'purple'
      ? '#c4b5fd'
      : tone === 'green'
        ? '#6ee7b7'
        : '#ff9a5c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  /* Anatomical soft fingertip + hand silhouette (semi-transparent so facial landmarks stay visible) */
  function drawFingerPad(ctx, x, y, angle, opts) {
    opts = opts || {};
    const active = clamp(opts.active != null ? opts.active : 0.8, 0, 1);
    const scale = opts.scale || 1;
    const fingers = opts.fingers || 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle || 0);
    ctx.scale(scale, scale);

    // Gentle touch aura on skin
    const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 18);
    halo.addColorStop(0, `rgba(255, 107, 26, ${(0.20 + active * 0.32).toFixed(3)})`);
    halo.addColorStop(0.55, `rgba(167, 139, 250, ${(0.10 + active * 0.14).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(255, 107, 26, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();

    // Soft translucent stylized hand/finger shafts leading away from touch pad
    ctx.fillStyle = 'rgba(222, 206, 214, 0.22)';
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.76)';
    ctx.lineWidth = 1.35;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (fingers === 1) {
      roundRectPath(ctx, -5, -4.5, 9, 32, 4.5);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(245, 245, 247, 0.34)';
      ctx.lineWidth = 0.9;
      roundRectPath(ctx, -3, -2, 5, 5.5, 2);
      ctx.stroke();
    } else {
      roundRectPath(ctx, -8.5, -4.5, 8, 32, 4);
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, 0.5, -3.5, 8, 31, 4);
      ctx.fill();
      ctx.stroke();
      // Subtle knuckle/nail hint
      ctx.strokeStyle = 'rgba(245, 245, 247, 0.34)';
      ctx.lineWidth = 0.9;
      roundRectPath(ctx, -6.7, -2, 4.4, 5, 1.8);
      ctx.stroke();
      roundRectPath(ctx, 2.3, -1, 4.4, 5, 1.8);
      ctx.stroke();
    }

    // Contact pad ring
    ctx.strokeStyle = `rgba(255, 146, 72, ${(0.45 + active * 0.45).toFixed(3)})`;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(0, 0, 6.5 + active * 2.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  /* Reusable sculpted FRONT-VIEW human bust (shoulders, neck, SCM, clavicles, ears, jawline, hair) */
  function drawFrontHumanBust(ctx, cx, cy, opts) {
    opts = opts || {};
    const headDy = opts.headDy || 0;
    const sc = opts.scale || 1;
    const jawGlow = opts.jawGlow || 0;
    const neckGlow = opts.neckGlow || 0;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sc, sc);

    // Shoulders & clavicular base
    const bodyGrad = ctx.createLinearGradient(0, 52, 0, 120);
    bodyGrad.addColorStop(0, '#36303b');
    bodyGrad.addColorStop(0.5, '#23202a');
    bodyGrad.addColorStop(1, '#121118');

    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.58)';
    ctx.lineWidth = 1.55;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-104, 120);
    ctx.bezierCurveTo(-96, 86, -68, 72, -32, 64);
    ctx.lineTo(-24, 34);
    ctx.lineTo(24, 34);
    ctx.lineTo(32, 64);
    ctx.bezierCurveTo(68, 72, 96, 86, 104, 120);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Clavicle & suprasternal notch contours
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.25)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(-58, 80);
    ctx.quadraticCurveTo(-24, 83, -6, 74);
    ctx.quadraticCurveTo(0, 77, 6, 74);
    ctx.quadraticCurveTo(24, 83, 58, 80);
    ctx.stroke();

    // Neck + SCM V-contours
    ctx.save();
    ctx.translate(0, headDy);

    const neckGrad = ctx.createLinearGradient(0, 22, 0, 74);
    neckGrad.addColorStop(0, '#2a252e');
    neckGrad.addColorStop(1, '#37303b');
    ctx.fillStyle = neckGrad;
    ctx.beginPath();
    ctx.moveTo(-25, 34);
    ctx.quadraticCurveTo(-23, 56, -28, 69);
    ctx.lineTo(28, 69);
    ctx.quadraticCurveTo(23, 56, 25, 34);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(245, 245, 247, 0.62)';
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.moveTo(-25, 34);
    ctx.quadraticCurveTo(-23, 54, -28, 67);
    ctx.moveTo(25, 34);
    ctx.quadraticCurveTo(23, 54, 28, 67);
    ctx.stroke();

    // SCM sternocleidomastoid diagonal lines
    ctx.strokeStyle = neckGlow > 0.1
      ? `rgba(255, 126, 56, ${(0.25 + neckGlow * 0.55).toFixed(3)})`
      : 'rgba(245, 245, 247, 0.22)';
    ctx.lineWidth = 1.2 + neckGlow * 0.8;
    ctx.beginPath();
    ctx.moveTo(-24, 41);
    ctx.quadraticCurveTo(-16, 58, -6, 73);
    ctx.moveTo(24, 41);
    ctx.quadraticCurveTo(16, 58, 6, 73);
    ctx.stroke();

    // Ears (positioned anatomically from eye-corner level down to nose-base)
    const drawEar = (side) => {
      ctx.fillStyle = '#332d37';
      ctx.strokeStyle = 'rgba(245, 245, 247, 0.65)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(side * 44, -18);
      ctx.bezierCurveTo(side * 52, -19, side * 53, -4, side * 50, 6);
      ctx.bezierCurveTo(side * 48, 12, side * 44, 14, side * 41, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    };
    drawEar(-1);
    drawEar(1);

    // Sculpted Front Head Silhouette (human cranial dome, zygomatic cheek taper, crisp gonial angles, chin)
    const skinGrad = ctx.createRadialGradient(0, -18, 8, 0, -4, 68);
    skinGrad.addColorStop(0, '#4c4149');
    skinGrad.addColorStop(0.55, '#342d36');
    skinGrad.addColorStop(0.88, '#231f29');
    skinGrad.addColorStop(1, '#17151e');

    ctx.fillStyle = skinGrad;
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.86)';
    ctx.lineWidth = 1.65;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -74);
    // Forehead & temple -> cheekbone -> jaw angle -> chin
    ctx.bezierCurveTo(28, -74, 45, -55, 45, -26);
    ctx.bezierCurveTo(45, -10, 42, 6, 37, 22);
    ctx.bezierCurveTo(32, 34, 18, 46, 7, 48);
    ctx.quadraticCurveTo(0, 49.5, -7, 48);
    ctx.bezierCurveTo(-18, 46, -32, 34, -37, 22);
    ctx.bezierCurveTo(-42, 6, -45, -10, -45, -26);
    ctx.bezierCurveTo(-45, -55, -28, -74, 0, -74);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Short modern textured hair
    const hairGrad = ctx.createLinearGradient(0, -82, 0, -34);
    hairGrad.addColorStop(0, '#2b2638');
    hairGrad.addColorStop(0.6, '#1a1824');
    hairGrad.addColorStop(1, '#111018');
    ctx.fillStyle = hairGrad;
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.42)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-45, -24);
    ctx.bezierCurveTo(-48, -56, -30, -80, 0, -81);
    ctx.bezierCurveTo(30, -80, 48, -56, 45, -24);
    ctx.quadraticCurveTo(43, -38, 36, -46);
    ctx.bezierCurveTo(24, -54, 10, -57, 0, -56);
    ctx.bezierCurveTo(-10, -57, -24, -54, -36, -46);
    ctx.quadraticCurveTo(-43, -38, -45, -24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle cheekbone & jawline definition
    ctx.strokeStyle = 'rgba(255, 196, 160, 0.16)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-34, -2);
    ctx.quadraticCurveTo(-28, 12, -20, 18);
    ctx.moveTo(34, -2);
    ctx.quadraticCurveTo(28, 12, 20, 18);
    ctx.stroke();

    if (jawGlow > 0.05) {
      ctx.strokeStyle = `rgba(255, 126, 56, ${(0.3 + jawGlow * 0.6).toFixed(3)})`;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(-36, 20);
      ctx.bezierCurveTo(-30, 34, -17, 45, 0, 48);
      ctx.bezierCurveTo(17, 45, 30, 34, 36, 20);
      ctx.stroke();
    }

    // Facial landmarks: Brows, Eyes, Nose, Lips
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.72)';
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-29, -28);
    ctx.quadraticCurveTo(-19, -32, -9, -29);
    ctx.moveTo(9, -29);
    ctx.quadraticCurveTo(19, -32, 29, -28);
    ctx.stroke();

    // Calm eyes (unless caller draws custom eyes)
    if (!opts.skipEyes) {
      for (const side of [-1, 1]) {
        const ex = side * 18;
        const ey = -18;
        if (opts.eyesClosed) {
          ctx.strokeStyle = 'rgba(245, 245, 247, 0.72)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(ex - 7.5, ey);
          ctx.quadraticCurveTo(ex, ey + 3, ex + 7.5, ey);
          ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(235, 234, 245, 0.16)';
          ctx.strokeStyle = 'rgba(245, 245, 247, 0.72)';
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(ex - 7.5, ey);
          ctx.quadraticCurveTo(ex, ey - 4.8, ex + 7.5, ey);
          ctx.quadraticCurveTo(ex, ey + 4.2, ex - 7.5, ey);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = 'rgba(167, 139, 250, 0.65)';
          ctx.beginPath();
          ctx.arc(ex, ey, 2.7, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0e0e15';
          ctx.beginPath();
          ctx.arc(ex, ey, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Nose bridge & tip
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.42)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -21);
    ctx.lineTo(0, 3);
    ctx.moveTo(-5, 6);
    ctx.quadraticCurveTo(0, 9.5, 5, 6);
    ctx.stroke();

    // Relaxed mouth
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.56)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-11, 24);
    ctx.quadraticCurveTo(0, 26.5, 11, 24);
    ctx.stroke();

    ctx.restore();
    ctx.restore();
  }

  /* Helper to draw an upright side-profile human head (shared by Chin Tucks & Eye Relaxation) */
  function drawUprightProfileHead(ctx, opts) {
    opts = opts || {};
    const pitch = opts.pitch || 0;
    const isGhost = !!opts.ghost;
    const strokeCol = opts.stroke || 'rgba(245, 245, 247, 0.86)';
    const jawGlow = opts.jawGlow || 0;
    const eyeBlink = clamp(opts.eyeBlink || 0, 0, 1);

    ctx.save();
    if (pitch) ctx.rotate(pitch);

    // Local origin ~ atlanto-occipital center (facing RIGHT +x, crown UP -y)
    if (!isGhost) {
      const skinGrad = ctx.createRadialGradient(14, -22, 6, 4, -14, 54);
      skinGrad.addColorStop(0, '#4d424a');
      skinGrad.addColorStop(0.55, '#342d36');
      skinGrad.addColorStop(0.88, '#231f28');
      skinGrad.addColorStop(1, '#17151e');
      ctx.fillStyle = skinGrad;
    }

    const traceProfile = (closeBottom) => {
      ctx.beginPath();
      // Occiput base -> cranial dome -> hairline -> brow -> nose -> lips -> chin -> submental
      ctx.moveTo(-18, 12);
      ctx.bezierCurveTo(-29, 0, -34, -22, -26, -42);
      ctx.bezierCurveTo(-18, -60, 4, -64, 21, -54);
      // Forehead -> glabella -> nasion
      ctx.bezierCurveTo(27, -49, 29, -41, 29, -35);
      ctx.quadraticCurveTo(30, -30, 28, -26);
      // Nasal bridge -> nose tip -> columella -> subnasale
      ctx.quadraticCurveTo(34, -20, 39, -12);
      ctx.quadraticCurveTo(39, -9, 30, -8);
      // Philtrum -> upper lip -> mouth -> lower lip -> mentolabial sulcus
      ctx.quadraticCurveTo(32, -4, 33, -1);
      ctx.lineTo(29, 1);
      ctx.quadraticCurveTo(32, 4, 30, 7);
      ctx.quadraticCurveTo(28, 9, 29, 11);
      // Chin -> submental plane back to throat
      ctx.quadraticCurveTo(32, 17, 27, 21);
      ctx.quadraticCurveTo(15, 22, -2, 20);
      if (closeBottom) {
        ctx.quadraticCurveTo(-12, 18, -18, 12);
        ctx.closePath();
      }
    };

    if (isGhost) {
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      traceProfile(false);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      return;
    }

    traceProfile(true);
    ctx.fill();

    // Crisp anterior rim light
    ctx.strokeStyle = 'rgba(255, 196, 160, 0.30)';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(28, -33);
    ctx.quadraticCurveTo(34, -21, 38.5, -12);
    ctx.moveTo(32, -2);
    ctx.quadraticCurveTo(31, 12, 27, 20);
    ctx.stroke();

    // Outline
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 1.65;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    traceProfile(false);
    ctx.stroke();

    // Short athletic hair
    const hairGrad = ctx.createLinearGradient(-28, -60, 18, -26);
    hairGrad.addColorStop(0, '#13111a');
    hairGrad.addColorStop(0.55, '#1d1a28');
    hairGrad.addColorStop(1, '#2b2538');
    ctx.fillStyle = hairGrad;
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.42)';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(21, -54);
    ctx.bezierCurveTo(6, -66, -20, -64, -30, -44);
    ctx.bezierCurveTo(-37, -26, -34, -3, -20, 11);
    ctx.bezierCurveTo(-12, 3, -9, -7, -11, -17);
    ctx.quadraticCurveTo(-6, -24, 1, -24);
    ctx.quadraticCurveTo(5, -34, 11, -41);
    ctx.quadraticCurveTo(17, -48, 21, -54);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Eyebrow & eye (with optional calm blink)
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.72)';
    ctx.lineWidth = 1.55;
    ctx.beginPath();
    ctx.moveTo(20, -32);
    ctx.quadraticCurveTo(25, -34, 29, -31);
    ctx.stroke();

    if (eyeBlink > 0.7) {
      ctx.strokeStyle = 'rgba(245, 245, 247, 0.68)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(19, -24);
      ctx.quadraticCurveTo(23.5, -22, 27.5, -24.5);
      ctx.stroke();
    } else {
      const openScale = 1 - eyeBlink * 0.75;
      ctx.strokeStyle = 'rgba(245, 245, 247, 0.68)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(19, -25);
      ctx.quadraticCurveTo(23.5, -25 - 2.6 * openScale, 27.5, -25.2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(232, 230, 244, 0.52)';
      ctx.beginPath();
      ctx.ellipse(25.2, -25.1, 1.35, Math.max(0.4, 2.0 * openScale), 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ear
    ctx.fillStyle = '#342e38';
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.68)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(-4, -10, 4.4, 7.6, 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Mandible / jaw highlight
    ctx.strokeStyle = jawGlow > 0.15
      ? `rgba(255, 146, 72, ${(0.42 + jawGlow * 0.48).toFixed(3)})`
      : 'rgba(167, 139, 250, 0.45)';
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    ctx.moveTo(2, -1);
    ctx.quadraticCurveTo(4, 14, 15, 18);
    ctx.quadraticCurveTo(22, 19, 27, 18);
    ctx.stroke();

    ctx.restore();
  }

  /* ══════════════════════════════════════════════════════════════════
     1. CHIN TUCKS (Updated to full Curls 2D Canvas style + Right vs Wrong form)
     ══════════════════════════════════════════════════════════════════ */
  function sampleChinTuck(u, phase) {
    if (phase === 0) return { retract: 0.0, act: 0.10, tagKey: 'demo.ct.tagStart', tagFb: 'START' };
    if (phase === 1) {
      const k = 0.55 + Math.sin(u * Math.PI * 2) * 0.12;
      return { retract: k, act: 0.65, tagKey: 'demo.ct.tagGlide', tagFb: 'GLIDE ←' };
    }
    if (phase === 2) return { retract: 1.0, act: 0.96, tagKey: 'demo.ct.tagHold', tagFb: 'HOLD 3–4s' };

    const t = ((u % 1) + 1) % 1;
    if (t < 0.16) return { retract: 0, act: 0.12, tagKey: 'demo.ct.tagStart', tagFb: 'START' };
    if (t < 0.44) {
      const k = easeInOutCubic((t - 0.16) / 0.28);
      return { retract: k, act: 0.18 + k * 0.80, tagKey: 'demo.ct.tagGlide', tagFb: 'GLIDE ←' };
    }
    if (t < 0.72) return { retract: 1.0, act: 0.96, tagKey: 'demo.ct.tagHold', tagFb: 'HOLD 3–4s' };
    const k = 1 - easeInOutCubic((t - 0.72) / 0.28);
    return { retract: k, act: 0.15 + k * 0.70, tagKey: 'demo.ct.tagRelease', tagFb: 'RELEASE' };
  }

  function drawChinTuckCompareCard(ctx, reduced, nowMs) {
    ctx.save();
    roundRectPath(ctx, 274, 38, 144, 188, 12);
    ctx.fillStyle = 'rgba(13, 13, 21, 0.82)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1.1;
    ctx.fill();
    ctx.stroke();

    // Divider between Correct (top) and Wrong (bottom)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.beginPath();
    ctx.moveTo(286, 132);
    ctx.lineTo(406, 132);
    ctx.stroke();

    const pulse = reduced ? 1 : (0.5 + 0.5 * Math.sin(nowMs * 0.004));

    // TOP HALF: CORRECT (Straight horizontal retraction, level eyes)
    ctx.fillStyle = '#34d399';
    ctx.font = '700 9px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('✓ ' + tr('demo.ct.correct', 'CORRECT'), 286, 55);

    ctx.save();
    ctx.translate(334, 96);
    ctx.scale(0.56, 0.56);
    drawUprightProfileHead(ctx, { pitch: 0, jawGlow: 0.7 * pulse, stroke: 'rgba(110, 231, 183, 0.92)' });
    ctx.restore();

    // Straight level eye horizon + crisp horizontal back arrow
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.35)';
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    ctx.moveTo(316, 82);
    ctx.lineTo(396, 82);
    ctx.stroke();
    ctx.setLineDash([]);
    drawLineArrow(ctx, 404, 102, 368, 102, { color: '#34d399', width: 2.0, head: 5.2 });

    ctx.fillStyle = 'rgba(245, 245, 247, 0.66)';
    ctx.font = '500 8.5px "Inter", system-ui, sans-serif';
    ctx.fillText(tr('demo.ct.correctCue', 'Horizontal · eyes level'), 286, 124);

    // BOTTOM HALF: WRONG (Nodding head downward / jutting chin)
    ctx.fillStyle = '#fb7185';
    ctx.font = '700 9px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillText('✕ ' + tr('demo.ct.wrong', 'WRONG'), 286, 149);

    ctx.save();
    ctx.translate(338, 186);
    ctx.scale(0.56, 0.56);
    drawUprightProfileHead(ctx, { pitch: 0.34, jawGlow: 0, stroke: 'rgba(251, 113, 133, 0.88)' });
    ctx.restore();

    // Downward nod warning arc
    drawQuadArrow(ctx, 376, 166, 392, 182, 376, 202, { color: '#fb7185', width: 1.9, head: 5.0 });

    ctx.fillStyle = 'rgba(245, 245, 247, 0.64)';
    ctx.font = '500 8.5px "Inter", system-ui, sans-serif';
    ctx.fillText(tr('demo.ct.wrongCue', 'No head tilt down'), 286, 217);

    ctx.restore();
  }

  function drawChinTuck(ctx, w, h, state) {
    const pose = sampleChinTuck(state.u, state.phase);
    const retract = pose.retract;
    const act = pose.act;
    const isFront = state.view === 'front';

    drawStudioStage(ctx, w, h, 162, 152, 130, 96, act);

    if (isFront) {
      // Front-view Chin Tuck with vertical alignment & crown lift
      ctx.save();
      ctx.strokeStyle = 'rgba(167, 139, 250, 0.22)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.moveTo(148, 22);
      ctx.lineTo(148, 242);
      ctx.moveTo(64, 102);
      ctx.lineTo(240, 102);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      drawFrontHumanBust(ctx, 148, 122, {
        headDy: lerp(4, -4, retract),
        scale: 0.96,
        jawGlow: act,
        neckGlow: act
      });

      drawLineArrow(ctx, 148, 42, 148, 20, { color: '#ff8c4a', width: 2.1, head: 5.8 });
      drawChinTuckCompareCard(ctx, state.reduced, state.nowMs);
      drawStatusPill(ctx, tr(pose.tagKey, pose.tagFb), 148, 242, act > 0.4 ? 'orange' : 'purple');
      return;
    }

    // Profile view: Plumb line (ear-to-shoulder) + Level gaze horizon
    ctx.save();
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.24)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(132, 24);
    ctx.lineTo(132, 238);
    ctx.moveTo(68, 92);
    ctx.lineTo(256, 92);
    ctx.stroke();
    ctx.setLineDash([]);

    // Static upper thorax & shoulders
    const torsoGrad = ctx.createLinearGradient(110, 168, 150, 232);
    torsoGrad.addColorStop(0, '#36303b');
    torsoGrad.addColorStop(0.55, '#22202a');
    torsoGrad.addColorStop(1, '#121118');
    ctx.fillStyle = torsoGrad;
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.62)';
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    ctx.moveTo(68, 232);
    ctx.bezierCurveTo(76, 198, 96, 180, 118, 174);
    ctx.lineTo(164, 174);
    ctx.bezierCurveTo(182, 182, 194, 202, 198, 232);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Subtle collarbone contour
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(116, 194);
    ctx.quadraticCurveTo(148, 202, 178, 192);
    ctx.stroke();

    // Ghost forward-head start reference (+22px forward)
    ctx.save();
    ctx.translate(158, 118);
    drawUprightProfileHead(ctx, { ghost: true, stroke: 'rgba(245, 245, 247, 0.22)' });
    ctx.restore();

    // Dynamic head & neck glide (strictly horizontal retraction: +22px -> 0px, zero pitch tilt!)
    const headX = lerp(158, 136, retract);
    const headY = lerp(120, 117, retract);

    // Seamless articulated neck column connecting torso (x=118..162, y=176) to head base
    const neckGrad = ctx.createLinearGradient(headX - 18, headY + 12, 162, 178);
    neckGrad.addColorStop(0, '#36303b');
    neckGrad.addColorStop(1, '#22202a');
    ctx.fillStyle = neckGrad;
    ctx.beginPath();
    ctx.moveTo(116, 178);
    ctx.quadraticCurveTo(lerp(116, headX - 18, 0.5), 148, headX - 18, headY + 10);
    ctx.lineTo(headX + 12, headY + 18);
    ctx.quadraticCurveTo(lerp(160, headX + 12, 0.5), 150, 162, 178);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(245, 245, 247, 0.64)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(116, 176);
    ctx.quadraticCurveTo(lerp(116, headX - 18, 0.5), 148, headX - 18, headY + 10);
    ctx.moveTo(162, 176);
    ctx.quadraticCurveTo(lerp(160, headX + 12, 0.5), 150, headX + 12, headY + 18);
    ctx.stroke();

    // Deep cervical flexor & submental activation aura
    if (act > 0.08) {
      const fAura = ctx.createRadialGradient(headX + 4, headY + 26, 2, headX + 4, headY + 26, 30);
      fAura.addColorStop(0, `rgba(255, 107, 26, ${(0.18 + act * 0.36).toFixed(3)})`);
      fAura.addColorStop(0.6, `rgba(167, 139, 250, ${(0.08 + act * 0.14).toFixed(3)})`);
      fAura.addColorStop(1, 'rgba(255, 107, 26, 0)');
      ctx.fillStyle = fAura;
      ctx.beginPath();
      ctx.arc(headX + 4, headY + 26, 30, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle cervical spine alignment stack
    for (let i = 0; i < 4; i++) {
      const f = i / 3;
      const vx = lerp(136, headX - 6, f);
      const vy = lerp(170, headY + 16, f);
      ctx.fillStyle = act > 0.5 ? 'rgba(167, 139, 250, 0.72)' : 'rgba(167, 139, 250, 0.36)';
      ctx.beginPath();
      ctx.arc(vx, vy, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Upright anatomical head (pitch = 0, never tilted downward)
    ctx.save();
    ctx.translate(headX, headY);
    drawUprightProfileHead(ctx, { pitch: 0, jawGlow: act });
    ctx.restore();

    // Horizontal directional guide arrows (eye horizon + chin level)
    drawLineArrow(ctx, 250, 92, 214, 92, { color: '#ff8c4a', width: 2.2, head: 6 });
    drawLineArrow(ctx, 240, 136, 206, 136, { color: '#a78bfa', width: 2.2, head: 6 });

    ctx.restore();

    drawChinTuckCompareCard(ctx, state.reduced, state.nowMs);
    drawStatusPill(ctx, tr(pose.tagKey, pose.tagFb), 142, 244, act > 0.4 ? 'orange' : 'purple');
  }

  /* ══════════════════════════════════════════════════════════════════
     2. EYE TRACKING (Head Still · Smooth Left↔Right · Smooth Up↕Down)
     ══════════════════════════════════════════════════════════════════ */
  function sampleEyeTracking(u, phase) {
    if (phase === 0) return { gx: 0, gy: 0, mode: 'center', tagKey: 'demo.et.tagCenter', tagFb: 'HEAD STILL' };
    if (phase === 1) {
      const gx = Math.sin(u * Math.PI * 2);
      return { gx, gy: 0, mode: 'horiz', tagKey: 'demo.et.tagHoriz', tagFb: 'LEFT ↔ RIGHT' };
    }
    if (phase === 2) {
      const gy = Math.sin(u * Math.PI * 2);
      return { gx: 0, gy, mode: 'vert', tagKey: 'demo.et.tagVert', tagFb: 'UP ↕ DOWN' };
    }

    const t = ((u % 1) + 1) % 1;
    if (t < 0.12) return { gx: 0, gy: 0, mode: 'center', tagKey: 'demo.et.tagCenter', tagFb: 'HEAD STILL' };
    if (t < 0.52) {
      const k = (t - 0.12) / 0.40;
      return { gx: Math.sin(k * Math.PI * 2), gy: 0, mode: 'horiz', tagKey: 'demo.et.tagHoriz', tagFb: 'LEFT ↔ RIGHT' };
    }
    if (t < 0.58) return { gx: 0, gy: 0, mode: 'center', tagKey: 'demo.et.tagCenter', tagFb: 'HEAD STILL' };
    if (t < 0.94) {
      const k = (t - 0.58) / 0.36;
      return { gx: 0, gy: Math.sin(k * Math.PI * 2), mode: 'vert', tagKey: 'demo.et.tagVert', tagFb: 'UP ↕ DOWN' };
    }
    return { gx: 0, gy: 0, mode: 'center', tagKey: 'demo.et.tagCenter', tagFb: 'HEAD STILL' };
  }

  function drawEyeTracking(ctx, w, h, state) {
    const pose = sampleEyeTracking(state.u, state.phase);
    const gx = pose.gx * 9.5;
    const gy = pose.gy * 4.5;

    drawStudioStage(ctx, w, h, 220 + gx * 3, 128 + gy * 3, 220, 120, pose.mode === 'center' ? 0.2 : 0.8);

    // Draw zoomed, anatomical upper face & orbital close-up (head completely locked)
    ctx.save();
    ctx.translate(220, 130);

    // Head-Still corner stabilizer brackets
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.52)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    const bx = 112, by = 82, bl = 14;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(sx * bx, sy * (by - bl));
        ctx.lineTo(sx * bx, sy * by);
        ctx.lineTo(sx * (bx - bl), sy * by);
        ctx.stroke();
      }
    }

    // Subtle upper-face / brow / cheekbone silhouette
    const skinGrad = ctx.createRadialGradient(0, -10, 12, 0, 0, 108);
    skinGrad.addColorStop(0, '#493f47');
    skinGrad.addColorStop(0.58, '#2d2730');
    skinGrad.addColorStop(1, '#15131c');

    ctx.fillStyle = skinGrad;
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-88, 64);
    ctx.bezierCurveTo(-96, 12, -92, -44, -68, -74);
    ctx.quadraticCurveTo(0, -90, 68, -74);
    ctx.bezierCurveTo(92, -44, 96, 12, 88, 64);
    ctx.quadraticCurveTo(44, 78, 0, 76);
    ctx.quadraticCurveTo(-44, 78, -88, 64);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Nose bridge contour
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.36)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-7, -14);
    ctx.quadraticCurveTo(-5, 24, -10, 44);
    ctx.moveTo(7, -14);
    ctx.quadraticCurveTo(5, 24, 10, 44);
    ctx.moveTo(-11, 49);
    ctx.quadraticCurveTo(0, 56, 11, 49);
    ctx.stroke();

    // Natural eyebrows (static)
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.82)';
    ctx.lineWidth = 3.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-68, -28);
    ctx.quadraticCurveTo(-44, -40, -16, -28);
    ctx.moveTo(16, -28);
    ctx.quadraticCurveTo(44, -40, 68, -28);
    ctx.stroke();

    // Detailed bilateral eyes with animated smooth-pursuit iris/pupil
    for (const side of [-1, 1]) {
      const ex = side * 42;
      const ey = -4;
      const ew = 22;
      const eh = 11;

      // Sclera & almond eye opening
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(ex - ew, ey + 1);
      ctx.quadraticCurveTo(ex, ey - eh - 2, ex + ew, ey);
      ctx.quadraticCurveTo(ex, ey + eh, ex - ew, ey + 1);
      ctx.closePath();
      ctx.fillStyle = '#dad8e8';
      ctx.fill();
      ctx.clip();

      // Subtle upper lid shadow
      ctx.fillStyle = 'rgba(20, 18, 28, 0.22)';
      ctx.fillRect(ex - ew - 2, ey - eh - 3, ew * 2 + 4, 5.5);

      // Moving iris & pupil
      const ix = ex + gx;
      const iy = ey + gy;
      const irisGrad = ctx.createRadialGradient(ix, iy, 2, ix, iy, 9.2);
      irisGrad.addColorStop(0, '#6d5cae');
      irisGrad.addColorStop(0.68, '#3b3363');
      irisGrad.addColorStop(1, '#1f1a36');
      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.arc(ix, iy, 8.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#09090d';
      ctx.beginPath();
      ctx.arc(ix, iy, 3.8, 0, Math.PI * 2);
      ctx.fill();

      // Corneal studio catchlight
      ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.beginPath();
      ctx.arc(ix - 2.3, iy - 2.4, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Crisp upper eyelid crease & lash outline
      ctx.strokeStyle = 'rgba(245, 245, 247, 0.88)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(ex - ew, ey + 1);
      ctx.quadraticCurveTo(ex, ey - eh - 2, ex + ew, ey);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(245, 245, 247, 0.45)';
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(ex - ew + 2, ey + 1.5);
      ctx.quadraticCurveTo(ex, ey + eh, ex + ew - 2, ey + 0.5);
      ctx.stroke();

      // Upper eyelid crease line
      ctx.strokeStyle = 'rgba(245, 245, 247, 0.26)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(ex - 16, ey - 10);
      ctx.quadraticCurveTo(ex, ey - 16, ex + 16, ey - 10);
      ctx.stroke();
    }

    // Active Gaze Direction Guide Arrows & Target Dot
    if (pose.mode === 'horiz' || pose.mode === 'center') {
      const alpha = pose.mode === 'horiz' ? 0.95 : 0.38;
      drawLineArrow(ctx, -78, 32, 78, 32, {
        color: `rgba(255, 107, 26, ${alpha})`,
        width: 2.3,
        head: 6.2,
        both: true
      });
      if (pose.mode === 'horiz') {
        ctx.fillStyle = '#ff8c4a';
        ctx.beginPath();
        ctx.arc(pose.gx * 62, 32, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (pose.mode === 'vert' || pose.mode === 'center') {
      const alpha = pose.mode === 'vert' ? 0.95 : 0.32;
      drawLineArrow(ctx, 134, -46, 134, 46, {
        color: `rgba(167, 139, 250, ${alpha})`,
        width: 2.3,
        head: 6.2,
        both: true
      });
      if (pose.mode === 'vert') {
        ctx.fillStyle = '#c4b5fd';
        ctx.beginPath();
        ctx.arc(134, pose.gy * 34, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
    drawStatusPill(ctx, tr(pose.tagKey, pose.tagFb), 220, 240, pose.mode === 'vert' ? 'purple' : 'orange');
  }

  /* ══════════════════════════════════════════════════════════════════
     3. EYE RELAXATION (Near -> Far Focus Shift + Soft Blink)
     ══════════════════════════════════════════════════════════════════ */
  function sampleEyeRelaxation(u, phase) {
    if (phase === 0) return { farK: 0, blink: 0, relaxAura: 0.15, tagKey: 'demo.er.tagNear', tagFb: 'NEAR ~30cm' };
    if (phase === 1) return { farK: 1, blink: 0, relaxAura: 0.65, tagKey: 'demo.er.tagFar', tagFb: 'FAR 6m+' };
    if (phase === 2) {
      const b = 0.72 + 0.28 * Math.sin(u * Math.PI * 2);
      return { farK: 1, blink: b, relaxAura: 0.95, tagKey: 'demo.er.tagBlink', tagFb: 'SOFT BLINK' };
    }

    const t = ((u % 1) + 1) % 1;
    if (t < 0.24) return { farK: 0, blink: 0, relaxAura: 0.12, tagKey: 'demo.er.tagNear', tagFb: 'NEAR ~30cm' };
    if (t < 0.42) {
      const k = easeInOutCubic((t - 0.24) / 0.18);
      return { farK: k, blink: 0, relaxAura: 0.12 + k * 0.55, tagKey: 'demo.er.tagShift', tagFb: 'SHIFT FAR →' };
    }
    if (t < 0.70) return { farK: 1, blink: 0, relaxAura: 0.68, tagKey: 'demo.er.tagFar', tagFb: 'FAR 6m+' };
    if (t < 0.90) {
      const k = (t - 0.70) / 0.20;
      const b = Math.sin(k * Math.PI);
      return { farK: 1, blink: b, relaxAura: 0.70 + b * 0.30, tagKey: 'demo.er.tagBlink', tagFb: 'SOFT BLINK' };
    }
    const k = 1 - easeInOutCubic((t - 0.90) / 0.10);
    return { farK: k, blink: 0, relaxAura: 0.12 + k * 0.55, tagKey: 'demo.er.tagNear', tagFb: 'NEAR ~30cm' };
  }

  function drawEyeRelaxation(ctx, w, h, state) {
    const pose = sampleEyeRelaxation(state.u, state.phase);
    const farK = pose.farK;
    const eyeX = 114;
    const eyeY = 92;

    drawStudioStage(ctx, w, h, lerp(218, 376, farK), 108, 108, 96, pose.relaxAura);

    // Upper chest + neck + calm side-profile head on left
    ctx.save();
    const torsoGrad = ctx.createLinearGradient(50, 166, 120, 232);
    torsoGrad.addColorStop(0, '#36303b');
    torsoGrad.addColorStop(0.55, '#22202a');
    torsoGrad.addColorStop(1, '#121118');
    ctx.fillStyle = torsoGrad;
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.58)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(42, 232);
    ctx.bezierCurveTo(48, 198, 66, 180, 88, 174);
    ctx.lineTo(126, 174);
    ctx.bezierCurveTo(142, 184, 152, 204, 156, 232);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Neck
    ctx.fillStyle = '#2a2530';
    ctx.beginPath();
    ctx.moveTo(84, 176);
    ctx.lineTo(82, 124);
    ctx.lineTo(114, 128);
    ctx.lineTo(122, 176);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.62)';
    ctx.beginPath();
    ctx.moveTo(84, 174);
    ctx.lineTo(82, 126);
    ctx.moveTo(122, 174);
    ctx.lineTo(114, 130);
    ctx.stroke();

    // Periocular relaxation aura around temple & brow
    if (pose.relaxAura > 0.1) {
      const rAura = ctx.createRadialGradient(eyeX - 6, eyeY - 2, 2, eyeX - 6, eyeY - 2, 28);
      rAura.addColorStop(0, `rgba(167, 139, 250, ${(0.18 + pose.relaxAura * 0.34).toFixed(3)})`);
      rAura.addColorStop(1, 'rgba(167, 139, 250, 0)');
      ctx.fillStyle = rAura;
      ctx.beginPath();
      ctx.arc(eyeX - 6, eyeY - 2, 28, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(92, 117);
    drawUprightProfileHead(ctx, { pitch: 0, eyeBlink: pose.blink, jawGlow: pose.relaxAura * 0.35 });
    ctx.restore();

    // Near Target Card (x = 228, 30 cm cue)
    const nearAlpha = lerp(0.95, 0.36, farK);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 107, 26, ${nearAlpha.toFixed(3)})`;
    ctx.fillStyle = `rgba(255, 107, 26, ${(0.08 * nearAlpha).toFixed(3)})`;
    ctx.lineWidth = nearAlpha > 0.6 ? 2.0 : 1.3;
    roundRectPath(ctx, 212, 72, 28, 42, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = `rgba(245, 245, 247, ${(0.8 * nearAlpha).toFixed(3)})`;
    ctx.font = '700 8.5px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('NEAR', 226, 128);
    ctx.restore();

    // Far Horizon Plane (x = 382, 6m+ / 20 ft calm horizon)
    const farAlpha = lerp(0.32, 0.96, farK);
    ctx.save();
    ctx.strokeStyle = `rgba(167, 139, 250, ${farAlpha.toFixed(3)})`;
    ctx.fillStyle = `rgba(167, 139, 250, ${(0.10 * farAlpha).toFixed(3)})`;
    ctx.lineWidth = farAlpha > 0.6 ? 2.0 : 1.3;
    roundRectPath(ctx, 336, 56, 72, 72, 12);
    ctx.fill();
    ctx.stroke();
    // Horizon mountains & beacon sun inside far card
    ctx.beginPath();
    ctx.moveTo(344, 114);
    ctx.lineTo(362, 92);
    ctx.lineTo(376, 106);
    ctx.lineTo(390, 86);
    ctx.lineTo(400, 114);
    ctx.stroke();
    ctx.fillStyle = `rgba(196, 181, 253, ${farAlpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(372, 74, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '700 8.5px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('FAR 6m+', 372, 142);
    ctx.restore();

    // Gaze focus beam (stops at Near x=226, then opens & extends to Far x=372)
    const targetX = lerp(226, 372, farK);
    const coneHalf = lerp(7, 17, farK);
    const beamGrad = ctx.createLinearGradient(eyeX + 8, eyeY, targetX, eyeY);
    beamGrad.addColorStop(0, 'rgba(255, 107, 26, 0.45)');
    beamGrad.addColorStop(1, farK > 0.5 ? 'rgba(167, 139, 250, 0.22)' : 'rgba(255, 107, 26, 0.14)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(eyeX + 6, eyeY);
    ctx.lineTo(targetX, eyeY - coneHalf);
    ctx.lineTo(targetX, eyeY + coneHalf);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = farK > 0.5 ? 'rgba(167, 139, 250, 0.72)' : 'rgba(255, 146, 72, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(eyeX + 8, eyeY);
    ctx.lineTo(targetX, eyeY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Focal target ring
    ctx.strokeStyle = farK > 0.5 ? '#c4b5fd' : '#ff8c4a';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(targetX, eyeY, lerp(5.5, 11, farK), 0, Math.PI * 2);
    ctx.stroke();

    // Directional focus shift arrow
    drawLineArrow(ctx, 252, 166, 344, 166, {
      color: farK > 0.4 ? '#a78bfa' : '#ff8c4a',
      width: 2.1,
      head: 6.0
    });

    ctx.restore();
    drawStatusPill(ctx, tr(pose.tagKey, pose.tagFb), 296, 232, pose.blink > 0.3 || farK > 0.5 ? 'purple' : 'orange');
  }

  /* ══════════════════════════════════════════════════════════════════
     4. LYMPHATIC DRAINAGE MASSAGE (Center->Out, Cheeks->Ears, Neck->Clavicles)
     ══════════════════════════════════════════════════════════════════ */
  function sampleLymphatic(u, phase) {
    if (phase === 0) return { stage: 0, prog: easeInOutCubic((Math.sin(u * Math.PI * 2 - Math.PI * 0.5) + 1) * 0.5), tagKey: 'demo.lm.tagCenter', tagFb: 'CENTER → OUT' };
    if (phase === 1) return { stage: 1, prog: easeInOutCubic((Math.sin(u * Math.PI * 2 - Math.PI * 0.5) + 1) * 0.5), tagKey: 'demo.lm.tagCheeks', tagFb: 'CHEEKS → EARS' };
    if (phase === 2) return { stage: 2, prog: easeInOutCubic((Math.sin(u * Math.PI * 2 - Math.PI * 0.5) + 1) * 0.5), tagKey: 'demo.lm.tagNeck', tagFb: 'NECK → CLAVICLES' };

    const t = ((u % 1) + 1) % 1;
    if (t < 0.34) return { stage: 0, prog: easeInOutCubic(t / 0.34), tagKey: 'demo.lm.tagCenter', tagFb: 'CENTER → OUT' };
    if (t < 0.68) return { stage: 1, prog: easeInOutCubic((t - 0.34) / 0.34), tagKey: 'demo.lm.tagCheeks', tagFb: 'CHEEKS → EARS' };
    return { stage: 2, prog: easeInOutCubic((t - 0.68) / 0.32), tagKey: 'demo.lm.tagNeck', tagFb: 'NECK → CLAVICLES' };
  }

  function drawLymphaticMassage(ctx, w, h, state) {
    const pose = sampleLymphatic(state.u, state.phase);
    const cx = 220, cy = 122;

    drawStudioStage(ctx, w, h, cx, cy + pose.stage * 24, cx, cy - 12, 0.72);
    drawFrontHumanBust(ctx, cx, cy, { scale: 1.0, neckGlow: pose.stage === 2 ? 0.75 : 0.2 });

    // Guide drainage flow curves (always faintly visible; active stage glows)
    const a0 = pose.stage === 0 ? 0.92 : 0.24;
    const a1 = pose.stage === 1 ? 0.92 : 0.24;
    const a2 = pose.stage === 2 ? 0.95 : 0.24;

    for (const s of [-1, 1]) {
      // 0: Center forehead outward
      drawQuadArrow(ctx, cx + s * 6, cy - 46, cx + s * 24, cy - 50, cx + s * 40, cy - 36, {
        color: `rgba(255, 126, 56, ${a0})`,
        width: pose.stage === 0 ? 2.4 : 1.4,
        head: 5.5
      });
      // 1: Center cheeks -> preauricular ear area
      drawQuadArrow(ctx, cx + s * 13, cy + 4, cx + s * 28, cy + 1, cx + s * 42, cy - 6, {
        color: `rgba(255, 126, 56, ${a1})`,
        width: pose.stage === 1 ? 2.5 : 1.4,
        head: 5.8
      });
      // 2: Lateral neck -> clavicles (clear of center trachea)
      drawQuadArrow(ctx, cx + s * 34, cy + 28, cx + s * 28, cy + 54, cx + s * 24, cy + 78, {
        color: `rgba(167, 139, 250, ${a2})`,
        width: pose.stage === 2 ? 2.5 : 1.4,
        head: 5.8
      });
    }

    // Animated bilateral fingertips following current stage path
    const p = pose.prog;
    for (const s of [-1, 1]) {
      let fx, fy, ang;
      if (pose.stage === 0) {
        fx = cx + s * lerp(8, 38, p);
        fy = cy + lerp(-46, -37, p);
        ang = s * 0.45;
      } else if (pose.stage === 1) {
        fx = cx + s * lerp(14, 41, p);
        fy = cy + lerp(5, -6, p);
        ang = s * 0.55;
      } else {
        fx = cx + s * lerp(34, 24, p);
        fy = cy + lerp(28, 76, p);
        ang = s * 0.25;
      }
      drawFingerPad(ctx, fx, fy, ang, { scale: 0.78, active: 0.85, fingers: 2 });
    }

    drawStatusPill(ctx, tr(pose.tagKey, pose.tagFb), 220, 240, pose.stage === 2 ? 'purple' : 'orange');
  }

  /* ══════════════════════════════════════════════════════════════════
     5. UNDER-EYE MASSAGE (Bony Orbital Rim Only + No Eyeball Pressure)
     ══════════════════════════════════════════════════════════════════ */
  function sampleUnderEye(u, phase) {
    if (phase === 0) return { p: 0.15, guard: 0.5, tagKey: 'demo.ue.tagRim', tagFb: 'BONY RIM' };
    if (phase === 1) return { p: easeInOutCubic((Math.sin(u * Math.PI * 2 - Math.PI * 0.5) + 1) * 0.5), guard: 0.7, tagKey: 'demo.ue.tagSweep', tagFb: 'FEATHER SWEEP' };
    if (phase === 2) return { p: 0.85, guard: 1.0, tagKey: 'demo.ue.tagGuard', tagFb: 'NO EYE PRESS' };

    const t = ((u % 1) + 1) % 1;
    if (t < 0.20) return { p: 0.08, guard: 0.5, tagKey: 'demo.ue.tagRim', tagFb: 'BONY RIM' };
    if (t < 0.72) return { p: easeInOutCubic((t - 0.20) / 0.52), guard: 0.8, tagKey: 'demo.ue.tagSweep', tagFb: 'FEATHER SWEEP' };
    return { p: 0.92, guard: 1.0, tagKey: 'demo.ue.tagGuard', tagFb: 'NO EYE PRESS' };
  }

  function drawUnderEyeMassage(ctx, w, h, state) {
    const pose = sampleUnderEye(state.u, state.phase);
    const cx = 220, cy = 128;

    drawStudioStage(ctx, w, h, cx, cy + 10, cx, cy - 16, 0.72);

    // Mid/upper face close-up for clear under-eye orbital bone anatomy
    ctx.save();
    ctx.translate(cx, cy);

    const skinGrad = ctx.createRadialGradient(0, -10, 12, 0, 0, 108);
    skinGrad.addColorStop(0, '#4a4048');
    skinGrad.addColorStop(0.6, '#2f2933');
    skinGrad.addColorStop(1, '#16141d');

    ctx.fillStyle = skinGrad;
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-88, 66);
    ctx.bezierCurveTo(-96, 12, -92, -46, -68, -76);
    ctx.quadraticCurveTo(0, -90, 68, -76);
    ctx.bezierCurveTo(92, -46, 96, 12, 88, 66);
    ctx.quadraticCurveTo(44, 80, 0, 78);
    ctx.quadraticCurveTo(-44, 80, -88, 66);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Nose bridge
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.36)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-7, -14);
    ctx.quadraticCurveTo(-5, 22, -10, 42);
    ctx.moveTo(7, -14);
    ctx.quadraticCurveTo(5, 22, 10, 42);
    ctx.moveTo(-11, 47);
    ctx.quadraticCurveTo(0, 54, 11, 47);
    ctx.stroke();

    // Brows
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.78)';
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-68, -32);
    ctx.quadraticCurveTo(-44, -44, -17, -32);
    ctx.moveTo(17, -32);
    ctx.quadraticCurveTo(44, -44, 68, -32);
    ctx.stroke();

    for (const s of [-1, 1]) {
      const ex = s * 42;
      const ey = -10;

      // Calm eyes
      ctx.fillStyle = 'rgba(232, 230, 242, 0.20)';
      ctx.strokeStyle = 'rgba(245, 245, 247, 0.78)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(ex - 20, ey);
      ctx.quadraticCurveTo(ex, ey - 10, ex + 20, ey);
      ctx.quadraticCurveTo(ex, ey + 8, ex - 20, ey);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(167, 139, 250, 0.65)';
      ctx.beginPath();
      ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Zero-pressure guard ellipse over eyeball itself
      ctx.save();
      ctx.strokeStyle = `rgba(167, 139, 250, ${(0.35 + pose.guard * 0.55).toFixed(3)})`;
      ctx.lineWidth = 1.3;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.ellipse(ex, ey, 23, 12, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Bony infraorbital rim guide BELOW soft tissue + outward arrow to temple
      ctx.strokeStyle = 'rgba(255, 178, 132, 0.42)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(s * 20, 12);
      ctx.quadraticCurveTo(s * 46, 17, s * 72, 2);
      ctx.stroke();
      ctx.setLineDash([]);

      drawQuadArrow(ctx, s * 22, 16, s * 48, 22, s * 74, 4, {
        color: '#ff8c4a',
        width: 2.3,
        head: 5.8
      });

      // Ring finger gliding gently along infraorbital bone
      const t = pose.p;
      const fx = s * lerp(22, 72, t);
      const fy = lerp(14, 4, t) + Math.sin(t * Math.PI) * 5;
      drawFingerPad(ctx, fx, fy, s * 0.45, { scale: 0.72, active: 0.85, fingers: 1 });
    }

    ctx.restore();
    drawStatusPill(ctx, tr(pose.tagKey, pose.tagFb), 220, 240, pose.guard > 0.9 ? 'purple' : 'orange');
  }

  /* ══════════════════════════════════════════════════════════════════
     6. JAWLINE MASSAGE (Chin -> Jaw Angles -> Ears)
     ══════════════════════════════════════════════════════════════════ */
  function sampleJawlineMassage(u, phase) {
    if (phase === 0) return { p: 0.08, tagKey: 'demo.jm.tagChin', tagFb: 'CHIN ANCHOR' };
    if (phase === 1) return { p: lerp(0.15, 0.72, (Math.sin(u * Math.PI * 2 - Math.PI * 0.5) + 1) * 0.5), tagKey: 'demo.jm.tagSweep', tagFb: 'CHIN → ANGLE' };
    if (phase === 2) return { p: lerp(0.68, 1.0, (Math.sin(u * Math.PI * 2 - Math.PI * 0.5) + 1) * 0.5), tagKey: 'demo.jm.tagEars', tagFb: 'ANGLE → EARS' };

    const t = ((u % 1) + 1) % 1;
    if (t < 0.16) return { p: 0.05, tagKey: 'demo.jm.tagChin', tagFb: 'CHIN ANCHOR' };
    if (t < 0.62) return { p: lerp(0.05, 0.70, easeInOutCubic((t - 0.16) / 0.46)), tagKey: 'demo.jm.tagSweep', tagFb: 'CHIN → ANGLE' };
    if (t < 0.90) return { p: lerp(0.70, 1.0, easeInOutCubic((t - 0.62) / 0.28)), tagKey: 'demo.jm.tagEars', tagFb: 'ANGLE → EARS' };
    return { p: lerp(1.0, 0.05, (t - 0.90) / 0.10), tagKey: 'demo.jm.tagChin', tagFb: 'CHIN ANCHOR' };
  }

  function drawJawlineMassage(ctx, w, h, state) {
    const pose = sampleJawlineMassage(state.u, state.phase);
    const cx = 220, cy = 122;

    drawStudioStage(ctx, w, h, cx, cy + 36, cx, cy, 0.76);
    drawFrontHumanBust(ctx, cx, cy, { scale: 1.0, jawGlow: 0.72 });

    // Guided jawline sweep path from chin -> gonial jaw angle -> up to ears
    for (const s of [-1, 1]) {
      drawQuadArrow(ctx, cx + s * 6, cy + 49, cx + s * 34, cy + 38, cx + s * 42, cy + 10, {
        color: '#ff8c4a',
        width: 2.3,
        head: 5.8
      });

      const p = pose.p;
      let fx, fy;
      if (p < 0.68) {
        const k = p / 0.68;
        fx = cx + s * lerp(7, 36, k);
        fy = cy + lerp(48, 26, k);
      } else {
        const k = (p - 0.68) / 0.32;
        fx = cx + s * lerp(36, 43, k);
        fy = cy + lerp(26, 6, k);
      }
      drawFingerPad(ctx, fx, fy, s * 0.55, { scale: 0.76, active: 0.88, fingers: 2 });
    }

    drawStatusPill(ctx, tr(pose.tagKey, pose.tagFb), 220, 240, 'orange');
  }

  /* ══════════════════════════════════════════════════════════════════
     7. CHEEK MASSAGE (Medial Cheeks -> Ears Lymphatic Lift)
     ══════════════════════════════════════════════════════════════════ */
  function sampleCheekMassage(u, phase) {
    if (phase === 0) return { p: 0.10, tagKey: 'demo.cm.tagMedial', tagFb: 'MEDIAL CHEEK' };
    if (phase === 1) return { p: easeInOutCubic((Math.sin(u * Math.PI * 2 - Math.PI * 0.5) + 1) * 0.5), tagKey: 'demo.cm.tagEars', tagFb: 'CHEEKS → EARS' };
    if (phase === 2) return { p: 0.94, tagKey: 'demo.cm.tagLift', tagFb: 'LIGHT LIFT' };

    const t = ((u % 1) + 1) % 1;
    if (t < 0.16) return { p: 0.08, tagKey: 'demo.cm.tagMedial', tagFb: 'MEDIAL CHEEK' };
    if (t < 0.78) return { p: easeInOutCubic((t - 0.16) / 0.62), tagKey: 'demo.cm.tagEars', tagFb: 'CHEEKS → EARS' };
    return { p: lerp(1.0, 0.08, (t - 0.78) / 0.22), tagKey: 'demo.cm.tagLift', tagFb: 'LIGHT LIFT' };
  }

  function drawCheekMassage(ctx, w, h, state) {
    const pose = sampleCheekMassage(state.u, state.phase);
    const cx = 220, cy = 122;

    drawStudioStage(ctx, w, h, cx, cy + 6, cx, cy - 10, 0.72);
    drawFrontHumanBust(ctx, cx, cy, { scale: 1.0 });

    // Zygomatic cheek glow zones & outward lifting sweep arrows
    for (const s of [-1, 1]) {
      const zAura = ctx.createRadialGradient(cx + s * 24, cy + 4, 2, cx + s * 24, cy + 4, 24);
      zAura.addColorStop(0, 'rgba(255, 107, 26, 0.28)');
      zAura.addColorStop(1, 'rgba(255, 107, 26, 0)');
      ctx.fillStyle = zAura;
      ctx.beginPath();
      ctx.arc(cx + s * 24, cy + 4, 24, 0, Math.PI * 2);
      ctx.fill();

      drawQuadArrow(ctx, cx + s * 13, cy + 8, cx + s * 28, cy + 4, cx + s * 42, cy - 8, {
        color: '#ff8c4a',
        width: 2.3,
        head: 5.8
      });
      drawQuadArrow(ctx, cx + s * 15, cy + 18, cx + s * 30, cy + 13, cx + s * 41, cy + 1, {
        color: 'rgba(167, 139, 250, 0.85)',
        width: 1.8,
        head: 5.0
      });

      const t = pose.p;
      const fx = cx + s * lerp(14, 41, t);
      const fy = cy + lerp(10, -6, t);
      drawFingerPad(ctx, fx, fy, s * 0.45, { scale: 0.76, active: 0.86, fingers: 2 });
    }

    drawStatusPill(ctx, tr(pose.tagKey, pose.tagFb), 220, 240, 'orange');
  }

  /* ══════════════════════════════════════════════════════════════════
     8. FOREHEAD & TEMPLE MASSAGE (Outward Sweep + Circular Temple Release)
     ══════════════════════════════════════════════════════════════════ */
  function sampleForeheadMassage(u, phase) {
    if (phase === 0) return { mode: 'sweep', p: 0.15, tagKey: 'demo.fm.tagCenter', tagFb: 'CENTER BROW' };
    if (phase === 1) return { mode: 'sweep', p: easeInOutCubic((Math.sin(u * Math.PI * 2 - Math.PI * 0.5) + 1) * 0.5), tagKey: 'demo.fm.tagSweep', tagFb: 'OUTWARD SWEEP' };
    if (phase === 2) return { mode: 'circle', p: u * 2, tagKey: 'demo.fm.tagTemple', tagFb: 'TEMPLE CIRCLES' };

    const t = ((u % 1) + 1) % 1;
    if (t < 0.42) return { mode: 'sweep', p: easeInOutCubic(t / 0.42), tagKey: 'demo.fm.tagSweep', tagFb: 'OUTWARD SWEEP' };
    if (t < 0.90) return { mode: 'circle', p: ((t - 0.42) / 0.48) * 2.0, tagKey: 'demo.fm.tagTemple', tagFb: 'TEMPLE CIRCLES' };
    return { mode: 'sweep', p: 0.08, tagKey: 'demo.fm.tagCenter', tagFb: 'CENTER BROW' };
  }

  function drawForeheadMassage(ctx, w, h, state) {
    const pose = sampleForeheadMassage(state.u, state.phase);
    const cx = 220, cy = 128;

    drawStudioStage(ctx, w, h, cx, cy - 42, cx, cy - 26, 0.75);
    drawFrontHumanBust(ctx, cx, cy, { scale: 1.0 });

    for (const s of [-1, 1]) {
      // Forehead outward sweep paths
      drawQuadArrow(ctx, cx + s * 6, cy - 42, cx + s * 22, cy - 46, cx + s * 36, cy - 36, {
        color: pose.mode === 'sweep' ? '#ff8c4a' : 'rgba(255, 140, 74, 0.35)',
        width: pose.mode === 'sweep' ? 2.3 : 1.4,
        head: 5.5
      });

      // Circular temple arrows
      const tx = cx + s * 38;
      const ty = cy - 26;
      drawCircularArrow(
        ctx,
        tx,
        ty,
        10.5,
        -Math.PI * 0.6,
        Math.PI * 1.15,
        s < 0,
        pose.mode === 'circle' ? '#c4b5fd' : 'rgba(167, 139, 250, 0.38)'
      );

      let fx, fy;
      if (pose.mode === 'sweep') {
        fx = cx + s * lerp(7, 36, pose.p);
        fy = cy + lerp(-42, -34, pose.p);
      } else {
        const ang = pose.p * Math.PI * 2 * s;
        fx = tx + Math.cos(ang) * 7.5;
        fy = ty + Math.sin(ang) * 7.5;
      }
      drawFingerPad(ctx, fx, fy, s * 0.35, { scale: 0.74, active: 0.88, fingers: 2 });
    }

    drawStatusPill(ctx, tr(pose.tagKey, pose.tagFb), 220, 240, pose.mode === 'circle' ? 'purple' : 'orange');
  }

  /* ══════════════════════════════════════════════════════════════════
     9. MASSETER MASSAGE (Masseter Muscle Map + Soft Circles + Jaw Unclenched)
     ══════════════════════════════════════════════════════════════════ */
  function sampleMasseterMassage(u, phase) {
    if (phase === 0) return { ang: 0, jawRelax: 0.25, active: 0.45, tagKey: 'demo.mm.tagLocate', tagFb: 'MASSETER' };
    if (phase === 1) return { ang: u * Math.PI * 4, jawRelax: 0.75, active: 0.95, tagKey: 'demo.mm.tagCircles', tagFb: 'SOFT CIRCLES' };
    if (phase === 2) return { ang: u * Math.PI * 2, jawRelax: 1.0, active: 0.7, tagKey: 'demo.mm.tagRelax', tagFb: 'JAW UNCLENCHED' };

    const t = ((u % 1) + 1) % 1;
    if (t < 0.20) return { ang: 0, jawRelax: 0.25, active: 0.55, tagKey: 'demo.mm.tagLocate', tagFb: 'MASSETER' };
    if (t < 0.75) return { ang: ((t - 0.20) / 0.55) * Math.PI * 4, jawRelax: 0.55 + ((t - 0.20) / 0.55) * 0.4, active: 0.95, tagKey: 'demo.mm.tagCircles', tagFb: 'SOFT CIRCLES' };
    return { ang: Math.PI * 4, jawRelax: 1.0, active: 0.65, tagKey: 'demo.mm.tagRelax', tagFb: 'JAW UNCLENCHED' };
  }

  function drawMasseterMassage(ctx, w, h, state) {
    const pose = sampleMasseterMassage(state.u, state.phase);
    const cx = 200, cy = 126;

    drawStudioStage(ctx, w, h, cx + 10, cy + 12, cx - 10, cy - 10, pose.active);

    // Sculpted side/3-quarter upright profile clearly displaying cheekbone -> masseter belly -> jaw angle
    ctx.save();
    const torsoGrad = ctx.createLinearGradient(120, 174, 210, 234);
    torsoGrad.addColorStop(0, '#36303b');
    torsoGrad.addColorStop(0.55, '#22202a');
    torsoGrad.addColorStop(1, '#121118');
    ctx.fillStyle = torsoGrad;
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.58)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(116, 234);
    ctx.bezierCurveTo(124, 198, 144, 180, 168, 176);
    ctx.lineTo(222, 176);
    ctx.bezierCurveTo(244, 184, 260, 204, 266, 234);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Neck
    ctx.fillStyle = '#2b2632';
    ctx.beginPath();
    ctx.moveTo(170, 178);
    ctx.lineTo(166, 128);
    ctx.lineTo(206, 134);
    ctx.lineTo(216, 178);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 245, 247, 0.64)';
    ctx.beginPath();
    ctx.moveTo(170, 176);
    ctx.lineTo(166, 128);
    ctx.moveTo(216, 176);
    ctx.lineTo(206, 134);
    ctx.stroke();

    // Upright head scaled nicely for clear masseter musculature
    ctx.save();
    ctx.translate(194, 114);
    ctx.scale(1.18, 1.18);
    drawUprightProfileHead(ctx, { pitch: 0, jawGlow: pose.jawRelax * 0.7 });

    // Anatomical Masseter Muscle Overlay (zygomatic arch -> mandibular ramus & gonial angle)
    const mX = 4;
    const mY = 6;
    const masseterGrad = ctx.createLinearGradient(0, -4, 10, 18);
    masseterGrad.addColorStop(0, `rgba(255, 107, 26, ${(0.28 + pose.active * 0.45).toFixed(3)})`);
    masseterGrad.addColorStop(1, `rgba(167, 139, 250, ${(0.28 + pose.jawRelax * 0.48).toFixed(3)})`);

    ctx.fillStyle = masseterGrad;
    ctx.strokeStyle = 'rgba(255, 146, 72, 0.85)';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(2, -4);
    ctx.lineTo(13, -3);
    ctx.quadraticCurveTo(16, 8, 14, 16);
    ctx.lineTo(4, 15);
    ctx.quadraticCurveTo(0, 5, 2, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Diagonal muscle fiber striations
    ctx.strokeStyle = 'rgba(255, 236, 214, 0.36)';
    ctx.lineWidth = 0.8;
    for (let f = -1; f <= 1; f++) {
      ctx.beginPath();
      ctx.moveTo(5 + f * 3, -3);
      ctx.lineTo(8 + f * 3, 14);
      ctx.stroke();
    }

    // Circular massage arrow + animated fingertip pad over masseter belly
    drawCircularArrow(ctx, mX + 4, mY, 10.5, -Math.PI * 0.5, Math.PI * 1.25, false, '#ff8c4a');
    const fx = (mX + 4) + Math.cos(pose.ang) * 6.0;
    const fy = mY + Math.sin(pose.ang) * 6.0;
    drawFingerPad(ctx, fx, fy, -0.35, { scale: 0.62, active: pose.active, fingers: 2 });

    ctx.restore();

    // Right-side Jaw Relaxation Indicator Card (2mm Teeth Gap · Zero Clench)
    ctx.save();
    roundRectPath(ctx, 294, 58, 122, 118, 12);
    ctx.fillStyle = 'rgba(13, 13, 21, 0.84)';
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.32)';
    ctx.lineWidth = 1.1;
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#c4b5fd';
    ctx.font = '700 8.5px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(tr('demo.mm.gapLbl', '2mm TEETH GAP'), 355, 78);

    // Upper & lower teeth resting gently apart (gap widens smoothly with jawRelax)
    const gap = lerp(1.5, 5.5, pose.jawRelax);
    ctx.fillStyle = 'rgba(245, 245, 247, 0.78)';
    roundRectPath(ctx, 328, 96 - gap * 0.5, 54, 12, 4);
    ctx.fill();
    roundRectPath(ctx, 328, 114 + gap * 0.5, 54, 12, 4);
    ctx.fill();

    drawLineArrow(ctx, 355, 112, 355, 128, { color: '#a78bfa', width: 1.8, head: 4.8 });
    ctx.fillStyle = 'rgba(245, 245, 247, 0.68)';
    ctx.font = '500 8.5px "Inter", system-ui, sans-serif';
    ctx.fillText(tr('demo.mm.noClench', 'Lips closed · relaxed'), 355, 158);
    ctx.restore();

    ctx.restore();
    drawStatusPill(ctx, tr(pose.tagKey, pose.tagFb), 200, 244, pose.jawRelax > 0.85 ? 'purple' : 'orange');
  }

  /* ══════════════════════════════════════════════════════════════════
     REGISTRY & PUBLIC DISPATCHER
     ══════════════════════════════════════════════════════════════════ */
  const DEMOS = {
    'chin-tuck': {
      cycleMs: 4200,
      defaultView: 'profile',
      views: ['profile', 'front'],
      zoneKey: 'demo.zone.cervical',
      zoneFallback: 'Deep cervical flexors & jaw alignment',
      ariaKey: 'demo.ct.aria',
      ariaFallback: 'Animated 2D demonstration of Chin Tucks',
      draw: drawChinTuck
    },
    'eye-tracking': {
      cycleMs: 5600,
      defaultView: 'front',
      views: ['front'],
      zoneKey: 'demo.zone.eyeTracking',
      zoneFallback: 'Extraocular muscles (head still)',
      ariaKey: 'demo.et.aria',
      ariaFallback: 'Animated 2D demonstration of Eye Tracking',
      draw: drawEyeTracking
    },
    'eye-relaxation': {
      cycleMs: 5800,
      defaultView: 'profile',
      views: ['profile'],
      zoneKey: 'demo.zone.eyeRelax',
      zoneFallback: 'Near-to-far focus & brow relaxation',
      ariaKey: 'demo.er.aria',
      ariaFallback: 'Animated 2D demonstration of Eye Relaxation',
      draw: drawEyeRelaxation
    },
    'lymphatic-massage': {
      cycleMs: 6000,
      defaultView: 'front',
      views: ['front'],
      zoneKey: 'demo.zone.lymphMassage',
      zoneFallback: 'Face periphery, ears & lateral neck',
      ariaKey: 'demo.lm.aria',
      ariaFallback: 'Animated 2D demonstration of Lymphatic Drainage Massage',
      draw: drawLymphaticMassage
    },
    'under-eye-massage': {
      cycleMs: 4600,
      defaultView: 'front',
      views: ['front'],
      zoneKey: 'demo.zone.underEyeMassage',
      zoneFallback: 'Bony orbital rim (zero eyeball pressure)',
      ariaKey: 'demo.ue.aria',
      ariaFallback: 'Animated 2D demonstration of Under-Eye Massage',
      draw: drawUnderEyeMassage
    },
    'jawline-massage': {
      cycleMs: 4800,
      defaultView: 'front',
      views: ['front'],
      zoneKey: 'demo.zone.jawMassage',
      zoneFallback: 'Chin to jaw angles & ears',
      ariaKey: 'demo.jm.aria',
      ariaFallback: 'Animated 2D demonstration of Jawline Massage',
      draw: drawJawlineMassage
    },
    'cheek-massage': {
      cycleMs: 4600,
      defaultView: 'front',
      views: ['front'],
      zoneKey: 'demo.zone.cheekMassage',
      zoneFallback: 'Center cheeks outward toward ears',
      ariaKey: 'demo.cm.aria',
      ariaFallback: 'Animated 2D demonstration of Cheek Massage',
      draw: drawCheekMassage
    },
    'forehead-massage': {
      cycleMs: 5200,
      defaultView: 'front',
      views: ['front'],
      zoneKey: 'demo.zone.foreheadMassage',
      zoneFallback: 'Frontalis forehead & circular temples',
      ariaKey: 'demo.fm.aria',
      ariaFallback: 'Animated 2D demonstration of Forehead & Temple Massage',
      draw: drawForeheadMassage
    },
    'masseter-massage': {
      cycleMs: 5000,
      defaultView: 'profile',
      views: ['profile'],
      zoneKey: 'demo.zone.masseterMassage',
      zoneFallback: 'Masseter belly (2mm unclenched jaw)',
      ariaKey: 'demo.mm.aria',
      ariaFallback: 'Animated 2D demonstration of Masseter Massage',
      draw: drawMasseterMassage
    }
  };

  LM.FaceEyeDemos = {
    has(demoId) {
      return !!(demoId && DEMOS[demoId]);
    },
    meta(demoId) {
      return demoId ? DEMOS[demoId] || null : null;
    },
    draw(demoId, ctx, w, h, state) {
      const d = DEMOS[demoId];
      if (!d) return false;
      ctx.save();
      d.draw(ctx, w, h, state);
      ctx.restore();
      return true;
    }
  };
})();
