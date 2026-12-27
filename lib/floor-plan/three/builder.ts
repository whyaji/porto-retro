import polygonClipping, { type MultiPolygon, type Polygon } from "polygon-clipping";
import * as THREE from "three";
import { makeCtx, type Slot } from "../catalog/kit";
import { shapeOf } from "../catalog/shapes";
import { faceOffsets, axisOf, openingFrame, type Piece } from "../geometry/walls";
import { along, arcPts, perp, RAD, signedArea, sub, unit, type Pt } from "../geometry/vec";
import { zoneType } from "../catalog/zones";
import { minus, polygonsOf, regionOf, inwardOf, type Region } from "../geometry/region";
import { itemCorners, itemSize, itemsOf, landOn, openingsOf, roomAt, roomFaces, roomGraph, wallPieces, wallsOf, zoneParts, zonesOf, type RoomFace } from "../model/derive";
import type { Finish, Floor, Item, Opening, Project, Settings, Wall, Zone } from "../model/schema";
import { FaceBuilder, mirrorParts, partsToGeometry } from "./geometry";
import { MaterialLibrary } from "./materials";
import { openingParts } from "./openings";

export interface BuildOptions {
  walls: Settings["display"]["walls"];
  textures: Settings["display"]["textures"];
  furniture: boolean;
  ceilings: boolean;
  lights: boolean;
}

export const buildOptions = (s: Settings): BuildOptions => ({
  walls: s.display.walls, textures: s.display.textures, furniture: s.display.furniture,
  ceilings: s.display.ceilings, lights: s.display.lights,
});

const LOW_WALL = 1050;
const SECTION = "#3a4642";
/** Heights of the land and what lies on it, just below the ground floor. */
const LAND = -80;
const ZONE = -58;
const ROAD_WIDTH = 5000;

interface FloorNode {
  group: THREE.Group;
  shell: THREE.Group;
  items: Map<string, { item: Item; object: THREE.Object3D }>;
  key: unknown[];
}

const toPoly = (pts: Pt[], holes: Pt[][] = []): Polygon => [pts, ...holes].map((l) => l.map((p): [number, number] => [p.x, p.y]));
const fromPoly = (mp: MultiPolygon) => mp.map((poly) => {
  const loops = poly.map((ring) => ring.slice(0, -1).map(([x, y]) => ({ x, y })));
  return { poly: loops[0], holes: loops.slice(1) };
});

/** Cuts openings, such as stairwells, out of a surface. */
function cutOut(poly: Pt[], holes: Pt[][], cuts: Pt[][]) {
  if (!cuts.length) return [{ poly, holes }];
  try {
    return fromPoly(polygonClipping.difference(toPoly(poly, holes), ...cuts.map((c) => toPoly(c))));
  } catch {
    // Degenerate input: a surface without the cut is better than no surface
    return [{ poly, holes }];
  }
}

function footprint(item: Item): Pt[] {
  if (item.params.kind === "spiral") {
    const { w, d } = itemSize(item);
    return arcPts(item, Math.min(w, d) / 2, 0, 350, 10);
  }
  return itemCorners(item);
}
const risesThrough = (floor: Floor) =>
  itemsOf(floor).filter((i) => (i.shape === "stair" || i.shape === "elevator") && !i.hidden && i.z + itemSize(i).h > floor.ceilingHeight).map(footprint);

/**
 * Turns the project into a three.js scene graph and keeps it in step. Only the
 * floors and objects that changed are rebuilt. It needs no renderer, so the
 * GLB export uses it too. Units inside `root` are millimetres, scaled to metres.
 */
export class ModelBuilder {
  readonly root = new THREE.Group();
  readonly library: MaterialLibrary;
  private floors = new Map<string, FloorNode>();
  private shapes = new Map<string, Map<Slot, THREE.BufferGeometry>>();

  constructor(textures: Settings["display"]["textures"]) {
    this.library = new MaterialLibrary(textures);
    this.root.scale.setScalar(0.001);
    this.root.name = "building";
  }

  dispose() {
    for (const id of [...this.floors.keys()]) this.dropFloor(id);
    this.shapes.forEach((m) => m.forEach((g) => g.dispose()));
    this.shapes.clear();
    this.library.dispose();
  }

  floorGroup(id: string) {
    return this.floors.get(id)?.group;
  }

  private dropFloor(id: string) {
    const node = this.floors.get(id);
    if (!node) return;
    this.root.remove(node.group);
    this.clearShell(node.shell);
    this.floors.delete(id);
  }

