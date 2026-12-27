import { finish } from "../catalog/materials";
import type { Pt } from "../geometry/vec";
import { makeLand, makeOpening, makeProject, makeWall, makeZone, placeItem } from "./factory";
import { addFloor, mapFloor } from "./ops";
import type { El, Floor, Item, Opening, Project, Wall, Zone } from "./schema";

/** Ready-made plans. They use the same factories as the editor. */

const p = (x: number, y: number): Pt => ({ x, y });

function sketch(project: Project) {
  const els: El[] = [];
  const wall = (kind: Wall["kind"], a: Pt, b: Pt, o: Partial<Wall> = {}) => {
    const w = makeWall(a, b, { kind, ...o });
    els.push(w);
    return w;
  };
  return {
    els,
    ext: (a: Pt, b: Pt, o?: Partial<Wall>) => wall("exterior", a, b, o),
    int: (a: Pt, b: Pt, o?: Partial<Wall>) => wall("interior", a, b, o),
    open: (style: string, w: Wall, t: number, o: Partial<Opening> = {}) =>
      els.push(makeOpening(style, w.id, t, project.settings, o)),
    put: (id: string, x: number, y: number, rot = 0, o: Partial<Item> & { style?: string } = {}) =>
      els.push(placeItem(id, x, y, rot, o)),
  };
}

const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [p(x0, y0), p(x1, y0), p(x1, y1), p(x0, y1)];
const zone = (category: string, pts: Pt[], o: Partial<Zone> = {}): Zone => ({ ...makeZone(pts, category), ...o });

const nameRooms = (floor: Floor, rooms: [Pt, string, string, string][]): Floor => ({
  ...floor,
  rooms: rooms.reduce((list, [at, category, floorMaterial, name]) => {
    let best = -1;
    list.forEach((r, i) => {
      if (best < 0 || Math.hypot(r.anchor.x - at.x, r.anchor.y - at.y) < Math.hypot(list[best].anchor.x - at.x, list[best].anchor.y - at.y)) best = i;
    });
    return list.map((r, i) => (i === best ? { ...r, category, name, floor: finish(floorMaterial) } : r));
  }, floor.rooms),
});

