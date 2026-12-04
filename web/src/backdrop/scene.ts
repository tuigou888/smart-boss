import * as THREE from 'three';
import * as S from './shaders';

export type BackdropColors = {
  vivid: THREE.Color;
  vivid2: THREE.Color;
  vivid3: THREE.Color;
  dark: boolean;
};

export type Tier = 'desktop' | 'mobile' | 'low';

export type BackdropScene = {
  update: (t: number, px: number, py: number) => void;
  setColors: (c: BackdropColors) => void;
  resize: (w: number, h: number, dpr: number) => void;
  dispose: () => void;
  tier: Tier;
};

const FOV = 55;

// 软件光栅化（远程桌面 / 无 GPU）下 WebGL 每帧都要走 CPU，必须降档
function isSoftwareRenderer(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|software|basic render/i.test(name);
  } catch {
    return true;
  }
}


// 走线用本地 2D 坐标描述，再映射到左右两侧的 3D 平面
const TRACES: number[][][] = [
  [[-10, 96], [132, 96], [196, 160], [196, 392], [252, 448], [430, 448]],
  [[-10, 232], [84, 232], [148, 296], [148, 588], [208, 648], [360, 648]],
  [[-10, 404], [52, 404], [112, 464], [112, 760]],
  [[96, -10], [96, 64], [152, 120], [360, 120]],
  [[-10, 560], [28, 560], [84, 616], [84, 900]],
];

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type Tracked = { m: THREE.ShaderMaterial; dark: number; light: number; tone: 0 | 1 | 2 };

