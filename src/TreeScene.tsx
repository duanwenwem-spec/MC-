import { useEffect, useRef, useState } from 'react';
import type { Palette } from './App';
import type { Photo } from './album';
import { getPhotoAnchor } from './photoLayout';

type Props = { formed: boolean; palette: Palette; snow: boolean; rotating: boolean; photos: Photo[]; onPhotoClick: (id: string) => void };
type V3 = [number, number, number];
type Stroke = { a: V3; b: V3; tone: number; chaos?: V3 };
type Branch = { strokes: Stroke[]; chaos: V3; phase: number };
type Ball = { p: V3; radius: number; color: number; phase: number };
type Puff = { p: V3; chaos: V3; size: number; color: number; aspect: number };
type Theme = { needles: string[]; balls: string[][]; ribbon: string; gold: string; mist: string; gifts?: [string, string, string, string] };
const themes: Record<Palette, Theme> = {
  ice: { needles: ['#647f9d', '#9bb6cf', '#dfedf6', '#b9b8d6'], balls: [['#f4fbff', '#a4c8e3', '#365171'], ['#fff1cb', '#dcb96f', '#785527'], ['#f9e0ef', '#b892b6', '#604e73']], ribbon: '#cfedff', gold: '#e9cf8a', mist: '#6589ad' },
  rose: { needles: ['#8c779b', '#cbb0cb', '#f7e3ec', '#9fb9dc'], balls: [['#fff4ef', '#e8bac9', '#995f89'], ['#fff5d7', '#dfc392', '#8e6a43'], ['#eef1ff', '#b3b1d8', '#6d6195']], ribbon: '#ffe3ed', gold: '#ead3a5', mist: '#a57b9c' },
  gold: { needles: ['#7d8268', '#bdbb92', '#f0e8cf', '#c7b28c'], balls: [['#fff8db', '#dfc281', '#876123'], ['#f5f0e0', '#c0b9a0', '#6f6c61'], ['#e5ecdc', '#99ae95', '#4b6b58']], ribbon: '#fff3cc', gold: '#f0cb75', mist: '#a28e61' },
  sky: { needles: ['#6f93ba', '#a9cdea', '#e7f4ff', '#c8d0eb'], balls: [['#f6fcff', '#b9dff6', '#729bbd'], ['#fff6e3', '#e5cfab', '#a68b66'], ['#f7f0ff', '#c5bfde', '#8b80ae']], ribbon: '#e0f5ff', gold: '#e9d7ae', mist: '#739dc2', gifts: ['#c6e1f5', '#8faccd', '#829dbf', '#e2f2fc'] },
  mint: { needles: ['#7a9b8d', '#b8d9c8', '#edf8ee', '#cbded5'], balls: [['#f4fff5', '#c0e2cf', '#7ca88c'], ['#fff5df', '#e6d4aa', '#b09a70'], ['#fff1f1', '#e4c1cd', '#b28c9d']], ribbon: '#eefff1', gold: '#e5d3a8', mist: '#81aa98', gifts: ['#cbe4d3', '#97b8a7', '#8da998', '#e6f5e9'] },
};

function randomGenerator() {
  let seed = 202612;
  return () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
}

