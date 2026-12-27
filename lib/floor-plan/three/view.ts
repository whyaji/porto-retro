import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { planItem, planOpening } from "../editor/placement";
import { withGroups } from "../editor/hit";
import { snapBox } from "../editor/snap";
import { axisOf } from "../geometry/walls";
import { boxOf, clamp, distToPoly, inPoly, inRegion, isEmptyBox, nearestOnSeg, RAD, rotate, sub, type Pt } from "../geometry/vec";
import { buildingBox, landOf, floorBox, floorElevation, itemCorners, itemSize, itemsOf, openingsOf, roomFaces, wallPieces, wallsOf } from "../model/derive";
import { editableIds, endMargin, moveElements, patchElements } from "../model/ops";
import type { Face } from "../geometry/rooms";
import type { Floor, Settings } from "../model/schema";
import { currentFloor, useStudio } from "../store";
import { buildOptions, ModelBuilder } from "./builder";

export type CameraPreset = "iso-ne" | "iso-nw" | "iso-se" | "iso-sw" | "top" | "north" | "south" | "east" | "west";

const EYE = 1.62;
const BODY = 0.22;

const PRESETS: Record<CameraPreset, [number, number, number]> = {
  "iso-ne": [1, 0.95, -1], "iso-nw": [-1, 0.95, -1], "iso-se": [1, 0.95, 1], "iso-sw": [-1, 0.95, 1],
  top: [0, 1, 0.0001], north: [0, 0.16, -1], south: [0, 0.16, 1], east: [1, 0.16, 0], west: [-1, 0.16, 0],
};