  /** Shell geometry belongs to one floor. Item geometry is shared, so it stays. */
  private clearShell(shell: THREE.Group) {
    shell.traverse((o) => {
      if (o instanceof THREE.Mesh && !o.userData.shared) o.geometry.dispose();
    });
    shell.clear();
  }

  sync(project: Project, o: BuildOptions, visible: (f: Floor) => boolean = (f) => f.visible) {
    if (this.library.setQuality(o.textures)) for (const id of [...this.floors.keys()]) this.dropFloor(id);
    const shown = new Set(project.layers.filter((l) => l.visible).map((l) => l.id));
    const alive = new Set(project.floors.map((f) => f.id));
    for (const id of [...this.floors.keys()]) if (!alive.has(id)) this.dropFloor(id);

    let elevation = 0;
    project.floors.forEach((floor, i) => {
      const below = project.floors[i - 1];
      const above = project.floors.slice(i + 1).some(visible);
      let node = this.floors.get(floor.id);
      if (!node) {
        node = { group: new THREE.Group(), shell: new THREE.Group(), items: new Map(), key: [] };
        node.group.add(node.shell);
        node.group.name = floor.name;
        node.group.userData.floorId = floor.id;
        this.root.add(node.group);
        this.floors.set(floor.id, node);
      }
      node.group.position.y = elevation;
      node.group.visible = visible(floor);
      elevation += floor.height;
      if (!node.group.visible) return;

      const wells = below ? risesThrough(below) : [];
      const key = [
        ...floor.elements.filter((e) => e.type === "wall" || e.type === "opening" || e.type === "zone" || e.type === "land" || (e.type === "item" && ["stair", "elevator", "skylight"].includes(e.shape))),
        ...floor.rooms, floor.height, floor.ceilingHeight, o.walls, o.ceilings, o.textures, above, i,
        ...project.layers.map((l) => l.visible), ...(below ? itemsOf(below).filter((x) => x.shape === "stair" || x.shape === "elevator") : []),
        below ? below.height - below.ceilingHeight : 0,
      ];
      if (key.length !== node.key.length || key.some((k, n) => k !== node!.key[n])) {
        node.key = key;
        this.clearShell(node.shell);
        const slab = below ? Math.max(100, below.height - below.ceilingHeight) : 100;
        this.buildSlabs(node.shell, floor, wells, slab, i === 0, o, above);
        this.buildSite(node.shell, floor, shown, i === 0);
        if (o.walls !== "hidden") this.buildWalls(node.shell, floor, shown, o);
      }
      this.syncItems(node, floor, shown, o);
    });
  }