function createTree() {
  const random = randomGenerator();
  const branches: Branch[] = [];
  const balls: Ball[] = [];
  const puffs: Puff[] = [];
  for (let tier = 0; tier < 15; tier++) {
    const fraction = (tier + 0.65) / 15;
    const branchCount = 10 + Math.floor(fraction * 9);
    const baseY = 2.62 - fraction * 5.05;
    const radius = 0.09 + Math.pow(fraction, 0.87) * 1.9;
    for (let index = 0; index < branchCount; index++) {
      const theta = index / branchCount * Math.PI * 2 + tier * 2.39996;
      const c = Math.cos(theta), s = Math.sin(theta);
      const length = radius * (0.83 + random() * 0.24);
      const y = baseY + (random() - 0.5) * 0.15;
      const branch: Branch = { strokes: [], chaos: [(random() - 0.5) * 10, (random() - 0.5) * 8, (random() - 0.5) * 7], phase: random() * 6.28 };
      const point = (t: number): V3 => [c * length * t, y - 0.24 * Math.sin(t * Math.PI * 0.9) + 0.18 * t ** 3, s * length * t];
      let prior = point(0);
      for (let k = 1; k <= 16; k++) {
        const t = k / 16;
        const anchor = point(t);
        branch.strokes.push({ a: prior, b: anchor, tone: 0 });
        prior = anchor;
        for (const side of [-1, 1]) {
          const fan = (0.03 + (1 - t) * 0.2) * (0.5 + fraction);
          const end: V3 = [anchor[0] + c * 0.1 - s * fan * side, anchor[1] + 0.07 + t * 0.07, anchor[2] + s * 0.1 + c * fan * side];
          branch.strokes.push({ a: anchor, b: end, tone: 1 });
          for (let needle = 1; needle <= 5; needle++) {
            const u = needle / 5;
            const origin: V3 = [anchor[0] + (end[0] - anchor[0]) * u, anchor[1] + (end[1] - anchor[1]) * u, anchor[2] + (end[2] - anchor[2]) * u];
            const needleSize = (0.035 + random() * 0.055) * (0.6 + fraction * 0.4);
            const tip: V3 = [origin[0] + c * needleSize + (random() - 0.5) * 0.07, origin[1] + needleSize, origin[2] + s * needleSize + (random() - 0.5) * 0.07];
            branch.strokes.push({ a: origin, b: tip, tone: random() > 0.22 ? 2 : 3 });
          }
        }
      }
      if (tier > 1 && index % 3 === tier % 3) {
        const p = point(0.78 + random() * 0.2);
        p[1] -= 0.06;
        balls.push({ p, radius: 0.045 + random() * 0.04, color: (tier + index) % 3, phase: random() * 6.28 });
      }
      for (const stroke of branch.strokes) {
        stroke.chaos = [branch.chaos[0] + (random() - 0.5) * 3 - stroke.a[0], branch.chaos[1] + (random() - 0.5) * 3 - stroke.a[1], branch.chaos[2] + (random() - 0.5) * 3 - stroke.a[2]];
      }
      branches.push(branch);
    }
  }
  // Rounded tiers of opaque, textured flocking fill the tree instead of a wire silhouette.
  for (let tier = 0; tier < 9; tier++) {
    const f = (tier + 0.7) / 9;
    const radius = 0.13 + Math.pow(f, 0.9) * 1.84;
    const count = 80 + tier * 27;
    for (let i = 0; i < count; i++) {
      const theta = random() * Math.PI * 2;
      const u = Math.sqrt(random());
      const scallop = 1 + Math.sin(theta * 7 + tier) * 0.055;
      const r = radius * u * scallop;
      const p: V3 = [Math.cos(theta) * r, 2.58 - f * 5.05 + 0.55 * (1 - u) + (random() - 0.5) * 0.18, Math.sin(theta) * r];
      puffs.push({ p, size: (0.08 + f * 0.085) * (0.75 + random() * 0.5), color: random() < 0.66 ? 0 : Math.cos(theta + 0.3) > 0 ? 1 : 2, aspect: 0.65 + random() * 0.3, chaos: [(random() - 0.5) * 11, (random() - 0.5) * 9, (random() - 0.5) * 7] });
    }
  }
  for (let i = 0; i < 45; i++) {
    const f = i / 45, theta = i * 2.4;
    puffs.push({ p: [Math.cos(theta) * f * 0.2, 2.76 - f * 0.85, Math.sin(theta) * f * 0.2], size: 0.045 + f * 0.105, color: i % 3, aspect: 0.85, chaos: [(random() - 0.5) * 9, (random() - 0.5) * 8, (random() - 0.5) * 6] });
  }
  const motes = Array.from({ length: 220 }, () => ({ x: (random() - 0.5) * 6.5, y: random() * 5.7 - 2.9, z: (random() - 0.5) * 4, phase: random() * 6.28 }));
  const snowflakes = Array.from({ length: 150 }, () => ({ x: random(), y: random(), depth: random(), phase: random() * 6.28 }));
  return { branches, balls, puffs, motes, snowflakes };
}