/** Live 3D view. Draws only when something changed, to spare the battery. */
export class SceneView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private persp = new THREE.PerspectiveCamera(42, 1, 0.05, 400);
  private ortho = new THREE.OrthographicCamera(-10, 10, 10, -10, -200, 400);
  private camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = this.persp;
  private controls: OrbitControls;
  private builder: ModelBuilder;
  private sun = new THREE.DirectionalLight("#fff4e2", 3);
  private sky = new THREE.HemisphereLight("#dfeaf2", "#a9a294", 0.7);
  private lamps: THREE.PointLight[] = [];
  private ground: THREE.Mesh<THREE.CircleGeometry, THREE.MeshStandardMaterial>;
  private outlines = new THREE.Group();
  private outlineMaterial = new THREE.LineBasicMaterial({ color: "#e4570b", depthTest: false, transparent: true });
  private clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1000);
  private frame = 0;
  private walking = false;
  private keys = new Set<string>();
  private yaw = 0;
  private pitch = 0;
  private feet = 0;
  private lastTime = 0;
  private saved: { position: THREE.Vector3; target: THREE.Vector3 } | null = null;
  private press: { x: number; y: number; id: string | null; moved: boolean; button: number } | null = null;
  private drag: { ids: string[]; start: Pt; y: number; opening: boolean } | null = null;
  private cleanup: (() => void)[] = [];
  private dirtyModel = true;

  constructor(private host: HTMLElement, private tr: (s: string) => string, private onWalk: (on: boolean) => void) {
    const { settings } = useStudio.getState().project;
    this.renderer = new THREE.WebGLRenderer({ antialias: settings.display.quality3d !== "low", preserveDrawingBuffer: false });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none;outline:none";
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.setAttribute("aria-label", tr("3D view of the building"));
    host.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();

    this.builder = new ModelBuilder(settings.display.textures);
    this.scene.add(this.builder.root, this.sky, this.sun, this.sun.target, this.outlines);
    this.ground = new THREE.Mesh(new THREE.CircleGeometry(150, 64), new THREE.MeshStandardMaterial({ color: "#d4d8d2", roughness: 1 }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = -0.105;
    this.ground.receiveShadow = true;
    this.ground.userData.walkable = true;
    this.scene.add(this.ground);

    this.controls = new OrbitControls(this.persp, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.zoomToCursor = true;
    this.controls.minDistance = 0.6;
    this.controls.maxDistance = 140;
    this.controls.addEventListener("change", () => this.schedule());

    const el = this.renderer.domElement;
    const on = <T extends Event>(target: EventTarget, type: string, fn: (e: T) => void, options?: AddEventListenerOptions) => {
      target.addEventListener(type, fn as EventListener, options);
      this.cleanup.push(() => target.removeEventListener(type, fn as EventListener, options));
    };
    // Runs before the orbit controls, so dragging an object can hold them back
    on<PointerEvent>(el, "pointerdown", this.onDown, { capture: true });
    on<PointerEvent>(el, "pointermove", this.onMove);
    on<PointerEvent>(el, "pointerup", this.onUp);
    // Ahead of the app shortcuts, where W would start a wall
    on<KeyboardEvent>(window, "keydown", this.onKey, { capture: true });
    on<KeyboardEvent>(window, "keyup", (e) => this.keys.delete(e.code));
    on(window, "blur", () => this.keys.clear());
    on(document, "pointerlockchange", () => this.schedule());

    const resize = new ResizeObserver(() => this.resize());
    resize.observe(host);
    this.cleanup.push(() => resize.disconnect(), useStudio.subscribe((s, p) => {
      if (s.project !== p.project) this.dirtyModel = true;
      if (s.project !== p.project || s.selection !== p.selection || s.floorId !== p.floorId) this.schedule();
      if (s.project.id !== p.project.id) requestAnimationFrame(() => this.preset("iso-se"));
    }));
    this.resize();
    this.syncModel();
    this.preset("iso-se");
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    if (document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
    this.cleanup.forEach((fn) => fn());
    this.controls.dispose();
    this.clearOutlines();
    this.outlineMaterial.dispose();
    this.builder.dispose();
    this.ground.geometry.dispose();
    this.ground.material.dispose();
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.persp.aspect = w / h;
    this.persp.updateProjectionMatrix();
    this.fitOrtho();
    this.schedule();
  }

  private fitOrtho() {
    const { clientWidth: w, clientHeight: h } = this.host;
    const half = this.radius() * 1.05;
    const k = w / Math.max(1, h);
    const [hw, hh] = k > 1 ? [half * k, half] : [half, half / k];
    Object.assign(this.ortho, { left: -hw, right: hw, top: hh, bottom: -hh });
    this.ortho.updateProjectionMatrix();
  }

  /* ---------- Model and light ---------- */

  private syncModel() {
    this.dirtyModel = false;
    const { project } = useStudio.getState();
    const { display } = project.settings;
    this.builder.sync(project, buildOptions(project.settings));

    const ratio = { low: 1, medium: 1.5, high: 2 }[display.quality3d];
    this.renderer.setPixelRatio(Math.min(ratio, window.devicePixelRatio || 1));
    const shadows = display.shadows && display.sunHour > 5.5 && display.sunHour < 18.5;
    const mapSize = { low: 1024, medium: 2048, high: 4096 }[display.quality3d];
    if (this.renderer.shadowMap.enabled !== shadows) {
      this.renderer.shadowMap.enabled = shadows;
      this.scene.traverse((o) => {
        if (o instanceof THREE.Mesh) for (const m of [o.material].flat()) m.needsUpdate = true;
      });
    }
    this.sun.castShadow = shadows;
    if (this.sun.shadow.mapSize.x !== mapSize) {
      this.sun.shadow.mapSize.set(mapSize, mapSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.light(display);
  }

  /** Bounds of the walls of all shown floors, in metres. */
  private bounds() {
    const { project } = useStudio.getState();
    const b = new THREE.Box3();
    let z = 0;
    for (const f of project.floors) {
      let box = buildingBox(f);
      if (isEmptyBox(box)) box = floorBox(f);
      if (f.visible && !isEmptyBox(box)) {
        b.expandByPoint(new THREE.Vector3(box.x0 / 1000, z / 1000, box.y0 / 1000));
        b.expandByPoint(new THREE.Vector3(box.x1 / 1000, (z + f.ceilingHeight) / 1000, box.y1 / 1000));
      }
      z += f.height;
    }
    const land = landOf(project);
    if (land && !land.hidden && project.layers.find((l) => l.id === land.layerId)?.visible) {
      for (const p of land.pts) b.expandByPoint(new THREE.Vector3(p.x / 1000, 0, p.y / 1000));
    }
    if (b.isEmpty()) b.set(new THREE.Vector3(-3, 0, -3), new THREE.Vector3(3, 2.8, 3));
    return b;
  }
  private radius() {
    return Math.max(3, this.bounds().getSize(new THREE.Vector3()).length() / 2);
  }

  private light(display: Settings["display"]) {
    const { sunHour: h, sunPower } = display;
    const day = clamp(Math.sin(((h - 6) / 12) * Math.PI), 0, 1);
    const warm = 1 - clamp(day * 1.6, 0, 1);
    const centre = this.bounds().getCenter(new THREE.Vector3());
    const r = this.radius();
    const azimuth = ((h - 6) / 12) * Math.PI;
    // The sun rises in the east, wherever that is on the plan
    const flat = rotate({ x: Math.cos(azimuth), y: 0.55 }, useStudio.getState().project.settings.north);
    const dir = new THREE.Vector3(flat.x, Math.max(0.09, day * 1.25), flat.y).normalize();
    this.sun.position.copy(centre).addScaledVector(dir, r * 3 + 10);
    this.sun.target.position.copy(centre);
    this.sun.intensity = day > 0 ? (0.5 + day * 2.9) * sunPower : 0;
    this.sun.color.set("#fff6e8").lerp(new THREE.Color("#ff9d57"), warm);
    const cam = this.sun.shadow.camera;
    const reach = r * 1.6 + 2;
    Object.assign(cam, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.5, far: r * 6 + 30 });
    cam.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 3;

    this.sky.intensity = 0.1 + day * 0.65;
    this.scene.environmentIntensity = 0.1 + day * 0.42;
    const sky = new THREE.Color("#141c28").lerp(new THREE.Color("#dfe8ec"), clamp(day * 1.7, 0, 1));
    if (day > 0 && warm > 0) sky.lerp(new THREE.Color("#f0c39a"), warm * 0.55);
    this.scene.background = sky;
    this.scene.fog = new THREE.Fog(sky, 45, 150);
    this.ground.material.color.set("#232b2c").lerp(new THREE.Color("#cfd5cd"), clamp(day * 1.7, 0, 1));

    const spots = display.lights ? this.builder.lamps(display.quality3d === "high" ? 16 : 8) : [];
    while (this.lamps.length > spots.length) this.scene.remove(this.lamps.pop()!);
    spots.forEach((p, i) => {
      if (!this.lamps[i]) {
        this.lamps[i] = new THREE.PointLight("#ffd9a3", 1, 9, 1.8);
        this.scene.add(this.lamps[i]);
      }
      this.lamps[i].position.copy(p);
      this.lamps[i].intensity = 9 - day * 5;
    });
  }

  private clearOutlines() {
    this.outlines.traverse((o) => {
      if (o instanceof THREE.LineSegments) o.geometry.dispose();
    });
    this.outlines.clear();
  }

  private paintSelection() {
    this.clearOutlines();
    const { selection } = useStudio.getState();
    if (!selection.length || this.walking) return;
    const wanted = new Set(selection);
    const boxes = new Map<string, THREE.Box3>();
    this.builder.root.updateMatrixWorld(true);
    this.builder.root.traverse((o) => {
      const id: string | undefined = o.userData.id;
      if (id && wanted.has(id) && o instanceof THREE.Mesh && this.isShown(o)) {
        const box = new THREE.Box3().setFromObject(o);
        boxes.set(id, boxes.get(id)?.union(box) ?? box);
      }
    });
    for (const box of boxes.values()) {
      const size = box.getSize(new THREE.Vector3()).addScalar(0.02);
      const cube = new THREE.BoxGeometry(size.x, size.y, size.z);
      const line = new THREE.LineSegments(new THREE.EdgesGeometry(cube), this.outlineMaterial);
      cube.dispose();
      line.position.copy(box.getCenter(new THREE.Vector3()));
      line.renderOrder = 10;
      this.outlines.add(line);
    }
  }

  /** Hides outer walls that stand between the camera and the rooms. */
  private cutaway() {
    const { display } = useStudio.getState().project.settings;
    const active = display.walls === "cutaway" && !this.walking;
    const eye = new THREE.Vector3();
    this.camera.getWorldPosition(eye);
    const forward = this.camera.getWorldDirection(new THREE.Vector3());
    this.builder.root.traverse((o) => {
      const { outside, at, roof } = o.userData;
      if (roof) o.visible = !active;
      if (!outside) return;
      const facing = this.camera === this.ortho
        ? -(outside.x * forward.x + outside.z * forward.z)
        : outside.x * (eye.x - at.x / 1000) + outside.z * (eye.z - at.z / 1000);
      o.visible = !active || facing <= 0.05 || forward.y < -0.97;
    });
  }

  /* ---------- Loop ---------- */

  private schedule = () => {
    if (!this.frame) this.frame = requestAnimationFrame(this.paint);
  };

  private paint = (time: number) => {
    this.frame = 0;
    if (this.dirtyModel) this.syncModel();
    if (this.walking) this.step(Math.min(0.05, (time - this.lastTime) / 1000 || 0));
    // Update may fire "change", which schedules the next damped frame
    else this.controls.update();
    this.lastTime = time;
    this.cutaway();
    this.paintSelection();
    this.renderer.render(this.scene, this.camera);
    if (this.walking) this.schedule();
  };

  /* ---------- Camera ---------- */

  /** Views named after the compass show the side of the building that is nearest to it. */
  preset(name: CameraPreset, north = 0) {
    if (this.walking) this.walk(false);
    const b = this.bounds();
    const centre = b.getCenter(new THREE.Vector3());
    const [px, py, pz] = PRESETS[name];
    const flat = rotate({ x: px, y: pz }, name === "top" ? 0 : Math.round(north / 90) * 90);
    const dir = new THREE.Vector3(flat.x, py, flat.y).normalize();
    const fov = Math.min(this.persp.fov, 2 * Math.atan(Math.tan((this.persp.fov * RAD) / 2) * this.persp.aspect) / RAD);
    const distance = (this.radius() / Math.sin((fov * RAD) / 2)) * 1.12;
    this.ortho.zoom = 1;
    this.fitOrtho();
    this.camera.position.copy(centre).addScaledVector(dir, distance);
    this.controls.target.copy(centre);
    this.controls.update();
    this.schedule();
  }

  setOrthographic(on: boolean) {
    const next = on ? this.ortho : this.persp;
    if (next === this.camera) return;
    next.position.copy(this.camera.position);
    this.camera = next;
    this.controls.object = next;
    this.fitOrtho();
    this.controls.update();
    this.schedule();
  }

  zoom(factor: number) {
    if (this.camera === this.ortho) {
      this.ortho.zoom = clamp(this.ortho.zoom * factor, 0.2, 20);
      this.ortho.updateProjectionMatrix();
    } else {
      const v = this.persp.position.clone().sub(this.controls.target);
      this.persp.position.copy(this.controls.target).addScaledVector(v, 1 / factor);
    }
    this.schedule();
  }

  /** Cuts the building at a height in millimetres. Null shows all of it. */
  setSection(height: number | null) {
    this.clip.constant = height === null ? 1000 : height / 1000;
    this.renderer.clippingPlanes = height === null ? [] : [this.clip];
    this.schedule();
  }

  get height() {
    const { floors } = useStudio.getState().project;
    return floors.reduce((s, f) => s + f.height, 0);
  }

  async image(): Promise<Blob | null> {
    this.clearOutlines();
    this.cutaway();
    this.renderer.render(this.scene, this.camera);
    // Read back in the same task, before the browser clears the buffer
    return new Promise((done) => this.renderer.domElement.toBlob(done, "image/png"));
  }

  /* ---------- Walking ---------- */

  walk(on: boolean) {
    if (on === this.walking) return;
    this.walking = on;
    this.controls.enabled = !on;
    this.keys.clear();
    if (on) {
      this.saved = { position: this.camera.position.clone(), target: this.controls.target.clone() };
      this.setOrthographic(false);
      const { project, floorId, roomId } = useStudio.getState();
      const floor = currentFloor();
      const rooms = roomFaces(floor);
      const room = rooms.find((r) => r.room.id === roomId) ?? [...rooms].sort((a, b) => b.face.area - a.face.area)[0];
      const box = floorBox(floor);
      const at = room ? this.standingSpot(floor, room.face) : isEmptyBox(box) ? { x: 0, y: 0 } : { x: (box.x0 + box.x1) / 2, y: box.y1 + 2500 };
      this.feet = floorElevation(project, floorId) / 1000;
      this.persp.fov = 68;
      this.persp.position.set(at.x / 1000, this.feet + EYE, at.y / 1000);
      // Face the middle of the room, or north from its centre
      const to = room ? sub(room.face.label, at) : { x: 0, y: -1 };
      this.yaw = Math.hypot(to.x, to.y) > 100 ? Math.atan2(-to.x, -to.y) : 0;
      this.pitch = 0;
      this.renderer.domElement.focus();
    } else {
      if (document.pointerLockElement) document.exitPointerLock();
      this.persp.fov = 42;
      if (this.saved) {
        this.persp.position.copy(this.saved.position);
        this.controls.target.copy(this.saved.target);
      }
    }
    this.persp.updateProjectionMatrix();
    this.onWalk(on);
    this.schedule();
  }

  /** The point of a room with the most free space around it. */
  private standingSpot(floor: Floor, { poly, holes, label }: Face): Pt {
    const box = boxOf(poly);
    const items = itemsOf(floor).filter((i) => i.z < 1700 && itemSize(i).h > 60 && !i.hidden).map(itemCorners);
    const steps = 14;
    let best = { p: label, room: -1 };
    for (let i = 1; i < steps; i++) for (let j = 1; j < steps; j++) {
      const p = { x: box.x0 + ((box.x1 - box.x0) * i) / steps, y: box.y0 + ((box.y1 - box.y0) * j) / steps };
      if (!inRegion(p, poly, holes)) continue;
      const room = Math.min(distToPoly(p, poly), ...items.map((c) => (inPoly(p, c) ? -1 : distToPoly(p, c))));
      if (room > best.room) best = { p, room };
    }
    return best.p;
  }

  /** Press or release a direction, for the on-screen buttons. */
  hold(code: string, down: boolean) {
    if (down) this.keys.add(code);
    else this.keys.delete(code);
  }

  private step(dt: number) {
    const k = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    const ahead = k("KeyW", "ArrowUp") - k("KeyS", "ArrowDown");
    const side = k("KeyD") - k("KeyA");
    this.yaw -= (k("ArrowRight", "KeyE") - k("ArrowLeft", "KeyQ")) * dt * 1.7;
    const speed = (k("ShiftLeft", "ShiftRight") ? 4.4 : 2.1) * dt;
    const p = this.persp.position;
    if (ahead || side) {
      const l = Math.hypot(ahead, side);
      const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)];
      const next = this.collide({
        x: (p.x + ((-s * ahead + c * side) / l) * speed) * 1000,
        y: (p.z + ((-c * ahead - s * side) / l) * speed) * 1000,
      });
      p.x = next.x / 1000;
      p.z = next.y / 1000;
    }
    // Follow the ground: steps up to half a metre, and stairs
    const ray = new THREE.Raycaster(new THREE.Vector3(p.x, this.feet + 0.55, p.z), new THREE.Vector3(0, -1, 0), 0, 30);
    const hit = ray.intersectObjects([this.builder.root, this.ground], true).find((x) => x.object.userData.walkable && this.isShown(x.object));
    if (hit) this.feet += (hit.point.y - this.feet) * Math.min(1, dt * 11);
    p.y += (this.feet + EYE - p.y) * Math.min(1, dt * 14);
    this.persp.rotation.set(this.pitch, this.yaw, 0, "YXZ");
  }

  /** Keeps the visitor out of walls. Doorways are open. */
  private collide(p: Pt): Pt {
    const { project } = useStudio.getState();
    let z = 0;
    let floor = project.floors[0];
    for (const f of project.floors) {
      if (this.feet * 1000 >= z - 400) floor = f;
      z += f.height;
    }
    const passable = new Set(openingsOf(floor).filter((o) => o.sill < 300 && o.height > 1700 && o.kind === "door").map((o) => o.id));
    const r = BODY * 1000;
    let out = p;
    for (const piece of wallPieces(wallsOf(floor), openingsOf(floor))) {
      if (piece.opening && passable.has(piece.opening.id)) continue;
      const { box, poly } = piece;
      if (out.x < box.x0 - r || out.x > box.x1 + r || out.y < box.y0 - r || out.y > box.y1 + r) continue;
      let best = { d: Infinity, p: out };
      for (let i = 0; i < poly.length; i++) {
        const near = nearestOnSeg(out, poly[i], poly[(i + 1) % poly.length]);
        if (near.d < best.d) best = near;
      }
      const inside = inPoly(out, poly);
      if (!inside && best.d >= r) continue;
      const away = sub(out, best.p);
      const l = Math.max(1, Math.hypot(away.x, away.y));
      const push = ((inside ? -1 : 1) * r) / l;
      out = { x: best.p.x + away.x * push, y: best.p.y + away.y * push };
    }
    return out;
  }

  private onKey = (e: KeyboardEvent) => {
    if (!this.walking) return;
    const target = e.target as HTMLElement;
    if (target.closest("input, textarea, select, dialog")) return;
    if (e.key === "Escape") this.walk(false);
    else if (/^(Key[WASDQE]|Arrow|Shift)/.test(e.code) && !e.ctrlKey && !e.metaKey) this.keys.add(e.code);
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  /* ---------- Picking and moving ---------- */

  private isShown(o: THREE.Object3D): boolean {
    for (let n: THREE.Object3D | null = o; n; n = n.parent) if (!n.visible) return false;
    return true;
  }

  private ray(e: PointerEvent) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const caster = new THREE.Raycaster();
    caster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    return caster;
  }

  /** What is under the cursor. Prefers objects on the open floor. */
  private hit(e: PointerEvent) {
    const top = this.renderer.clippingPlanes.length ? this.clip.constant : Infinity;
    return this.ray(e).intersectObject(this.builder.root, true)
      .find((h) => this.isShown(h.object) && !h.object.userData.ceiling && h.point.y <= top + 0.001);
  }

  /** Cursor position on a horizontal plane, in plan millimetres. */
  private onPlane(e: PointerEvent, y: number): Pt | null {
    const p = this.ray(e).ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
    return p ? { x: p.x * 1000, y: p.z * 1000 } : null;
  }

  private floorOf(o: THREE.Object3D): string | null {
    for (let n: THREE.Object3D | null = o; n; n = n.parent) if (n.userData.floorId) return n.userData.floorId;
    return null;
  }

  private onDown = (e: PointerEvent) => {
    this.renderer.domElement.focus();
    if (this.walking) {
      this.press = { x: e.clientX, y: e.clientY, id: null, moved: false, button: e.button };
      this.renderer.domElement.setPointerCapture(e.pointerId);
      e.stopImmediatePropagation();
      return;
    }
    const hit = this.hit(e);
    const id: string | null = hit?.object.userData.id ?? null;
    this.press = { x: e.clientX, y: e.clientY, id, moved: false, button: e.button };
    const s = useStudio.getState();
    if (e.button !== 0 || !hit || !id || s.tool !== "select" || !s.selection.includes(id)) return;

    // A selected object follows the pointer. Everything else orbits.
    const floor = currentFloor();
    const ids = editableIds(s.project, floor, s.selection);
    const el = floor.elements.find((x) => x.id === id);
    if (!ids.includes(id) || !el || (el.type !== "item" && el.type !== "opening")) return;
    const start = this.onPlane(e, hit.point.y);
    if (!start) return;
    e.stopImmediatePropagation();
    this.renderer.domElement.setPointerCapture(e.pointerId);
    s.startDrag();
    this.drag = { ids, start, y: hit.point.y, opening: el.type === "opening" };
  };

  private onMove = (e: PointerEvent) => {
    const p = this.press;
    if (this.walking) {
      const locked = document.pointerLockElement === this.renderer.domElement;
      if (!locked && !p) return;
      const [dx, dy] = locked ? [e.movementX, e.movementY] : [e.clientX - p!.x, e.clientY - p!.y];
      if (p && !locked) {
        if (Math.hypot(dx, dy) > 3) p.moved = true;
        p.x = e.clientX;
        p.y = e.clientY;
      }
      const k = locked ? 0.0022 : 0.005;
      this.yaw -= dx * k * (locked ? 1 : -1);
      this.pitch = clamp(this.pitch - dy * k * (locked ? 1 : -1), -1.35, 1.35);
      return;
    }
    if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 4) p.moved = true;
    if (this.drag) {
      this.moveSelection(e);
      return;
    }
    const s = useStudio.getState();
    if (!p) this.renderer.domElement.style.cursor = s.tool === "item" || s.tool === "opening" ? "copy" : this.hit(e)?.object.userData.id ? "pointer" : "grab";
  };

  private moveSelection(e: PointerEvent) {
    const d = this.drag!;
    const s = useStudio.getState();
    const floor = s.base?.floors.find((f) => f.id === s.floorId);
    const at = this.onPlane(e, d.y);
    if (!floor || !at) return;
    const delta = sub(at, d.start);
    if (d.opening && d.ids.length === 1) {
      const o = openingsOf(floor).find((x) => x.id === d.ids[0]);
      const wall = o && wallsOf(floor).find((w) => w.id === o.wallId);
      if (!o || !wall) return;
      const dir = axisOf(wall).at(o.t).d;
      const step = s.project.settings.snap.enabled ? 50 : 1;
      const margin = endMargin(o, wall) + o.width / 2;
      const t = clamp(Math.round((o.t + delta.x * dir.x + delta.y * dir.y) / step) * step, margin, axisOf(wall).length - margin);
      s.preview((f) => patchElements(f, [o.id], (x) => (x.type === "opening" ? { ...x, t } : x)));
      return;
    }
    const corners = floor.elements.flatMap((x) => (d.ids.includes(x.id) && x.type === "item" ? itemCorners(x) : []));
    const snapped = corners.length ? snapBox(corners, delta, { floor, settings: s.project.settings, reach: 90, skip: new Set(d.ids) }).delta : delta;
    s.preview((f) => moveElements(f, d.ids, snapped));
  }

  private onUp = (e: PointerEvent) => {
    const p = this.press;
    this.press = null;
    if (this.walking) {
      if (p && !p.moved && e.pointerType === "mouse" && !document.pointerLockElement) {
        // Some browsers refuse the lock. Dragging to look around still works.
        Promise.resolve(this.renderer.domElement.requestPointerLock()).catch(() => undefined);
      }
      return;
    }
    if (this.drag) {
      this.drag = null;
      useStudio.getState().endDrag();
      return;
    }
    const s = useStudio.getState();
    if ((s.tool === "item" || s.tool === "opening") && e.button === 0 && !p?.moved) {
      this.place(e);
      return;
    }
    if (!p || p.moved || p.button !== 0) return;
    const hit = this.hit(e);
    if (!hit) {
      s.select([]);
      return;
    }
    const floorId = this.floorOf(hit.object);
    if (floorId && floorId !== s.floorId) s.openFloor(floorId);
    const { id, roomId } = hit.object.userData;
    if (id) {
      const ids = withGroups(currentFloor(), [id]);
      s.select(e.shiftKey ? [...new Set([...s.selection, ...ids])] : ids);
    } else s.select([], roomId ?? null);
  };

  private place(e: PointerEvent) {
    const s = useStudio.getState();
    const floor = currentFloor();
    const base = floorElevation(s.project, s.floorId) / 1000;
    if (s.tool === "opening") {
      const hit = this.hit(e);
      const at = hit?.object.userData.id ? { x: hit.point.x * 1000, y: hit.point.z * 1000 } : this.onPlane(e, base);
      const plan = at && planOpening(s.project, floor, s.openingStyle, at, 250, "left");
      if (!plan) s.toast(this.tr("Point at a wall to place this"));
      else if (plan.problem) s.toast(this.tr(plan.problem), "error");
      else {
        s.edit((f) => ({ ...f, elements: [...f.elements, ...plan.openings] }));
        s.setTool("select");
        s.select(plan.openings.map((o) => o.id));
      }
      return;
    }
    const at = this.onPlane(e, base);
    if (!at || !s.placing) return;
    const { item } = planItem(s.project, floor, s.placing, at, 120, s.placingRot, s.furnitureStyle);
    s.edit((f) => ({ ...f, elements: [...f.elements, item] }));
    s.setTool("select", { placing: null, placingRot: 0 });
    s.select([item.id]);
  }
}