  private mesh(faces: FaceBuilder, material: THREE.Material, data: Record<string, unknown> = {}) {
    const mesh = new THREE.Mesh(faces.build(), material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData = data;
    return mesh;
  }

  private buildSlabs(shell: THREE.Group, floor: Floor, wells: Pt[][], thickness: number, ground: boolean, o: BuildOptions, above: boolean) {
    const g = roomGraph(floor);
    const slab = new FaceBuilder();
    for (const c of g.contours) {
      const contour = signedArea(c) < 0 ? [...c].reverse() : c;
      for (const { poly, holes } of cutOut(contour, [], wells)) {
        slab.flat(poly, holes, 0, true);
        slab.flat(poly, holes, -thickness, false);
        for (const loop of [poly, ...holes]) {
          const outward = (loop === poly) === signedArea(loop) > 0 ? -1 : 1;
          loop.forEach((a, i) => {
            const b = loop[(i + 1) % loop.length];
            const n = perp({ x: b.x - a.x, y: b.y - a.y });
            slab.wall(a, b, -thickness, 0, { x: n.x * outward, y: n.y * outward });
          });
        }
      }
    }
    if (!slab.empty) shell.add(this.mesh(slab, this.library.plain(ground ? "#c9c6bf" : "#dedbd4", 0.9), { walkable: true }));

    const skylights = itemsOf(floor).filter((i) => i.shape === "skylight" && !i.hidden).map(footprint);
    const up = risesThrough(floor);
    for (const { room, face } of roomFaces(floor)) {
      const surface = new FaceBuilder();
      for (const r of cutOut(face.poly, face.holes, wells)) surface.flat(r.poly, r.holes, 4, true);
      const mesh = this.mesh(surface, this.library.finish(room.floor), { walkable: true, roomId: room.id });
      mesh.castShadow = false;
      shell.add(mesh);

      // Ceilings face down, so they never hide the rooms from above
      const ceiling = new FaceBuilder();
      const height = room.ceilingHeight ?? floor.ceilingHeight;
      for (const r of cutOut(face.poly, face.holes, [...up, ...skylights])) ceiling.flat(r.poly, r.holes, height - 2, false);
      const top = this.mesh(ceiling, this.library.finish(room.ceiling), { ceiling: true });
      top.castShadow = false;
      shell.add(top);
    }

    if (o.ceilings && !above && o.walls !== "low") {
      const roof = new FaceBuilder();
      const y = floor.ceilingHeight;
      for (const c of g.contours) {
        const contour = signedArea(c) < 0 ? [...c].reverse() : c;
        for (const { poly, holes } of cutOut(contour, [], skylights)) {
          roof.flat(poly, holes, y + 180, true);
          for (const loop of [poly, ...holes]) {
            const outward = (loop === poly) === signedArea(loop) > 0 ? -1 : 1;
            loop.forEach((a, i) => {
              const b = loop[(i + 1) % loop.length];
              const n = perp({ x: b.x - a.x, y: b.y - a.y });
              roof.wall(a, b, y, y + 180, { x: n.x * outward, y: n.y * outward });
            });
          }
        }
      }
      if (!roof.empty) shell.add(this.mesh(roof, this.library.plain("#8b908d", 0.95), { roof: true }));
    }
  }

  /** The land with its roads, and the outdoor areas on it. */
  private buildSite(shell: THREE.Group, floor: Floor, shown: Set<string>, ground: boolean) {
    const visible = (e: { hidden: boolean; layerId: string }) => !e.hidden && shown.has(e.layerId);
    const add = (faces: FaceBuilder, material: THREE.Material, data: Record<string, unknown>) => {
      if (faces.empty) return;
      const mesh = this.mesh(faces, material, { walkable: true, ...data });
      mesh.castShadow = false;
      shell.add(mesh);
    };
    const surface = (region: Region, y: number, down: number) => {
      const faces = new FaceBuilder();
      for (const { poly, holes } of polygonsOf(region)) {
        faces.flat(poly, holes, y, true);
        if (!ground) faces.flat(poly, holes, down, false);
        for (const loop of [poly, ...holes]) {
          const outward = (loop === poly) === signedArea(loop) > 0 ? -1 : 1;
          loop.forEach((a, i) => {
            const b = loop[(i + 1) % loop.length];
            const n = perp({ x: b.x - a.x, y: b.y - a.y });
            faces.wall(a, b, down, y, { x: n.x * outward, y: n.y * outward });
          });
        }
      }
      return faces;
    };

    const zones = zonesOf(floor).filter(visible);
    const parts = zoneParts(floor);
    for (const zone of zones) {
      const type = zoneType(zone.category);
      const material = type.water && zone.finish.material === type.floor && !zone.finish.color ? this.library.slot("water", false) : this.library.finish(zone.finish);
      // Upstairs an outdoor area is a slab of its own, such as a roof terrace
      add(surface(parts.get(zone.id)!.region, ground ? ZONE : 6, ground ? -100 : -120), material, { id: zone.id });
      if (zone.roofed) this.buildCanopy(shell, zone, floor.ceilingHeight);
    }

    const land = landOn(floor);
    if (!land || !visible(land)) return;
    const open = zones.reduce((r, z) => minus(r, parts.get(z.id)!.region), regionOf([land.pts]));
    add(surface(open, LAND, -100), this.library.plain("#c6bf9f", 1), {});
    const road = new FaceBuilder();
    for (const i of land.roads) {
      const [a, b] = [land.pts[i], land.pts[(i + 1) % land.pts.length]];
      if (!a || !b) continue;
      const n = inwardOf(land.pts, i);
      road.flat([a, b, along(b, n, -ROAD_WIDTH), along(a, n, -ROAD_WIDTH)], [], LAND - 8, true);
    }
    add(road, this.library.plain("#70777a", 0.95), {});
  }

  /** A flat roof on posts over a carport or covered terrace. */
  private buildCanopy(shell: THREE.Group, zone: Zone, ceiling: number) {
    const top = Math.min(ceiling, 2800);
    const pts = signedArea(zone.pts) < 0 ? [...zone.pts].reverse() : zone.pts;
    const roof = new FaceBuilder();
    roof.flat(pts, [], top + 120, true);
    roof.flat(pts, [], top, false);
    const posts = new FaceBuilder();
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length];
      const n = perp({ x: b.x - a.x, y: b.y - a.y });
      roof.wall(a, b, top, top + 120, { x: -n.x, y: -n.y });
      // Posts stand a little inside each corner
      const before = pts[(i - 1 + pts.length) % pts.length];
      const [u, v] = [unit(sub(b, a)), unit(sub(before, a))];
      const c = along(along(a, u, 160), v, 160);
      const h = 55;
      const box = [{ x: c.x - h, y: c.y - h }, { x: c.x + h, y: c.y - h }, { x: c.x + h, y: c.y + h }, { x: c.x - h, y: c.y + h }];
      box.forEach((p, k) => {
        const q = box[(k + 1) % 4];
        const m = perp({ x: q.x - p.x, y: q.y - p.y });
        posts.wall(p, q, ZONE, top, { x: -m.x, y: -m.y });
      });
    });
    shell.add(this.mesh(roof, this.library.plain("#8b908d", 0.9), { roof: true, id: zone.id }));
    shell.add(this.mesh(posts, this.library.plain("#4b5558", 0.5), { id: zone.id }));
  }

  private buildWalls(shell: THREE.Group, floor: Floor, shown: Set<string>, o: BuildOptions) {
    const openings = openingsOf(floor);
    const pieces = wallPieces(wallsOf(floor), openings);
    const byWall = new Map<Wall, Piece[]>();
    for (const p of pieces) byWall.set(p.wall, [...(byWall.get(p.wall) ?? []), p]);

    for (const [wall, list] of byWall) {
      if (wall.hidden || !shown.has(wall.layerId)) continue;
      const group = new THREE.Group();
      group.name = wall.name || (wall.kind === "exterior" ? "Exterior wall" : "Interior wall");
      const top = o.walls === "low" ? Math.min(wall.height, LOW_WALL) : wall.height;
      const faces = new Map<string, { finish: Finish; faces: FaceBuilder }>();
      const cap = new FaceBuilder();
      const into = (finish: Finish) => {
        const key = JSON.stringify(finish);
        let entry = faces.get(key);
        if (!entry) faces.set(key, (entry = { finish, faces: new FaceBuilder() }));
        return entry.faces;
      };
      const sideRoom = (p: Piece, sign: 1 | -1): RoomFace | null => {
        const { p: at, d } = axisOf(wall).at((p.s0 + p.s1) / 2);
        const f = faceOffsets(wall);
        return roomAt(floor, along(at, perp(d), sign * ((sign > 0 ? f.plus : f.minus) + 60)));
      };
      let outside: 1 | -1 | 0 = 0;
      let longest = 0;

      list.forEach((p, i) => {
        const rooms = { plus: sideRoom(p, 1), minus: sideRoom(p, -1) };
        const span = p.s1 - p.s0;
        if (span > longest) {
          longest = span;
          outside = !rooms.plus === !rooms.minus ? 0 : rooms.plus ? -1 : 1;
        }
        const bands: [number, number][] = p.opening
          ? [[0, Math.min(top, p.opening.sill)], [Math.min(top, p.opening.sill + p.opening.height), top]]
          : [[0, top]];
        for (const [y0, y1] of bands) {
          if (y1 - y0 < 1) continue;
          for (const side of ["plus", "minus"] as const) {
            const pts = p[side];
            const target = into(rooms[side]?.room.wall ?? wall.finish);
            let u = p.s0;
            for (let k = 1; k < pts.length; k++) {
              const [a, b] = [pts[k - 1], pts[k]];
              const n = perp({ x: b.x - a.x, y: b.y - a.y });
              const sign = side === "plus" ? 1 : -1;
              target.wall(a, b, wall.base + y0, wall.base + y1, { x: n.x * sign, y: n.y * sign }, u);
              u += Math.hypot(b.x - a.x, b.y - a.y);
            }
          }
          const own = into(wall.finish);
          const { d } = axisOf(wall).at(p.s0);
          const { d: d1 } = axisOf(wall).at(p.s1);
          const last = p.plus.length - 1;
          const solidBefore = list[i - 1] && !list[i - 1].opening && !p.opening;
          const solidAfter = list[i + 1] && !list[i + 1].opening && !p.opening;
          if (!solidBefore) own.wall(p.minus[0], p.plus[0], wall.base + y0, wall.base + y1, { x: -d.x, y: -d.y });
          if (!solidAfter) own.wall(p.plus[last], p.minus[last], wall.base + y0, wall.base + y1, d1);
          if (y1 >= top - 0.5) cap.flat(p.poly, [], wall.base + y1, true);
          else own.flat(p.poly, [], wall.base + y1, true);
          if (y0 > 0.5 || wall.base > 0) own.flat(p.poly, [], wall.base + y0, false);
        }
        if (p.opening && !p.opening.hidden && shown.has(p.opening.layerId) && p.opening.sill < top - 50 && (o.walls !== "low")) {
          group.add(this.opening(wall, p.opening));
        }
      });

      for (const { finish, faces: f } of faces.values()) if (!f.empty) group.add(this.mesh(f, this.library.finish(finish), { id: wall.id }));
      if (!cap.empty) group.add(this.mesh(cap, wall.finish.opacity < 1 ? this.library.finish(wall.finish) : this.library.plain(SECTION, 0.9), { id: wall.id }));

      const axis = axisOf(wall);
      const mid = axis.at(axis.length / 2);
      const n = perp(mid.d);
      group.userData = { wallId: wall.id, outside: { x: n.x * outside, z: n.y * outside }, at: { x: mid.p.x, z: mid.p.y } };
      shell.add(group);
    }
  }

  private opening(wall: Wall, o: Opening): THREE.Object3D {
    const f = openingFrame(wall, o);
    // The second side is a mirror image, which keeps left and right hinges
    const flip = o.side === -1;
    const parts = openingParts(wall, o, f.width);
    const group = new THREE.Group();
    for (const [slot, geometry] of partsToGeometry(flip ? mirrorParts(parts) : parts)) {
      const material =
        slot === "main" ? this.library.finish(o.finish)
        : slot === "accent" ? this.library.accent(o.frameColor, { ...o.finish, material: o.frameMaterial, opacity: 1 })
        : slot === "metal" ? this.library.plain(o.hardwareColor, 0.35, 0.8)
        : slot === "glass" ? this.library.glass(o.glass, o.glassOpacity)
        : this.library.slot(slot, false);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = slot !== "glass";
      mesh.receiveShadow = true;
      mesh.userData = { id: o.id };
      group.add(mesh);
    }
    group.name = o.name || o.style;
    group.position.set(f.centre.x, wall.base + o.sill, f.centre.y);
    group.rotation.y = -(Math.atan2(f.d.y, f.d.x) + (flip ? Math.PI : 0));
    return group;
  }

  private syncItems(node: FloorNode, floor: Floor, shown: Set<string>, o: BuildOptions) {
    const seen = new Set<string>();
    for (const item of itemsOf(floor)) {
      const structural = item.layerId === "structural";
      if (item.hidden || !shown.has(item.layerId) || (!o.furniture && !structural)) continue;
      seen.add(item.id);
      const old = node.items.get(item.id);
      if (old?.item === item && old.object.userData.lit === o.lights) continue;
      if (old) node.group.remove(old.object);
      const object = this.item(item, o.lights);
      node.group.add(object);
      node.items.set(item.id, { item, object });
    }
    for (const [id, { object }] of node.items) {
      if (seen.has(id)) continue;
      node.group.remove(object);
      node.items.delete(id);
    }
  }

  private item(item: Item, lit: boolean): THREE.Object3D {
    const { w, d, h } = itemSize(item);
    const key = `${item.shape}|${w}|${d}|${h}|${item.style}|${item.mirror}|${JSON.stringify(item.params)}`;
    let geometry = this.shapes.get(key);
    const def = shapeOf(item.shape);
    if (!geometry) {
      const parts = def.solid(makeCtx(w, d, h, item.style, item.params));
      geometry = partsToGeometry(item.mirror ? mirrorParts(parts) : parts);
      this.shapes.set(key, geometry);
    }
    const group = new THREE.Group();
    for (const [slot, g] of geometry) {
      const material =
        slot === "main" ? this.library.finish(item.finish)
        : slot === "accent" ? this.library.accent(item.accent, item.finish)
        : this.library.slot(slot, lit);
      const mesh = new THREE.Mesh(g, material);
      mesh.castShadow = slot !== "glass" && slot !== "water";
      mesh.receiveShadow = true;
      mesh.userData = { id: item.id, shared: true, walkable: item.shape === "stair" || item.shape === "balcony" };
      group.add(mesh);
    }
    group.name = item.name || item.catalogId;
    group.position.set(item.x, item.z, item.y);
    group.rotation.y = -item.rot * RAD;
    group.userData = { itemId: item.id, lit, light: def.light === undefined ? null : h * def.light };
    return group;
  }

  /** Lamp positions in world metres, for the interior lights. */
  lamps(limit: number): THREE.Vector3[] {
    const out: THREE.Vector3[] = [];
    this.root.updateMatrixWorld(true);
    for (const node of this.floors.values()) {
      if (!node.group.visible) continue;
      for (const { object } of node.items.values()) {
        const y: number | null = object.userData.light;
        if (y !== null && out.length < limit) out.push(object.localToWorld(new THREE.Vector3(0, y, 0)));
      }
    }
    return out;
  }
}