function flockSprite(base: string, shade: string, seed: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const random = randomGenerator();
  for (let i = 0; i < seed; i++) random();
  // Each tuft is built from hundreds of soft, irregular snow crystals, not a blurred disk.
  for (let i = 0; i < 650; i++) {
    const angle = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * 42;
    const x = 64 + Math.cos(angle) * r, y = 64 + Math.sin(angle) * r * 0.82;
    const size = 2 + random() * 5;
    const gradient = ctx.createRadialGradient(x - 2, y - 3, 0, x, y, size);
    gradient.addColorStop(0, i % 4 === 0 ? '#fffaf9e6' : `${base}cc`);
    gradient.addColorStop(0.55, `${base}99`);
    gradient.addColorStop(1, `${shade}00`);
    ctx.fillStyle = gradient; ctx.fillRect(x - size, y - size, size * 2, size * 2);
  }
  for (let i = 0; i < 600; i++) {
    const angle = random() * Math.PI * 2, r = Math.sqrt(random()) * 50;
    const x = 64 + Math.cos(angle) * r, y = 64 + Math.sin(angle) * r * 0.85;
    ctx.globalAlpha = (1 - r / 58) * 0.65;
    ctx.fillStyle = i % 3 === 0 ? shade : '#fffafc';
    const size = 0.4 + random();
    ctx.fillRect(x, y, size, size);
  }
  ctx.strokeStyle = base; ctx.lineWidth = 0.55;
  ctx.beginPath();
  for (let i = 0; i < 400; i++) {
    const angle = random() * Math.PI * 2, r = Math.sqrt(random()) * 52;
    const x = 64 + Math.cos(angle) * r, y = 64 + Math.sin(angle) * r * 0.85;
    ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(angle) * (3 + random() * 5), y + Math.sin(angle) * (3 + random() * 5));
  }
  ctx.globalAlpha = 0.55; ctx.stroke();
  return canvas;
}

function glowSprite(color: string) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
  gradient.addColorStop(0, '#ffffff'); gradient.addColorStop(0.08, color);
  gradient.addColorStop(0.25, `${color}80`); gradient.addColorStop(0.55, `${color}18`); gradient.addColorStop(1, `${color}00`);
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, 96, 96);
  return canvas;
}