export function sampleHouse(tr: (s: string) => string): Project {
  let project = makeProject(tr("Two-storey house"), tr("Ground floor"));
  project = { ...project, info: { ...project.info, sheet: "A-101" }, settings: { ...project.settings, buildingType: "house" } };

  /* Ground floor: 10.0 x 8.0 m. Walls run left to right and top to bottom. */
  const g = sketch(project);
  const north = g.ext(p(0, 0), p(10000, 0));
  const east = g.ext(p(10000, 0), p(10000, 8000));
  const south = g.ext(p(0, 8000), p(10000, 8000));
  const west = g.ext(p(0, 0), p(0, 8000));
  const spine = g.int(p(0, 3400), p(3600, 3400));
  g.int(p(3600, 0), p(3600, 3400));
  g.int(p(2000, 0), p(2000, 3400));

  g.open("entrance", south, 4000, { side: -1 });
  g.open("sliding", east, 5600, { width: 3000, height: 2300, side: -1 });
  g.open("full-height", south, 7300, { width: 3000, panels: 3 });
  g.open("sliding-window", north, 7600, { width: 1800, height: 1000, sill: 1100 });
  g.open("casement", west, 1700, { width: 1600 });
  g.open("awning", north, 3000, { width: 700, side: -1 });
  g.open("awning", west, 6750, { width: 1200, height: 700, sill: 1800 });
  g.open("bathroom", spine, 2800, { side: -1, hinge: "right" });
  g.open("single", spine, 1100, { width: 800, side: -1 });

  g.put("sofa-3", 7600, 7350, 180);
  g.put("rug", 7600, 5950);
  g.put("coffee-table", 7600, 5950);
  g.put("armchair", 5700, 5950, 270);
  g.put("tv-cabinet", 7600, 4300);
  g.put("tv-55", 7600, 4300);
  g.put("divider-slat", 7600, 4000, 0, { w: 2200, params: { slats: 18 } });
  g.put("floor-lamp", 5750, 7300);
  g.put("plant", 9450, 7450);
  g.put("dining-set-round", 4800, 2250);
  g.put("countertop", 6650, 400, 0, { w: 3000, params: { doors: 5 } });
  g.put("kitchen-sink", 8550, 400);
  g.put("fridge", 9500, 470);
  g.put("cooktop", 6300, 400);
  g.put("upper-cabinet-120", 5400, 275);
  g.put("upper-cabinet-60", 6300, 275);
  g.put("island", 7600, 2150, 180, { w: 2200, d: 950 });
  for (const x of [6900, 7600, 8300]) g.put("bar-stool", x, 2900);
  g.put("shower", 2490, 530, 0, { w: 850, d: 850 });
  g.put("toilet", 3185, 1190, 90);
  g.put("washbasin", 3310, 1980, 90);
  g.put("bath-mirror-round", 3525, 1980, 90);
  g.put("study-desk", 410, 1700, 270);
  g.put("office-chair", 1050, 1700, 90);
  g.put("bookshelf", 1450, 265);
  g.put("stair-u", 1550, 6750, 270, { w: 2200, d: 2900, h: 3200 });
  for (const [x, y] of [[7600, 5950], [4800, 2250], [2800, 1900], [1000, 1800]]) g.put("ceiling-light", x, y);
  for (const x of [6900, 7600, 8300]) g.put("pendant", x, 2150, 0, { w: 300, d: 300 });
  g.put("tree", -3000, 2200);
  g.put("tree", 13600, 8300, 0, { w: 3000, d: 3000, h: 4800 });
  g.put("hedge", 12000, 100, 0, { w: 3000 });
  g.put("lounger", 11600, 5200);
  g.put("lounger", 12600, 5200);
  g.put("parking", 7300, 11300, 180);
  g.put("garden-light", 3000, 8700);
  g.put("garden-light", 5000, 8700);

  // 20 x 20 m of land with a road in front
  const plot = rect(-4500, -2500, 15500, 17500);
  const site: El[] = [
    makeLand(plot, { setbacks: [2000, 2000, 3500, 2000], roads: [2], limits: { coverage: 60, ratio: 1.2, green: 30 } }),
    zone("garden", plot),
    zone("driveway", rect(5500, 13900, 9100, 17500)),
    zone("carport", rect(5500, 8100, 9100, 13900)),
    zone("driveway", rect(3300, 8100, 4700, 17500), { name: tr("Path") }),
    zone("patio", rect(10100, 3700, 13500, 6700)),
    zone("pool", rect(10900, 700, 14300, 3300)),
  ];

  const ground = project.floors[0].id;
  project = mapFloor(project, ground, (f) => ({ ...f, elements: [...site, ...g.els] }));
  project = {
    ...project,
    floors: project.floors.map((f) => nameRooms(f, [
      [p(6000, 5000), "living", "oak-floor", tr("Living and dining")],
      [p(2800, 1700), "bathroom", "tile-small", ""],
      [p(1000, 1700), "office", "herringbone", ""],
    ])),
  };

  /* First floor */
  const added = addFloor(project, tr("First floor"));
  project = added.project;
  const u = sketch(project);
  const north1 = u.ext(p(0, 0), p(10000, 0));
  const east1 = u.ext(p(10000, 0), p(10000, 8000));
  const south1 = u.ext(p(0, 8000), p(10000, 8000));
  const west1 = u.ext(p(0, 0), p(0, 8000));
  const hall = u.int(p(0, 3400), p(10000, 3400));
  u.int(p(3800, 0), p(3800, 3400));
  u.int(p(7000, 0), p(7000, 3400));
  const master = u.int(p(5400, 3400), p(5400, 8000));

  u.open("casement", north1, 1900, { width: 1800, panels: 3, side: -1 });
  u.open("casement", north1, 5000, { width: 1600, side: -1 });
  u.open("awning", north1, 8400, { width: 900, side: -1 });
  u.open("corner", east1, 7300, { width: 1400, side: -1 });
  u.open("corner", south1, 9300, { width: 1400 });
  u.open("french", east1, 4900, { side: -1, width: 1600 });
  u.open("fixed", south1, 4200, { width: 1600, height: 1400, sill: 800 });
  u.open("sliding-window", west1, 6750, { width: 1500 });
  u.open("single", hall, 3200, { side: -1, hinge: "right", width: 850 });
  u.open("single", hall, 4400, { side: -1, width: 850 });
  u.open("bathroom", hall, 7700, { side: -1 });
  u.open("single", master, 700, { side: -1, width: 850 });

  u.put("bed-queen", 1900, 1150);
  u.put("bedside", 800, 305);
  u.put("bedside", 3000, 305);
  u.put("wardrobe-2", 405, 2650, 270);
  u.put("bed-single", 6430, 1130);
  u.put("study-desk", 4700, 405, 0, { w: 1100 });
  u.put("office-chair", 4700, 1050, 180);
  u.put("rug-round", 5000, 2100, 0, { w: 1500, d: 1500 });
  u.put("bathtub", 9515, 1000, 90);
  u.put("vanity-double", 7315, 1100, 270);
  u.put("bath-mirror", 7078, 1100, 270, { w: 1300 });
  u.put("toilet", 8400, 455);
  u.put("shower", 9440, 2880, 90);
  u.put("bed-king", 7700, 6820, 180);
  u.put("bedside", 6450, 7695, 180);
  u.put("bedside", 8950, 7695, 180);
  u.put("rug", 7700, 5450, 0, { w: 2800, d: 1500 });
  u.put("wardrobe-4", 9000, 3765, 0, { w: 1700 });
  u.put("dressing-table", 5690, 5600, 270);
  u.put("sofa-2", 4300, 7400, 180);
  u.put("rug", 4000, 6000, 0, { w: 1600, d: 1300 });
  u.put("bookshelf-low", 1700, 3625);
  u.put("railing-glass", 1550, 5610, 0, { w: 2900 });
  u.put("railing-glass", 3030, 7300, 90, { w: 1150 });
  u.put("balcony", 10750, 4900, 270);
  u.put("skylight", 4000, 5200);
  for (const [x, y] of [[1900, 1700], [5400, 1700], [8500, 1700], [7700, 5600]]) u.put("ceiling-light", x, y);
  project = mapFloor(project, added.id, (f) => ({ ...f, elements: u.els }));
  return {
    ...project,
    floors: project.floors.map((f) => (f.id !== added.id ? f : nameRooms(f, [
      [p(1900, 1700), "bedroom", "oak-floor", ""],
      [p(5400, 1700), "bedroom", "oak-floor", tr("Kids bedroom")],
      [p(8500, 1700), "bathroom", "tile-small", ""],
      [p(7700, 5700), "master", "walnut-floor", ""],
      [p(2700, 5700), "hallway", "oak-floor", tr("Family hall")],
    ]))),
  };
}

