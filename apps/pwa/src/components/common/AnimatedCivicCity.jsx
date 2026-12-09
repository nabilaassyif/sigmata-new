import { useEffect, useRef } from 'react';
import { useTheme } from '../../theme/useTheme';

const SEG_LEN = 22;
const NUM_SEGS = 13;
const Z_NEAR = 2.6;
const ROAD_HW = 6.2;
const WALK_W = 10.8;
const EYE_Y = 2.75;
const CRUISE_SPEED = 5.4; // Slow, steady cinematic cruise (world units / sec)

const LIGHT_PALETTE = {
  skyTop: '#022628',
  skyMid: '#044a4c',
  skyLow: '#077879',
  skyHorizon: '#a7dedb',
  glowCore: 'rgba(230, 247, 247, 0.85)',
  glowMid: 'rgba(79, 209, 197, 0.28)',
  horizonFog: [14, 102, 103],
  farSkyline: 'rgba(6, 72, 74, 0.55)',
  roadTop: '#164749',
  roadBot: '#071d1f',
  walkLight: '#1c5a5c',
  walkDark: '#124042',
  curb: '#092c2e',
  laneLine: 'rgba(230, 247, 247, 0.42)',
  edgeLine: 'rgba(153, 246, 228, 0.24)',
  bldgFront: [7, 50, 52],
  bldgSide: [13, 82, 84],
  bldgRoof: [10, 65, 67],
  winCool: [184, 240, 236],
  winWarm: [254, 240, 199],
  treeMain: [10, 96, 91],
  treeShade: [6, 68, 65],
  trunk: [7, 46, 48],
  pole: '#093437',
  lampCore: 'rgba(254, 249, 219, 0.92)',
  lampGlow: 'rgba(253, 230, 138, 0.30)',
  starsAlpha: 0.14,
};

const DARK_PALETTE = {
  skyTop: '#020b0f',
  skyMid: '#041e24',
  skyLow: '#083a41',
  skyHorizon: '#146268',
  glowCore: 'rgba(94, 234, 212, 0.42)',
  glowMid: 'rgba(20, 184, 166, 0.18)',
  horizonFog: [11, 58, 63],
  farSkyline: 'rgba(5, 36, 41, 0.72)',
  roadTop: '#0d3237',
  roadBot: '#041114',
  walkLight: '#113c41',
  walkDark: '#0b2a2e',
  curb: '#041619',
  laneLine: 'rgba(204, 251, 241, 0.34)',
  edgeLine: 'rgba(94, 234, 212, 0.20)',
  bldgFront: [5, 25, 30],
  bldgSide: [9, 44, 51],
  bldgRoof: [7, 34, 40],
  winCool: [94, 234, 212],
  winWarm: [252, 211, 77],
  treeMain: [8, 70, 68],
  treeShade: [5, 48, 47],
  trunk: [5, 28, 30],
  pole: '#062024',
  lampCore: 'rgba(254, 243, 199, 0.95)',
  lampGlow: 'rgba(253, 224, 138, 0.34)',
  starsAlpha: 0.5,
};

const STARS = [
  [0.12, 0.08, 1.3],
  [0.24, 0.14, 1.0],
  [0.36, 0.06, 1.4],
  [0.48, 0.11, 1.0],
  [0.62, 0.07, 1.3],
  [0.75, 0.13, 1.1],
  [0.86, 0.08, 1.4],
  [0.92, 0.16, 1.0],
];

