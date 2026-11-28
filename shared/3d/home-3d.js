import * as T from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { OrbitControls } from './vendor/OrbitControls.js';
const VOID = 0x060605, BONE = 0xf3ede1, GOLD = 0xf0c95a;
const deg = Math.PI / 180;
export async function openScene(el, opt) {
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.localClippingEnabled = true;
  renderer.setClearColor(VOID, 1);
  el.appendChild(renderer.domElement);
  const labels = document.createElement('div'); labels.className = 'labels3d'; el.appendChild(labels);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(55, 1, 0.02, 500);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.screenSpacePanning = true;
  controls.maxPolarAngle = Math.PI * 0.98;
  scene.add(new T.HemisphereLight(0xffffff, 0x2a261f, 1.1));
  const sun = new T.DirectionalLight(0xffffff, 1.2); sun.position.set(4, 8, 3); scene.add(sun);
  const cut = new T.Plane(new T.Vector3(0, -1, 0), 1e6);
  let mode = opt.mode === 'source' ? 'source' : 'real', ceilingCut = true;
  let lit = new Set();
  const meshes = [];
  const content = new T.Group(); scene.add(content);
  const grid = new T.GridHelper(40, 40, 0x3a3326, 0x1d1a15); grid.material.transparent = true; grid.material.opacity = 0.55; scene.add(grid);
  const floor = new T.Mesh(new T.PlaneGeometry(400, 400), new T.MeshBasicMaterial({ visible: false })); floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const gltfs = new Map();
  async function model(file) {
    if (!gltfs.has(file)) {
      gltfs.set(file, (async () => {
        const data = await opt.scanData(file);
        if (!data) throw new Error('This scan is not on this device yet. Sync, then open it again.');
        const buf = data instanceof ArrayBuffer ? data : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
        return (await new GLTFLoader().parseAsync(buf, '')).scene;
      })());
    }
    return (await gltfs.get(file)).clone(true);
  }
  function dress(obj, owner) {
    obj.traverse((m) => {
      if (!m.isMesh) return;
      const src = Array.isArray(m.material) ? m.material[0] : m.material;
      const real = src.isMeshBasicMaterial && src.userData.home ? src : new T.MeshBasicMaterial({ map: src.map || null, color: src.map ? 0xffffff : (src.color || new T.Color(0x9c9079)), side: m.userData.side != null ? m.userData.side : T.DoubleSide, clippingPlanes: [cut], vertexColors: !!m.geometry.attributes.color && !src.map });
      const source = new T.MeshBasicMaterial({ color: 0x121110, side: m.userData.side != null ? m.userData.side : T.DoubleSide, clippingPlanes: [cut], polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      const e = { mesh: m, owner: owner.toLowerCase(), real, source, edges: null };
      meshes.push(e);
      m.userData.owner = owner;
      m.material = mode === 'source' ? source : real;
    });
    paint();
  }
  function edgesFor(e) {
    if (!e.edges) {
      e.edges = new T.LineSegments(new T.EdgesGeometry(e.mesh.geometry, 24), new T.LineBasicMaterial({ color: BONE, transparent: true, opacity: 0.55, clippingPlanes: [cut] }));
      e.edges.raycast = () => {};
      e.mesh.add(e.edges);
    }
    return e.edges;
  }
  function paint() {
    for (const e of meshes) {
      const on = lit.has(e.owner);
      e.mesh.material = mode === 'source' ? e.source : e.real;
      if (mode === 'source' || on) {
        const ed = edgesFor(e); ed.visible = true;
        ed.material.color.setHex(on ? GOLD : BONE); ed.material.opacity = on ? 0.95 : 0.55;
      } else if (e.edges) e.edges.visible = false;
    }
    for (const [k, n] of nodes) if (n.pin) n.pin.traverse((o) => { if (o.material) o.material.color.setHex(lit.has(k) ? GOLD : BONE); });
    grid.material.opacity = mode === 'source' ? 0.8 : 0.55;
  }
  async function texOf(file) {
    if (!file || !opt.photoUrl) return null;
    try { const url = await opt.photoUrl(file); if (!url) return null; const t = await new T.TextureLoader().loadAsync(url); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; return t; }
    catch (e) { return null; }
  }
  async function builtRoom(spec) {
    const [w, d, h] = spec.built, g = new T.Group();
    const ft = await texOf(spec.floorPhoto), wt = await texOf(spec.wallsPhoto);
    const surface = (gw, gh, tex, colour) => {
      let map = null; if (tex) { map = tex.clone(); map.needsUpdate = true; map.repeat.set(gw, gh); }
      return new T.Mesh(new T.PlaneGeometry(gw, gh), new T.MeshBasicMaterial({ map, color: map ? 0xffffff : colour }));
    };
    const fl = surface(w, d, ft, 0x8a6a4a); fl.rotation.x = -Math.PI / 2; g.add(fl);
    const walls = [[w, 0, -d / 2, 0], [w, 0, d / 2, Math.PI], [d, -w / 2, 0, Math.PI / 2], [d, w / 2, 0, -Math.PI / 2]];
    for (const [len, x, z, ry] of walls) { const m = surface(len, h, wt, 0xd9d4c8); m.position.set(x, h / 2, z); m.rotation.y = ry; m.userData.side = T.FrontSide; g.add(m); }
    return g;
  }
  function pin() {
    const g = new T.Group();
    const m = new T.MeshBasicMaterial({ color: BONE, depthTest: true });
    const stem = new T.Mesh(new T.CylinderGeometry(0.006, 0.006, 0.42, 6), m); stem.position.y = 0.21; g.add(stem);
    const bead = new T.Mesh(new T.SphereGeometry(0.055, 16, 12), m.clone()); bead.position.y = 0.45; g.add(bead);
    const ring = new T.Mesh(new T.RingGeometry(0.07, 0.085, 32), new T.MeshBasicMaterial({ color: BONE, side: T.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.004; g.add(ring);
    return g;
  }
  const nodes = new Map();
  const rootGroup = new T.Group(); content.add(rootGroup);
  let rootName = '', rootScan = null, rootModel = null, rootKey = null;
  const groupOf = (name) => (String(name).toLowerCase() === rootName.toLowerCase() ? rootGroup : (nodes.get(String(name).toLowerCase()) || {}).group);
  async function setTree(tree) {
    for (const [, n] of nodes) { n.group.removeFromParent(); n.label.remove(); }
    nodes.clear();
    for (let i = meshes.length - 1; i >= 0; i--) if (meshes[i].owner !== rootName.toLowerCase()) meshes.splice(i, 1);
    if (!tree || !tree.root) return;
    const rootSig = JSON.stringify([tree.root.name, tree.root.scan || null, tree.root.built || null, tree.root.floorPhoto || null, tree.root.wallsPhoto || null]);
    if (rootKey !== rootSig) {
      if (rootModel) rootModel.removeFromParent();
      rootModel = null; meshes.length = 0;
      rootName = tree.root.name; rootScan = tree.root.scan || null; rootKey = rootSig;
      if (rootScan) { rootModel = await model(rootScan); dress(rootModel, rootName); rootGroup.add(rootModel); }
      else if (tree.root.built) { rootModel = await builtRoom(tree.root); dress(rootModel, rootName); rootGroup.add(rootModel); }
    }
    for (const pc of tree.root.pieces || []) {
      const g = new T.Group(); g.userData.thing = pc.id;
      g.position.set(pc.spot[0], pc.spot[1], pc.spot[2]); g.rotation.y = (pc.turn || 0) * deg;
      rootGroup.add(g);
      try { const m = await model(pc.scan); dress(m, pc.id); g.add(m); } catch (e) { const p = pin(); p.traverse((o) => { o.userData.owner = pc.id; }); g.add(p); }
      const label = document.createElement('span'); label.className = 'lb3 piece'; label.textContent = pc.of; labels.appendChild(label);
      nodes.set(pc.id, { name: pc.id, group: g, pin: null, label, parent: rootName, scan: true });
    }
    for (const n of tree.nodes) {
      const parent = groupOf(n.parent); if (!parent) continue;
      const g = new T.Group(); g.userData.thing = n.name;
      g.position.set(n.spot[0], n.spot[1], n.spot[2]); g.rotation.y = (n.turn || 0) * deg;
      parent.add(g);
      let p = null;
      if (n.scan) { try { const m = await model(n.scan); dress(m, n.name); g.add(m); } catch (e) { p = pin(); g.add(p); } }
      else { p = pin(); g.add(p); }
      if (p) p.traverse((o) => { o.userData.owner = n.name; });
      const label = document.createElement('span'); label.className = 'lb3' + (n.appliance ? ' app' : ''); label.textContent = n.name; labels.appendChild(label);
      nodes.set(n.name.toLowerCase(), { name: n.name, group: g, pin: p, label, parent: n.parent, scan: !!n.scan });
    }
    paint();
  }
  await setTree(opt.tree || null);
  const box = new T.Box3();
  function bounds() { box.setFromObject(content); if (box.isEmpty()) box.set(new T.Vector3(-2, 0, -2), new T.Vector3(2, 2.5, 2)); return box; }
  function setCut() { const b = bounds(); cut.constant = ceilingCut ? b.max.y - Math.min(0.35, (b.max.y - b.min.y) * 0.12) : 1e6; }
  let home = null;
  function frame() {
    const b = bounds(), c = b.getCenter(new T.Vector3()), s = b.getSize(new T.Vector3()), r = Math.max(s.x, s.z, 1.5);
    grid.position.y = b.min.y + 0.001; floor.position.y = b.min.y;
    controls.target.copy(c);
    camera.position.set(c.x + r * 0.55, b.max.y + r * 0.7, c.z + r * 0.85);
    camera.near = Math.max(0.01, r / 500); camera.far = r * 40; camera.updateProjectionMatrix();
    controls.update();
    home = { pos: camera.position.clone(), target: controls.target.clone() };
  }
  setCut(); frame();
  const ray = new T.Raycaster(), ndc = new T.Vector2();
  function hit(ev, withFloor) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const targets = withFloor ? content.children.concat([floor]) : content.children;
    const hits = ray.intersectObjects(targets, true).filter((h) => (h.object.isMesh) && (!ceilingCut || h.point.y <= cut.constant + 1e-6 || h.object === floor));
    return hits[0] || null;
  }
  let anim = null;
  function glide(pos, target, ms) {
    const p0 = camera.position.clone(), t0 = controls.target.clone(), start = performance.now();
    anim = (now) => {
      const k = Math.min(1, (now - start) / (ms || 600)), e = k * k * (3 - 2 * k);
      camera.position.lerpVectors(p0, pos, e); controls.target.lerpVectors(t0, target, e);
      if (k >= 1) anim = null;
    };
  }
  function walkTo(p) {
    const dir = camera.position.clone().sub(controls.target);
    const d = Math.min(dir.length(), 2.2);
    glide(p.clone().add(dir.setLength(d)), p.clone());
  }
  const ownerOf = (o) => { while (o) { if (o.userData && o.userData.owner) return o.userData.owner; o = o.parent; } return null; };
  let placing = null;
  let lastTap = 0, downAt = null, tapT = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!downAt || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 8 || performance.now() - downAt.t > 350) return;
    const now = performance.now();
    if (now - lastTap < 320) { clearTimeout(tapT); const h = hit(e, true); if (h) walkTo(h.point); lastTap = 0; return; }
    lastTap = now;
    const ev = { clientX: e.clientX, clientY: e.clientY };
    clearTimeout(tapT);
    tapT = setTimeout(() => {
      if (placing) {
        const h = hit(ev, true); if (!h) return;
        const pg = groupOf(placing.parent);
        if (!pg) return;
        const local = pg.worldToLocal(h.point.clone());
        const p = placing; placing = null; renderer.domElement.classList.remove('placing');
        if (p.scan) {
          model(p.scan).then((m) => {
            const b = new T.Box3().setFromObject(m), c = b.getCenter(new T.Vector3());
            const off = new T.Vector3(c.x, 0, c.z).applyAxisAngle(new T.Vector3(0, 1, 0), (p.turn || 0) * deg);
            p.done([local.x - off.x, local.y - b.min.y, local.z - off.z]);
          }).catch(() => p.done([local.x, local.y, local.z]));
        } else p.done([local.x, local.y, local.z]);
        return;
      }
      const h = hit(ev, false); const who = h ? ownerOf(h.object) : null;
      if (opt.onSelect) opt.onSelect(who && who.toLowerCase() !== rootName.toLowerCase() ? who : null);
    }, 330);
  });
  const v = new T.Vector3();
  function labelsNow() {
    const w = el.clientWidth, h = el.clientHeight;
    for (const [k, n] of nodes) {
      n.group.getWorldPosition(v); v.y += n.scan ? 0.15 : 0.6;
      v.project(camera);
      const show = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
      n.label.style.display = show ? '' : 'none';
      if (show) n.label.style.transform = 'translate(-50%,-100%) translate(' + Math.round((v.x + 1) / 2 * w) + 'px,' + Math.round((1 - v.y) / 2 * h) + 'px)';
      n.label.classList.toggle('lit', lit.has(k));
    }
  }
  function size() {
    const w = el.clientWidth || 300, h = el.clientHeight || 300;
    renderer.setSize(w, h, false); renderer.domElement.style.width = w + 'px'; renderer.domElement.style.height = h + 'px';
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(size); ro.observe(el); size();
  let running = true, raf = 0;
  const tick = (now) => {
    if (!running) return;
    raf = requestAnimationFrame(tick);
    if (document.visibilityState !== 'visible') return;
    if (anim) anim(now);
    controls.update();
    renderer.render(scene, camera);
    labelsNow();
    if (opt.onFrame) opt.onFrame(camera, renderer);
  };
  raf = requestAnimationFrame(tick);
  let top = null;
  return {
    THREE: T, scene, camera, controls, renderer, content,
    mode: () => mode,
    setMode(m) { mode = m === 'source' ? 'source' : 'real'; paint(); },
    setCeiling(on) { ceilingCut = !on; setCut(); },
    ceiling: () => !ceilingCut,
    topView(on) {
      if (on) {
        top = { pos: camera.position.clone(), target: controls.target.clone() };
        const b = bounds(), c = b.getCenter(new T.Vector3()), s = b.getSize(new T.Vector3());
        glide(new T.Vector3(c.x, b.max.y + Math.max(s.x, s.z, 2) * 1.25, c.z + 0.001), c);
      } else if (top) { glide(top.pos, top.target); top = null; }
    },
    reset() { top = null; if (home) glide(home.pos, home.target); },
    walkTo, frame, bounds, setCut,
    async setTree(tree) { await setTree(tree); setCut(); },
    highlight(names) { lit = new Set((names || []).map((n) => String(n).toLowerCase())); paint(); },
    lit: () => [...lit],
    place(name, parent, done, o) { placing = name ? { name, parent, done, scan: (o && o.scan) || null, turn: (o && o.turn) || 0 } : null; renderer.domElement.classList.toggle('placing', !!name); },
    placing: () => (placing ? placing.name : null),
    moveNode(name, spot, turn) { const n = nodes.get(String(name).toLowerCase()); if (!n) return false; if (spot) n.group.position.set(spot[0], spot[1], spot[2]); if (turn != null) n.group.rotation.y = turn * deg; return true; },
    focus(name) { const n = nodes.get(String(name).toLowerCase()); if (!n) return; const p = n.group.getWorldPosition(new T.Vector3()); walkTo(p); },
    shown: () => [...nodes.values()].map((n) => n.name),
    dispose() {
      running = false; cancelAnimationFrame(raf); clearTimeout(tapT); ro.disconnect(); controls.dispose();
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      for (const e of meshes) { e.real.dispose(); e.source.dispose(); }
      renderer.dispose(); renderer.domElement.remove(); labels.remove();
    },
  };
}