export function sampleStudio(tr: (s: string) => string): Project {
  let project = makeProject(tr("Studio apartment"), tr("Main floor"));
  project = { ...project, settings: { ...project.settings, buildingType: "apartment", units: "cm" } };
  const s = sketch(project);
  const north = s.ext(p(0, 0), p(7200, 0));
  s.ext(p(7200, 0), p(7200, 4800));
  const south = s.ext(p(0, 4800), p(7200, 4800), { bulge: 700 });
  s.ext(p(0, 0), p(0, 4800));
  const bath = s.int(p(2300, 0), p(2300, 2200));
  s.int(p(0, 2200), p(2300, 2200));
  s.open("entrance", north, 3200, { width: 1100, side: 1 });
  s.open("glass-wall", south, 3700, { width: 4200, panels: 4, height: 2500 });
  s.open("pocket", bath, 1500, { width: 750 });
  s.put("toilet", 700, 460);
  s.put("washbasin", 1500, 330);
  s.put("shower", 560, 1620, 180, { w: 900, d: 900 });
  s.put("countertop", 5200, 400, 0, { w: 2000, params: { doors: 3 } });
  s.put("cooktop", 4800, 400);
  s.put("fridge", 6650, 460);
  s.put("bed-queen", 1160, 3400, 270);
  s.put("sofa-2", 6600, 3000, 90);
  s.put("rug-round", 4900, 3100);
  s.put("coffee-table-round", 5400, 3000);
  s.put("dining-set-round", 3300, 3900, 0, { w: 1500, d: 1500, params: { seats: 3, round: true } });
  s.put("plant", 6700, 4350);
  s.put("floor-lamp", 6800, 1900);
  project = mapFloor(project, project.floors[0].id, (f) => ({ ...f, elements: s.els }));
  return {
    ...project,
    floors: project.floors.map((f) => nameRooms(f, [
      [p(1100, 1100), "bathroom", "tile-small", ""],
      [p(4500, 3000), "living", "herringbone", tr("Studio")],
    ])),
  };
}