function hashSeed(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function mixColor(rgb, fogRgb, fogAmount) {
  const f = Math.max(0, Math.min(1, fogAmount));
  const r = Math.round(rgb[0] + (fogRgb[0] - rgb[0]) * f);
  const g = Math.round(rgb[1] + (fogRgb[1] - rgb[1]) * f);
  const b = Math.round(rgb[2] + (fogRgb[2] - rgb[2]) * f);
  return `rgb(${r},${g},${b})`;
}

function projectPoint(wx, wy, wz, cx, hy, focal) {
  const scale = focal / wz;
  return {
    x: cx + wx * scale,
    y: hy + (EYE_Y - wy) * scale,
    scale,
  };
}

function drawQuad(ctx, p1, p2, p3, p4, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.lineTo(p3.x, p3.y);
  ctx.lineTo(p4.x, p4.y);
  ctx.closePath();
  ctx.fill();
}

export function AnimatedCivicCity() {
  const canvasRef = useRef(null);
  const { isDark } = useTheme();
  const isDarkRef = useRef(isDark);

  useEffect(() => {
    isDarkRef.current = isDark;
  }, [isDark]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return undefined;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let isVisible = true;
    let lastTime = 0;
    let travel = 0;
    let baseSegment = 0;

    const reduceMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let prefersReduced = Boolean(reduceMotionQuery?.matches);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawScene = () => {
      if (!width || !height) return;

      const pal = isDarkRef.current ? DARK_PALETTE : LIGHT_PALETTE;
      const cx = width * 0.5;
      const hy = height * 0.49;
      const focal = Math.min(width, height) * 0.78;
      const maxZ = Z_NEAR + NUM_SEGS * SEG_LEN;

      // 1. Sky & atmospheric horizon glow
      const skyGrad = ctx.createLinearGradient(0, 0, 0, hy + 18);
      skyGrad.addColorStop(0, pal.skyTop);
      skyGrad.addColorStop(0.45, pal.skyMid);
      skyGrad.addColorStop(0.82, pal.skyLow);
      skyGrad.addColorStop(1, pal.skyHorizon);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, hy + 24);

      const glowRadius = Math.max(width, height) * 0.42;
      const glowGrad = ctx.createRadialGradient(cx, hy, 4, cx, hy, glowRadius);
      glowGrad.addColorStop(0, pal.glowCore);
      glowGrad.addColorStop(0.35, pal.glowMid);
      glowGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glowGrad;
      ctx.fillRect(0, 0, width, hy + 60);

      // Subtle twilight stars
      ctx.fillStyle = `rgba(230, 247, 247, ${pal.starsAlpha})`;
      for (const [sx, sy, sr] of STARS) {
        ctx.beginPath();
        ctx.arc(sx * width, sy * height, sr, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Distant Indonesian civic skyline & government dome silhouette (subtle & soft)
      const skyBase = hy + 2;
      ctx.fillStyle = pal.farSkyline;
      const skylineUnits = [
        [-0.36, 0.08, 0.14],
        [-0.27, 0.06, 0.10],
        [-0.20, 0.07, 0.16],
        [-0.12, 0.06, 0.09],
        [0.07, 0.06, 0.10],
        [0.14, 0.07, 0.15],
        [0.22, 0.06, 0.11],
        [0.29, 0.08, 0.13],
      ];
      for (const [ox, ow, oh] of skylineUnits) {
        const bx = cx + ox * width;
        const bw = ow * width;
        const bh = oh * height;
        ctx.fillRect(bx, skyBase - bh, bw, bh);
      }
      // Subtle civic hall dome centered at horizon
      const hallW = Math.min(130, width * 0.14);
      const hallH = Math.min(34, height * 0.045);
      ctx.fillRect(cx - hallW * 0.5, skyBase - hallH, hallW, hallH);
      ctx.beginPath();
      ctx.arc(cx, skyBase - hallH, hallW * 0.16, Math.PI, 0);
      ctx.fill();

      // 3. Base Road & Ground plane
      const roadGrad = ctx.createLinearGradient(0, hy, 0, height);
      roadGrad.addColorStop(0, pal.roadTop);
      roadGrad.addColorStop(1, pal.roadBot);
      ctx.fillStyle = roadGrad;
      ctx.fillRect(0, hy, width, height - hy);

      // 4. Painter's algorithm from far segment to near segment
      for (let i = NUM_SEGS - 1; i >= 0; i -= 1) {
        const z1 = Math.max(Z_NEAR, i * SEG_LEN - travel + Z_NEAR);
        const z2 = i * SEG_LEN - travel + Z_NEAR + SEG_LEN;
        if (z2 <= Z_NEAR) continue;

        const worldIdx = baseSegment + i;
        const zMid = (z1 + z2) * 0.5;
        const fog = Math.pow(Math.min(1, zMid / maxZ), 1.35);
        const alphaFade = Math.max(0, Math.min(1, (maxZ - z1) / (SEG_LEN * 2.4)));
        if (alphaFade <= 0.01) continue;

        ctx.save();
        ctx.globalAlpha = alphaFade;

        // Sidewalk slabs (left & right)
        const walkCol = mixColor(
          worldIdx % 2 === 0 ? [26, 86, 88] : [20, 72, 74],
          pal.horizonFog,
          fog,
        );
        const curbCol = mixColor([9, 42, 44], pal.horizonFog, fog);

        // Left sidewalk top + curb face
        drawQuad(
          ctx,
          projectPoint(-WALK_W, 0.24, z2, cx, hy, focal),
          projectPoint(-ROAD_HW, 0.24, z2, cx, hy, focal),
          projectPoint(-ROAD_HW, 0.24, z1, cx, hy, focal),
          projectPoint(-WALK_W, 0.24, z1, cx, hy, focal),
          walkCol,
        );
        drawQuad(
          ctx,
          projectPoint(-ROAD_HW, 0.24, z2, cx, hy, focal),
          projectPoint(-ROAD_HW, 0, z2, cx, hy, focal),
          projectPoint(-ROAD_HW, 0, z1, cx, hy, focal),
          projectPoint(-ROAD_HW, 0.24, z1, cx, hy, focal),
          curbCol,
        );

        // Right sidewalk top + curb face
        drawQuad(
          ctx,
          projectPoint(ROAD_HW, 0.24, z2, cx, hy, focal),
          projectPoint(WALK_W, 0.24, z2, cx, hy, focal),
          projectPoint(WALK_W, 0.24, z1, cx, hy, focal),
          projectPoint(ROAD_HW, 0.24, z1, cx, hy, focal),
          walkCol,
        );
        drawQuad(
          ctx,
          projectPoint(ROAD_HW, 0.24, z2, cx, hy, focal),
          projectPoint(ROAD_HW, 0, z2, cx, hy, focal),
          projectPoint(ROAD_HW, 0, z1, cx, hy, focal),
          projectPoint(ROAD_HW, 0.24, z1, cx, hy, focal),
          curbCol,
        );

        // Road edge markings
        const e1L = projectPoint(-(ROAD_HW - 0.35), 0.02, z2, cx, hy, focal);
        const e2L = projectPoint(-(ROAD_HW - 0.35), 0.02, z1, cx, hy, focal);
        const e1R = projectPoint(ROAD_HW - 0.35, 0.02, z2, cx, hy, focal);
        const e2R = projectPoint(ROAD_HW - 0.35, 0.02, z1, cx, hy, focal);
        ctx.strokeStyle = pal.edgeLine;
        ctx.lineWidth = Math.max(1, 1.8 * (focal / zMid) * 0.06);
        ctx.beginPath();
        ctx.moveTo(e1L.x, e1L.y);
        ctx.lineTo(e2L.x, e2L.y);
        ctx.moveTo(e1R.x, e1R.y);
        ctx.lineTo(e2R.x, e2R.y);
        ctx.stroke();

        // Perspective center lane dash (every segment has one crisp dash)
        const dashZ1 = z1 + SEG_LEN * 0.18;
        const dashZ2 = z1 + SEG_LEN * 0.66;
        if (dashZ2 > Z_NEAR && dashZ1 < maxZ) {
          const dz1 = Math.max(Z_NEAR, dashZ1);
          const dz2 = Math.min(maxZ, dashZ2);
          if (dz2 > dz1) {
            drawQuad(
              ctx,
              projectPoint(-0.11, 0.02, dz2, cx, hy, focal),
              projectPoint(0.11, 0.02, dz2, cx, hy, focal),
              projectPoint(0.11, 0.02, dz1, cx, hy, focal),
              projectPoint(-0.11, 0.02, dz1, cx, hy, focal),
              pal.laneLine,
            );
          }
        }

        // Subtle civic crosswalk every 6 segments
        if (worldIdx % 6 === 3 && z1 > 6) {
          const cz1 = z1 + 1.5;
          const cz2 = z1 + 4.2;
          for (let s = -4.2; s <= 4.2; s += 1.4) {
            drawQuad(
              ctx,
              projectPoint(s - 0.35, 0.02, cz2, cx, hy, focal),
              projectPoint(s + 0.35, 0.02, cz2, cx, hy, focal),
              projectPoint(s + 0.35, 0.02, cz1, cx, hy, focal),
              projectPoint(s - 0.35, 0.02, cz1, cx, hy, focal),
              'rgba(230, 247, 247, 0.16)',
            );
          }
        }

        // Architectural Buildings on Left & Right
        const bz1 = z1 + 1.8;
        const bz2 = z2 - 1.8;
        if (bz2 > Z_NEAR) {
          const drawBuilding = (side) => {
            const seed = hashSeed(worldIdx * 13 + (side < 0 ? 1 : 7));
            const bHeight = 11.5 + seed * 14.5;
            const innerX = side * (11.2 + (seed * 1.4));
            const outerX = side * 28;
            const clampedZ1 = Math.max(Z_NEAR, bz1);

            const frontFill = mixColor(pal.bldgFront, pal.horizonFog, fog);
            const sideFill = mixColor(pal.bldgSide, pal.horizonFog, fog);

            // Inner perspective facade (facing the street)
            drawQuad(
              ctx,
              projectPoint(innerX, bHeight, bz2, cx, hy, focal),
              projectPoint(innerX, bHeight, clampedZ1, cx, hy, focal),
              projectPoint(innerX, 0.24, clampedZ1, cx, hy, focal),
              projectPoint(innerX, 0.24, bz2, cx, hy, focal),
              sideFill,
            );

            // Front-facing plane (facing the camera)
            drawQuad(
              ctx,
              projectPoint(outerX, bHeight, clampedZ1, cx, hy, focal),
              projectPoint(innerX, bHeight, clampedZ1, cx, hy, focal),
              projectPoint(innerX, 0.24, clampedZ1, cx, hy, focal),
              projectPoint(outerX, 0.24, clampedZ1, cx, hy, focal),
              frontFill,
            );

            // Subtle architectural windows on inner street-facing facade
            if (fog < 0.88) {
              const floors = Math.max(2, Math.floor(bHeight / 3.4));
              for (let f = 1; f < floors; f += 1) {
                const wyBot = 1.6 + f * 3.0;
                const wyTop = wyBot + 1.45;
                if (wyTop >= bHeight - 0.8) break;
                for (let col = 0; col < 3; col += 1) {
                  const wzA = clampedZ1 + (bz2 - clampedZ1) * (0.14 + col * 0.28);
                  const wzB = wzA + (bz2 - clampedZ1) * 0.16;
                  const winSeed = hashSeed(worldIdx * 31 + f * 7 + col * 3 + (side < 0 ? 0 : 19));
                  if (winSeed < 0.32) continue;
                  const isWarm = winSeed > 0.84;
                  const baseWin = isWarm ? pal.winWarm : pal.winCool;
                  const winAlpha = (isWarm ? 0.55 : 0.28) * (1 - fog * 0.75);
                  const winCol = `rgba(${baseWin[0]},${baseWin[1]},${baseWin[2]},${winAlpha.toFixed(2)})`;
                  drawQuad(
                    ctx,
                    projectPoint(innerX - side * 0.04, wyTop, wzB, cx, hy, focal),
                    projectPoint(innerX - side * 0.04, wyTop, wzA, cx, hy, focal),
                    projectPoint(innerX - side * 0.04, wyBot, wzA, cx, hy, focal),
                    projectPoint(innerX - side * 0.04, wyBot, wzB, cx, hy, focal),
                    winCol,
                  );
                }
              }
            }
          };

          drawBuilding(-1);
          drawBuilding(1);
        }

        // Streetlights (every 2 segments, clean & calm)
        const propZ = (z1 + z2) * 0.5;
        if (worldIdx % 2 === 0 && propZ > Z_NEAR + 1) {
          const drawLamp = (side) => {
            const px = side * (ROAD_HW + 0.55);
            const armX = side * (ROAD_HW - 0.85);
            const base = projectPoint(px, 0.24, propZ, cx, hy, focal);
            const top = projectPoint(px, 5.4, propZ, cx, hy, focal);
            const bulb = projectPoint(armX, 5.2, propZ, cx, hy, focal);

            ctx.strokeStyle = pal.pole;
            ctx.lineWidth = Math.max(1.2, 0.14 * base.scale);
            ctx.beginPath();
            ctx.moveTo(base.x, base.y);
            ctx.lineTo(top.x, top.y);
            ctx.lineTo(bulb.x, bulb.y);
            ctx.stroke();

            const glowR = Math.max(6, 1.75 * bulb.scale * (1 - fog * 0.4));
            const lGlow = ctx.createRadialGradient(bulb.x, bulb.y, 1, bulb.x, bulb.y, glowR);
            lGlow.addColorStop(0, pal.lampCore);
            lGlow.addColorStop(0.28, pal.lampGlow);
            lGlow.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = lGlow;
            ctx.beginPath();
            ctx.arc(bulb.x, bulb.y, glowR, 0, Math.PI * 2);
            ctx.fill();
          };

          drawLamp(-1);
          drawLamp(1);
        }

        // Minimalist Urban Trees (alternating segments, limited count)
        if (worldIdx % 2 === 1 && propZ > Z_NEAR + 1.5) {
          const drawTree = (side) => {
            const tx = side * (ROAD_HW + 2.35);
            const tBase = projectPoint(tx, 0.24, propZ, cx, hy, focal);
            const tCrown = projectPoint(tx, 3.25, propZ, cx, hy, focal);
            const trunkW = Math.max(1.5, 0.22 * tBase.scale);
            const crownR = Math.max(4, 1.35 * tCrown.scale);

            ctx.fillStyle = mixColor(pal.trunk, pal.horizonFog, fog);
            ctx.fillRect(tBase.x - trunkW * 0.5, tCrown.y, trunkW, tBase.y - tCrown.y);

            ctx.fillStyle = mixColor(pal.treeShade, pal.horizonFog, fog);
            ctx.beginPath();
            ctx.arc(tCrown.x + side * crownR * 0.18, tCrown.y + crownR * 0.15, crownR * 0.85, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = mixColor(pal.treeMain, pal.horizonFog, fog);
            ctx.beginPath();
            ctx.arc(tCrown.x, tCrown.y, crownR, 0, Math.PI * 2);
            ctx.fill();
          };

          drawTree(-1);
          drawTree(1);
        }

        ctx.restore();
      }
    };

    const tick = (now) => {
      if (!isVisible || prefersReduced) {
        rafId = 0;
        return;
      }
      if (!lastTime) lastTime = now;
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      travel += CRUISE_SPEED * dt;
      if (travel >= SEG_LEN) {
        const steps = Math.floor(travel / SEG_LEN);
        travel -= steps * SEG_LEN;
        baseSegment += steps;
      }

      drawScene();
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (prefersReduced) {
        drawScene();
        return;
      }
      if (!rafId && isVisible) {
        lastTime = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const onVisibilityChange = () => {
      isVisible = !document.hidden;
      if (isVisible) {
        startLoop();
      } else {
        stopLoop();
      }
    };

    const onMotionChange = (e) => {
      prefersReduced = e.matches;
      if (prefersReduced) {
        stopLoop();
        drawScene();
      } else {
        startLoop();
      }
    };

    let observer;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        resize();
        drawScene();
      });
      observer.observe(canvas);
    }

    let intersectionObserver;
    if (typeof IntersectionObserver !== 'undefined') {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          isVisible = entry.isIntersecting && !document.hidden;
          if (isVisible) {
            startLoop();
          } else {
            stopLoop();
          }
        },
        { threshold: 0.02 },
      );
      intersectionObserver.observe(canvas);
    }

    resize();
    drawScene();
    startLoop();

    document.addEventListener('visibilitychange', onVisibilityChange);
    reduceMotionQuery?.addEventListener?.('change', onMotionChange);

    return () => {
      stopLoop();
      observer?.disconnect();
      intersectionObserver?.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      reduceMotionQuery?.removeEventListener?.('change', onMotionChange);
    };
  }, []);

  return (
    <div className="sig-city-backdrop" aria-hidden="true">
      <canvas ref={canvasRef} className="sig-city-canvas" />
      <div className="sig-city-scrim" />
    </div>
  );
}