function shadeFlock(source: HTMLCanvasElement, amount: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = source.width;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(source, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = `rgba(68, 45, 91, ${amount})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

export default function TreeScene(props: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const settings = useRef(props);
  const photoImages = useRef(new Map<string, HTMLImageElement>());
  const photoHits = useRef<{ id: string; x: number; y: number; radiusX: number; radiusY: number }[]>([]);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => { settings.current = props; }, [props]);
  useEffect(() => {
    let active = true;
    Promise.all(props.photos.map(async photo => { const image = new Image(); image.src = photo.thumb; await image.decode(); return [photo.id, image] as const; })).then(entries => { if (active) photoImages.current = new Map(entries); }).catch(() => {});
    return () => { active = false; };
  }, [props.photos]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) { setUnavailable(true); return; }
    const { branches, balls, puffs, motes, snowflakes } = createTree();
    const sprites: Record<Palette, HTMLCanvasElement> = { ice: glowSprite('#cce9ff'), rose: glowSprite('#f5cce6'), gold: glowSprite('#ffe2a0'), sky: glowSprite('#d1ecff'), mint: glowSprite('#dcf5e2') };
    const whiteSprite = glowSprite('#cbdff2');
    const flocking = {
      rose: [flockSprite('#f2e9f2', '#b5a8c8', 1), flockSprite('#e9cbdc', '#b595b0', 77), flockSprite('#d7e0f0', '#9aacc8', 140)],
      ice: [flockSprite('#edf5fc', '#a4b5ce', 1), flockSprite('#c9dfef', '#7899bb', 77), flockSprite('#e4def3', '#a399b9', 140)],
      gold: [flockSprite('#f8eddb', '#bbad8d', 1), flockSprite('#e6d1a6', '#a58c5d', 77), flockSprite('#e7e3d4', '#a5ac9c', 140)],
      sky: [flockSprite('#d6eafb', '#9bb6d1', 1), flockSprite('#bcdaf1', '#86a8cc', 77), flockSprite('#eef2fc', '#babfd8', 140)],
      mint: [flockSprite('#e1f1e4', '#a7c4b1', 1), flockSprite('#c4e1cf', '#8daf9a', 77), flockSprite('#f2f0df', '#c2c4a8', 140)],
    };
    const shadedFlocking = Object.fromEntries(Object.entries(flocking).map(([key, textures]) => [key, textures.map(texture => [0, 0.06, 0.12, 0.18, 0.24].map(amount => shadeFlock(texture, amount)))])) as Record<Palette, HTMLCanvasElement[][]>;
    let width = 1, height = 1, angle = 0.28, zoom = 1, tilt = 0.02, progress = 1, frame = 0;
    let previous = performance.now(), elapsed = 0, dragging = false, lastX = 0, lastY = 0, travel = 0;
    let angularVelocity = 0, lastPointerTime = 0, autoResumeAt = 0;
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reduceMotion = motionQuery.matches;
    const changeMotion = () => { reduceMotion = motionQuery.matches; };
    motionQuery.addEventListener('change', changeMotion);
    const resize = () => {
      const bounds = canvas.getBoundingClientRect();
      width = Math.max(1, bounds.width); height = Math.max(1, bounds.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const observer = new ResizeObserver(resize); observer.observe(canvas);
    const down = (event: PointerEvent) => { if (!event.isPrimary || event.button !== 0) return; dragging = true; travel = 0; angularVelocity = 0; lastPointerTime = performance.now(); lastX = event.clientX; lastY = event.clientY; canvas.setPointerCapture(event.pointerId); };
    const move = (event: PointerEvent) => {
      if (!dragging) return;
      travel += Math.hypot(event.clientX - lastX, event.clientY - lastY);
      const now = performance.now();
      const deltaAngle = (event.clientX - lastX) * 0.006;
      angularVelocity = Math.max(-3, Math.min(3, deltaAngle / Math.max(0.016, (now - lastPointerTime) / 1000)));
      lastPointerTime = now;
      angle += deltaAngle;
      tilt = Math.max(-0.24, Math.min(0.24, tilt + (event.clientY - lastY) * 0.002));
      lastX = event.clientX; lastY = event.clientY;
    };
    const up = (event: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      autoResumeAt = performance.now() + 1600;
      if (event.type !== 'pointerup') { angularVelocity = 0; return; }
      if (travel > 6) { if (reduceMotion || performance.now() - lastPointerTime > 100) angularVelocity = 0; return; }
      angularVelocity = 0;
      const rect = canvas.getBoundingClientRect();
      const hit = [...photoHits.current].reverse().find(item => ((event.clientX - rect.left - item.x) / (item.radiusX + 4)) ** 2 + ((event.clientY - rect.top - item.y) / (item.radiusY + 4)) ** 2 <= 1);
      if (hit) settings.current.onPhotoClick(hit.id);
    };
    const wheel = (event: WheelEvent) => { event.preventDefault(); zoom = Math.max(0.7, Math.min(1.16, zoom * Math.exp(-event.deltaY * 0.0007))); };
    const keyboard = (event: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) event.preventDefault();
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { angularVelocity = 0; autoResumeAt = performance.now() + 1600; }
      if (event.key === 'ArrowLeft') angle -= 0.15;
      if (event.key === 'ArrowRight') angle += 0.15;
      if (event.key === 'ArrowUp') zoom = Math.min(1.16, zoom + 0.04);
      if (event.key === 'ArrowDown') zoom = Math.max(0.7, zoom - 0.04);
    };
    canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('lostpointercapture', up);
    canvas.addEventListener('wheel', wheel, { passive: false }); canvas.addEventListener('keydown', keyboard);

    const render = (now: number) => {
      frame = requestAnimationFrame(render);
      if (now - previous < 30) return;
      const delta = Math.min((now - previous) / 1000, 0.06);
      previous = now; elapsed += delta;
      const options = settings.current, theme = themes[options.palette], sprite = sprites[options.palette];
      if (!dragging && !reduceMotion) {
        angle += angularVelocity * delta;
        angularVelocity *= Math.exp(-delta * 4.5);
        if (options.rotating && now > autoResumeAt && Math.abs(angularVelocity) < 0.05) angle += delta * 0.075;
      }
      const target = options.formed ? 1 : 0;
      progress = reduceMotion ? target : progress + (target - progress) * (1 - Math.exp(-delta * 2.1));
      const scale = Math.min(width / 5.25, height / 6.9) * zoom;
      const cx = width / 2, cy = height * 0.465;
      const ca = Math.cos(angle), sa = Math.sin(angle), ct = Math.cos(tilt), st = Math.sin(tilt);
      const project = (point: V3, offset?: V3): [number, number, number, number] => {
        const q = 1 - progress;
        const x = point[0] + (offset ? offset[0] * q : 0), y = point[1] + (offset ? offset[1] * q : 0), z = point[2] + (offset ? offset[2] * q : 0);
        const rx = x * ca - z * sa, rz = x * sa + z * ca;
        const depth = rz * ct + y * st;
        const p = 10 / (10 + depth);
        return [cx + rx * scale * p, cy - (y * ct - rz * st) * scale * p, p, depth];
      };
      const glow = (x: number, y: number, size: number, alpha: number, image = sprite) => {
        ctx.globalAlpha = alpha; ctx.drawImage(image, x - size / 2, y - size / 2, size, size);
      };
      ctx.clearRect(0, 0, width, height);

      // Atmospheric pools of light and a soft, snowy ground plane.
      const halo = ctx.createRadialGradient(cx, cy + scale * 0.3, 0, cx, cy + scale * 0.3, scale * 3.7);
      halo.addColorStop(0, `${theme.mist}1d`); halo.addColorStop(0.6, `${theme.mist}08`); halo.addColorStop(1, `${theme.mist}00`);
      ctx.fillStyle = halo; ctx.fillRect(0, 0, width, height);
      const groundY = cy + scale * 2.93;
      ctx.save(); ctx.translate(cx, groundY); ctx.scale(1, 0.2);
      const ground = ctx.createRadialGradient(0, 0, 0, 0, 0, scale * 2.75);
      ground.addColorStop(0, '#bed9ed35'); ground.addColorStop(0.4, '#8aa9cd18'); ground.addColorStop(1, '#9abfe900');
      ctx.fillStyle = ground; ctx.fillRect(-scale * 3, -scale * 3, scale * 6, scale * 6); ctx.restore();

      if (options.snow) {
        for (const flake of snowflakes) {
          if (!reduceMotion) flake.y = (flake.y + delta * (0.012 + flake.depth * 0.025)) % 1;
          const x = flake.x * width + (reduceMotion ? 0 : Math.sin(elapsed * 0.2 + flake.phase) * 12);
          const y = flake.y * height;
          if (flake.depth > 0.9) glow(x, y, 12 + flake.depth * 16, 0.12, whiteSprite);
          else { ctx.globalAlpha = 0.12 + flake.depth * 0.24; ctx.fillStyle = '#c5d5eb'; ctx.beginPath(); ctx.arc(x, y, 0.4 + flake.depth * 1.1, 0, Math.PI * 2); ctx.fill(); }
        }
      }
      ctx.globalAlpha = 1;

      // Ribbons are split into back and front passes so they wrap around the branches.
      const ribbon = (front: boolean) => {
        for (let strand = 0; strand < 2; strand++) {
          const segments: [number, number][][] = [];
          let path: [number, number][] = [];
          for (let i = 0; i <= 420; i++) {
            const t = i / 420, theta = t * Math.PI * 2 * 4.25 + strand * 0.55;
            const r = (0.06 + Math.pow(t, 0.88) * 2.06) * progress;
            const p = project([Math.cos(theta) * r, 2.73 - t * 5.12, Math.sin(theta) * r]);
            if ((p[3] < 0) === front) path.push([p[0], p[1]]);
            else if (path.length) { segments.push(path); path = []; }
          }
          if (path.length) segments.push(path);
          ctx.strokeStyle = strand === 0 ? theme.ribbon : theme.gold;
          for (let pass = 0; pass < 3; pass++) {
            ctx.globalAlpha = progress * (front ? 1 : 0.28) * [0.07, 0.18, 0.9][pass]!;
            ctx.lineWidth = (strand === 0 ? [8, 3.5, 0.95] : [4, 1.8, 0.55])[pass]! * Math.max(0.6, scale / 130);
            ctx.beginPath();
            for (const segment of segments) segment.forEach(([x, y], index) => { if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
            ctx.stroke();
          }
        }
      };
      ribbon(false);

      // Thousands of individual frost-covered needles, with layered depth shading.
      const buckets: number[][] = Array.from({ length: 12 }, () => []);
      for (const branch of branches) {
        const depth = project(branch.strokes[0]!.a, branch.chaos)[3];
        const bucket = depth < -0.35 ? 2 : depth > 0.35 ? 0 : 1;
        for (const stroke of branch.strokes) {
          const a = project(stroke.a, stroke.chaos), b = project(stroke.b, stroke.chaos);
          const group = buckets[bucket * 4 + stroke.tone]!;
          group.push(a[0], a[1], a[0] + (b[0] - a[0]) * (0.025 + progress * 0.975), a[1] + (b[1] - a[1]) * (0.025 + progress * 0.975));
        }
      }
      ctx.lineCap = 'round';
      for (let bucket = 0; bucket < 3; bucket++) {
        for (let tone = 0; tone < 4; tone++) {
          const group = buckets[bucket * 4 + tone]!;
          ctx.globalAlpha = [0.07, 0.12, 0.22][bucket]! * (tone === 2 ? 1 : 0.75);
          ctx.strokeStyle = theme.needles[tone]!;
          ctx.lineWidth = (tone === 0 ? 0.8 : 0.55) * Math.max(0.6, Math.min(1.3, scale / 100));
          ctx.beginPath();
          for (let i = 0; i < group.length; i += 4) { ctx.moveTo(group[i]!, group[i + 1]!); ctx.lineTo(group[i + 2]!, group[i + 3]!); }
          ctx.stroke();
        }
      }
      const projectedPuffs = puffs.map(puff => ({ puff, p: project(puff.p, puff.chaos) })).sort((a, b) => b.p[3] - a.p[3]);
      for (const { puff, p } of projectedPuffs) {
        const size = puff.size * scale * p[2] * 3.2;
        ctx.globalAlpha = Math.max(0, progress) * (0.78 + Math.min(0.2, Math.max(0, -p[3]) * 0.1));
        const shade = Math.max(0, Math.min(4, Math.round(1.2 + (p[0] - cx) / scale * 1.4 + p[3] * 0.35)));
        ctx.drawImage(shadedFlocking[options.palette][puff.color]![shade]!, p[0] - size / 2, p[1] - size * puff.aspect / 2, size, size * puff.aspect);
      }
      ribbon(true);

      // Pearl, gold and dusky pink glass baubles, shaded rather than flat dots.
      const projectedPhotos = options.photos.map((photo, index) => {
        const { position: [x, y, z], theta } = getPhotoAnchor(index);
        const p = project([x, y, z], [x * 3, Math.sin(index * 2.4) * 4, z * 2]);
        const facing = -Math.sin(theta + angle);
        const fade = Math.max(0, Math.min(1, (facing - 0.08) / 0.3));
        return { photo, p, opacity: fade * fade * (3 - 2 * fade), widthScale: 0.28 + 0.72 * Math.max(0, facing), radius: Math.max(12, Math.min(34, (0.205 + index % 3 * 0.008) * Math.min(1, Math.sqrt(12 / options.photos.length)) * scale * p[2])) };
      }).filter(item => item.opacity > 0.01).sort((a, b) => b.p[3] - a.p[3]);
      const projectedBalls = balls.map(ball => ({ ball, p: project(ball.p, [ball.p[0] * 2, Math.sin(ball.phase) * 4, ball.p[2] * 2]) })).sort((a, b) => b.p[3] - a.p[3]);
      for (let index = 0; index < projectedBalls.length; index++) {
        const { ball, p } = projectedBalls[index]!;
        if (p[3] > 0.48 && progress > 0.8) continue;
        if (projectedPhotos.some(item => item.opacity > 0.5 && Math.hypot(item.p[0] - p[0], item.p[1] - p[1]) < item.radius + ball.radius * scale + 4)) continue;
        const [x, y, perspective] = p, r = Math.max(1.5, ball.radius * scale * perspective);
        const shades = theme.balls[ball.color]!;
        ctx.globalAlpha = 0.94;
        ctx.strokeStyle = '#c4c3bb99'; ctx.lineWidth = 0.65;
        ctx.beginPath(); ctx.moveTo(x, y - r - 6); ctx.lineTo(x, y - r); ctx.stroke();
        const gradient = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.03, x, y, r);
        gradient.addColorStop(0, shades[0]!); gradient.addColorStop(0.32, shades[1]!); gradient.addColorStop(1, shades[2]!);
        ctx.fillStyle = gradient; ctx.beginPath();
        const pastel = options.palette === 'rose' || options.palette === 'sky' || options.palette === 'mint';
        if (pastel && index % 6 === 0) {
          ctx.moveTo(x, y + r);
          ctx.bezierCurveTo(x - r * 2, y - r * 0.1, x - r, y - r * 1.6, x, y - r * 0.45);
          ctx.bezierCurveTo(x + r, y - r * 1.6, x + r * 2, y - r * 0.1, x, y + r);
        } else ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f5dc9d'; ctx.fillRect(x - r * 0.22, y - r - 1.5, r * 0.44, 2);
        if (pastel && index % 5 === 0) {
          ctx.fillStyle = options.palette === 'sky' ? '#e0effb' : options.palette === 'mint' ? '#e2f2df' : '#f5d9e5';
          ctx.beginPath(); ctx.ellipse(x - r * 0.65, y - r - 3, r * 0.65, r * 0.3, 0.45, 0, Math.PI * 2); ctx.ellipse(x + r * 0.65, y - r - 3, r * 0.65, r * 0.3, -0.45, 0, Math.PI * 2); ctx.fill();
        }
      }

      photoHits.current = [];
      for (const { photo, p, radius: r, opacity, widthScale } of projectedPhotos) {
        const image = photoImages.current.get(photo.id);
        if (!image) continue;
        const x = 0, y = 0;
        ctx.save(); ctx.globalAlpha = opacity;
        ctx.translate(p[0], p[1]); ctx.scale(widthScale, 1);
        ctx.strokeStyle = '#ead6b1'; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(x, y - r - 12); ctx.lineTo(x, y - r); ctx.stroke();
        ctx.shadowColor = '#00000055'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
        const frameGradient = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
        frameGradient.addColorStop(0, '#fff8e8'); frameGradient.addColorStop(0.45, '#ead2a3'); frameGradient.addColorStop(1, '#b69c76');
        ctx.fillStyle = frameGradient; ctx.beginPath(); ctx.arc(x, y, r + 2.8, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
        ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(image, x - r, y - r, r * 2, r * 2); ctx.restore();
        ctx.strokeStyle = '#fff9ecb0'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(x, y, r - 0.5, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = options.palette === 'rose' ? '#f2d2e1' : options.palette === 'mint' ? '#e3f1df' : '#e5eafa';
        ctx.beginPath(); ctx.ellipse(x - 4.5, y - r - 3, 5.5, 2.8, 0.4, 0, Math.PI * 2); ctx.ellipse(x + 4.5, y - r - 3, 5.5, 2.8, -0.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#f6e5ba'; ctx.beginPath(); ctx.arc(x, y - r - 3, 1.8, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        if (opacity > 0.5) photoHits.current.push({ id: photo.id, x: p[0], y: p[1], radiusX: r * widthScale, radiusY: r });
      }

      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < motes.length; i++) {
        const mote = motes[i]!;
        const radius = (2.65 - mote.y) / 5.5 * 1.95;
        if (Math.abs(mote.x) > radius && i % 3 !== 0) continue;
        const p = project([mote.x, mote.y, mote.z]);
        const pulse = reduceMotion ? 0.6 : Math.max(0, Math.sin(elapsed * 0.8 + mote.phase)) ** 6;
        glow(p[0], p[1], (i % 7 === 0 ? 23 : 12) * p[2], pulse * 0.65 * progress);
        if (pulse > 0.75 && i % 4 === 0) {
          ctx.globalAlpha = pulse * 0.5 * progress; ctx.strokeStyle = '#fff1cf'; ctx.lineWidth = 0.6;
          ctx.beginPath(); ctx.moveTo(p[0] - 3.5, p[1]); ctx.lineTo(p[0] + 3.5, p[1]); ctx.moveTo(p[0], p[1] - 3.5); ctx.lineTo(p[0], p[1] + 3.5); ctx.stroke();
        }
      }

      // A faceted, luminous golden star and restrained photographic flare.
      const star = project([0, 2.95, 0]);
      const starSize = Math.max(10, scale * 0.22);
      glow(star[0], star[1], starSize * 11, 0.33 * progress, sprites.gold);
      ctx.globalCompositeOperation = 'source-over';
      const vertices: [number, number][] = [];
      for (let i = 0; i < 10; i++) {
        const r = starSize * (i % 2 === 0 ? 1 : 0.45), a = i / 5 * Math.PI - Math.PI / 2;
        vertices.push([star[0] + Math.cos(a) * r, star[1] + Math.sin(a) * r]);
      }
      ctx.globalAlpha = progress;
      for (let i = 0; i < 10; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#fff4c8' : '#e5be68';
        ctx.beginPath(); ctx.moveTo(star[0], star[1]); ctx.lineTo(...vertices[i]!); ctx.lineTo(...vertices[(i + 1) % 10]!); ctx.closePath(); ctx.fill();
      }
      const flare = ctx.createLinearGradient(cx - scale * 1.45, 0, cx + scale * 1.45, 0);
      flare.addColorStop(0, '#e7d29900'); flare.addColorStop(0.49, '#fff2bba0'); flare.addColorStop(0.5, '#fffce8'); flare.addColorStop(0.51, '#fff2bba0'); flare.addColorStop(1, '#e7d29900');
      ctx.globalAlpha = progress * 0.45; ctx.fillStyle = flare; ctx.fillRect(cx - scale * 1.45, star[1], scale * 2.9, 0.65);

      // Snowbank and a small arrangement of ribbon-wrapped gift boxes.
      ctx.globalAlpha = progress;
      const gifts = [
        [-1.6, 0.06, 0.34, 0.38, 0], [-1.18, 0.18, 0.25, 0.28, 1], [-0.62, 0.30, 0.37, 0.25, 1],
        [0.24, 0.32, 0.26, 0.24, 0], [0.88, 0.05, 0.34, 0.37, 0], [1.32, 0.19, 0.25, 0.23, 1], [0.82, -0.02, 0.22, 0.2, 1],
      ];
      for (const gift of gifts) {
        const [gx, gy, gw, gh, light] = gift as [number, number, number, number, number];
        const x = cx + gx * scale, y = groundY + gy * scale * 0.4, w = gw * scale, h = gh * scale, d = w * 0.32;
        ctx.fillStyle = '#00000030'; ctx.beginPath(); ctx.ellipse(x + w * 0.2, y + 3, w * 0.9, h * 0.17, 0, 0, Math.PI * 2); ctx.fill();
        const romantic = options.palette === 'rose';
        const giftColors = theme.gifts;
        const front = ctx.createLinearGradient(x, y - h, x + w, y); front.addColorStop(0, light ? '#f5eced' : giftColors?.[0] ?? (romantic ? '#d6aec6' : '#29415f')); front.addColorStop(1, light ? '#bbb7c7' : giftColors?.[1] ?? (romantic ? '#8d698f' : '#102039'));
        ctx.fillStyle = front; ctx.fillRect(x - w / 2, y - h, w, h);
        ctx.fillStyle = light ? '#a4a5bc' : giftColors?.[2] ?? (romantic ? '#816482' : '#102034'); ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2 + d, y - d * 0.6); ctx.lineTo(x + w / 2 + d, y - h - d * 0.6); ctx.lineTo(x + w / 2, y - h); ctx.closePath(); ctx.fill();
        ctx.fillStyle = light ? '#fff8f3' : giftColors?.[3] ?? (romantic ? '#eac8db' : '#3a536f'); ctx.beginPath(); ctx.moveTo(x - w / 2, y - h); ctx.lineTo(x - w / 2 + d, y - h - d * 0.6); ctx.lineTo(x + w / 2 + d, y - h - d * 0.6); ctx.lineTo(x + w / 2, y - h); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#d6bf87'; ctx.fillRect(x - w * 0.07, y - h, w * 0.14, h);
        ctx.strokeStyle = '#e6d6a7'; ctx.lineWidth = Math.max(1, w * 0.045);
        ctx.beginPath(); ctx.moveTo(x, y - h); ctx.lineTo(x + d, y - h - d * 0.6); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(x - w * 0.1 + d / 2, y - h - d * 0.4 - w * 0.07, w * 0.15, w * 0.055, 0.4, 0, Math.PI * 2); ctx.ellipse(x + w * 0.1 + d / 2, y - h - d * 0.4 - w * 0.07, w * 0.15, w * 0.055, -0.4, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    };
    resize(); frame = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(frame); observer.disconnect(); motionQuery.removeEventListener('change', changeMotion);
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move); canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up); canvas.removeEventListener('lostpointercapture', up);
      canvas.removeEventListener('wheel', wheel); canvas.removeEventListener('keydown', keyboard);
    };
  }, []);
  return unavailable ? <p className="canvas-error">当前浏览器无法显示画布，请使用新版 Edge 或 Chrome。</p> : <canvas ref={canvasRef} className="tree-canvas" tabIndex={0} aria-label="霜雪圣诞树。拖动或左右方向键旋转，滚轮或上下方向键缩放。" />;
}