export function createBackdrop(canvas: HTMLCanvasElement, requested: 'desktop' | 'mobile'): BackdropScene {
  const tier: Tier = requested === 'mobile' ? 'mobile' : isSoftwareRenderer() ? 'low' : 'desktop';
  THREE.ColorManagement.enabled = false;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: tier === 'desktop',
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 500);
  const rand = lcg(20771);

  const tracked: Tracked[] = [];
  const timed: THREE.ShaderMaterial[] = [];
  const disposables: { dispose: () => void }[] = [];

  const make = (
    vert: string,
    frag: string,
    dark: number,
    light: number,
    tone: 0 | 1 | 2 = 0,
  ): THREE.ShaderMaterial => {
    const m = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: dark },
        uScale: { value: 800 },
        uColor: { value: new THREE.Color() },
        uColor2: { value: new THREE.Color() },
        uVivid: { value: new THREE.Color() },
        uVivid2: { value: new THREE.Color() },
        uVivid3: { value: new THREE.Color() },
      },
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    tracked.push({ m, dark, light, tone });
    timed.push(m);
    disposables.push(m);
    return m;
  };

  const track = <T extends { dispose: () => void }>(o: T): T => {
    disposables.push(o);
    return o;
  };

  // ── 粒子星空 ──
  const starCount = tier === 'desktop' ? 1500 : tier === 'mobile' ? 400 : 600;
  const starGeo = track(new THREE.BufferGeometry());
  {
    const pos = new Float32Array(starCount * 3);
    const size = new Float32Array(starCount);
    const phase = new Float32Array(starCount);
    const speed = new Float32Array(starCount);
    for (let i = 0; i < starCount; i++) {
      pos[i * 3] = (rand() - 0.5) * 140;
      pos[i * 3 + 1] = (rand() - 0.5) * 70;
      pos[i * 3 + 2] = -14 - rand() * 76;
      size[i] = 0.5 + rand() * 1.1;
      phase[i] = rand() * 6.283;
      speed[i] = 0.15 + rand() * 0.75;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    starGeo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    starGeo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    starGeo.setAttribute('aSpeed', new THREE.BufferAttribute(speed, 1));
  }
  const starMat = make(S.starVert, S.starFrag, 0.85, 0.3, 0);
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  scene.add(stars);

  // ── 极光幕 ──
  const auroraMat = make(S.uvVert, S.auroraFrag, 0.3, 0.16);
  const aurora = new THREE.Mesh(track(new THREE.PlaneGeometry(300, 170)), auroraMat);
  aurora.position.set(0, 0, -150);
  scene.add(aurora);

  // ── 透视网格地面 ──
  const floorMat = make(S.floorVert, S.floorFrag, 0.42, 0.2, 0);
  const floor = new THREE.Mesh(track(new THREE.PlaneGeometry(340, 190)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -11, -95);
  scene.add(floor);

  // ── 核心：线框球 + 轨道环 + 冲击波 + 切片发光体 ──
  const core = new THREE.Group();
  core.position.set(0, -4, -30);
  scene.add(core);

  const glowMat = make(S.uvVert, S.coreFrag, 0.6, 0.22);
  core.add(new THREE.Mesh(track(new THREE.CircleGeometry(6.5, 64)), glowMat));

  const haloMat = make(S.uvVert, S.haloFrag, 0.22, 0.1, 1);
  core.add(new THREE.Mesh(track(new THREE.CircleGeometry(13, 64)), haloMat));

  const wireMat = make(S.flatVert, S.flatFrag, 0.42, 0.2, 0);
  const wire = new THREE.LineSegments(track(new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(4.2, 1))), wireMat);
  core.add(wire);

  const rings: THREE.Mesh[] = [];
  const ringSpec: [number, number, 0 | 1 | 2][] = [
    [5.6, 0.5, 0],
    [6.5, -0.35, 1],
    [7.4, 0.9, 2],
  ];
  for (const [r, tilt, tone] of ringSpec) {
    const m = make(S.flatVert, S.flatFrag, 0.55, 0.24, tone);
    const ring = new THREE.Mesh(track(new THREE.TorusGeometry(r, 0.035, 6, 128)), m);
    ring.rotation.x = Math.PI / 2 + tilt;
    rings.push(ring);
    core.add(ring);
  }

  const shocks: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; offset: number }[] = [];
  for (const offset of [0, 2.2]) {
    const mat = make(S.flatVert, S.flatFrag, 0.9, 0.35, offset === 0 ? 0 : 1);
    const mesh = new THREE.Mesh(track(new THREE.RingGeometry(0.965, 1, 128)), mat);
    shocks.push({ mesh, mat, offset });
    core.add(mesh);
  }

  // ── 电路走线 ──
  if (tier !== 'mobile') {
    for (const side of [-1, 1]) {
      const pos: number[] = [];
      const dist: number[] = [];
      const len: number[] = [];
      const seed: number[] = [];
      const nodePos: number[] = [];
      TRACES.forEach((pts, ti) => {
        const toWorld = (x: number, y: number): [number, number, number] => [
          side * (23 - (x / 460) * 15),
          13 - (y / 900) * 26,
          -24,
        ];
        let acc = 0;
        const total = pts.slice(1).reduce((sum, p, i) => {
          const q = pts[i];
          return sum + Math.hypot(p[0] - q[0], p[1] - q[1]);
        }, 0);
        const s = 0.13 + ti * 0.17;
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
          pos.push(...toWorld(a[0], a[1]), ...toWorld(b[0], b[1]));
          dist.push(acc, acc + seg);
          len.push(total, total);
          seed.push(s, s);
          acc += seg;
        }
        const end = pts[pts.length - 1];
        nodePos.push(...toWorld(end[0], end[1]));
      });

      const geo = track(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('aDist', new THREE.Float32BufferAttribute(dist, 1));
      geo.setAttribute('aLen', new THREE.Float32BufferAttribute(len, 1));
      geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
      scene.add(new THREE.LineSegments(geo, make(S.circuitVert, S.circuitFrag, 0.7, 0.3, 0)));

      const n = nodePos.length / 3;
      const nodeGeo = track(new THREE.BufferGeometry());
      nodeGeo.setAttribute('position', new THREE.Float32BufferAttribute(nodePos, 3));
      nodeGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(new Float32Array(n).fill(2.4), 1));
      nodeGeo.setAttribute('aPhase', new THREE.Float32BufferAttribute(new Float32Array(n).map(() => rand() * 6.283), 1));
      nodeGeo.setAttribute('aSpeed', new THREE.Float32BufferAttribute(new Float32Array(n).fill(0), 1));
      const nodeMat = make(S.starVert, S.starFrag, 0.9, 0.4, 0);
      const nodes = new THREE.Points(nodeGeo, nodeMat);
      nodes.frustumCulled = false;
      scene.add(nodes);
    }

    // ── 数据流 ──
    const streaks = 16;
    const sp: number[] = [];
    const ss: number[] = [];
    const se: number[] = [];
    for (let i = 0; i < streaks; i++) {
      const x = (rand() - 0.5) * 62;
      const y = (rand() - 0.5) * 36;
      const z = -16 - rand() * 14;
      const s = rand();
      sp.push(x, y, z, x, y, z);
      ss.push(s, s);
      se.push(0, 1);
    }
    const sGeo = track(new THREE.BufferGeometry());
    sGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    sGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(ss, 1));
    sGeo.setAttribute('aEnd', new THREE.Float32BufferAttribute(se, 1));
    const streams = new THREE.LineSegments(sGeo, make(S.streamVert, S.streamFrag, 0.55, 0.22, 1));
    streams.frustumCulled = false;
    scene.add(streams);
  }

  // ── 雷达扫描（软件渲染下是整屏级开销，只在真 GPU 上开） ──
  if (tier === 'desktop') {
    const radar = new THREE.Mesh(track(new THREE.CircleGeometry(9, 64)), make(S.uvVert, S.radarFrag, 0.6, 0.26, 0));
    radar.position.set(22, 12, -30);
    scene.add(radar);
  }

  let shockGain = 1;

  const setColors = (c: BackdropColors) => {
    const cols = [c.vivid, c.vivid2, c.vivid3];
    for (const t of tracked) {
      const u = t.m.uniforms;
      if (u.uColor) u.uColor.value = cols[t.tone];
      if (u.uColor2) u.uColor2.value = cols[(t.tone + 1) % 3];
      if (u.uVivid) u.uVivid.value = c.vivid;
      if (u.uVivid2) u.uVivid2.value = c.vivid2;
      if (u.uVivid3) u.uVivid3.value = c.vivid3;
      u.uOpacity.value = c.dark ? t.dark : t.light;
      const blend = c.dark ? THREE.AdditiveBlending : THREE.NormalBlending;
      if (t.m.blending !== blend) {
        t.m.blending = blend;
        t.m.needsUpdate = true;
      }
    }
    shockGain = c.dark ? 1 : 0.4;
  };

  const resize = (w: number, h: number, dpr: number) => {
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    const aspect = w / h;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    // 竖屏下水平视野很窄，核心球按比例缩小，避免被裁切
    core.scale.setScalar(aspect < 1.2 ? Math.max(0.45, aspect / 1.2) : 1);
    const scale = (h * dpr) / (2 * Math.tan((FOV * Math.PI) / 360));
    for (const m of timed) if (m.uniforms.uScale) m.uniforms.uScale.value = scale;
  };

  const update = (t: number, px: number, py: number) => {
    for (const m of timed) m.uniforms.uTime.value = t;
    camera.position.set(px * 2.6, py * 1.6, 0);
    camera.rotation.set(py * 0.03, -px * 0.05, 0);

    wire.rotation.set(t * 0.07, t * 0.12, 0);
    rings[0].rotation.z = t * 0.26;
    rings[1].rotation.z = -t * 0.39;
    rings[2].rotation.z = t * 0.16;

    for (const s of shocks) {
      const k = ((t + s.offset) % 4.4) / 4.4;
      s.mesh.scale.setScalar(0.42 + k * 2.1);
      s.mat.uniforms.uOpacity.value = (1 - k) * 0.9 * shockGain;
    }

    renderer.render(scene, camera);
  };

  const dispose = () => {
    for (const d of disposables) d.dispose();
    renderer.dispose();
  };

  return { update, setColors, resize, dispose, tier };
}
