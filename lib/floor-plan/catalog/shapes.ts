import type { ParamValue } from "../model/schema";
import { arcPts } from "../geometry/vec";
import {
  ball, box, cyl, foliage, legs, makeCtx, move, oval, path, rect, round, spin, THIN, turn,
  type Ctx, type Part, type PlanShape, type ShapeDef,
} from "./kit";

const range = (n: number) => Array.from({ length: Math.max(0, Math.round(n)) }, (_, i) => i);
/** Centres of n equal cells across a width. */
const cells = (n: number, width: number) => range(n).map((i) => -width / 2 + (width * (i + 0.5)) / n);
const thin = { lw: THIN };
const outline = (c: Ctx, o: Partial<PlanShape> = {}) =>
  rect(-c.w / 2, -c.d / 2, c.w / 2, c.d / 2, { fill: "main", ...o });
const soft = (c: Ctx, r: number, o: Partial<PlanShape> = {}) =>
  round(-c.w / 2, -c.d / 2, c.w / 2, c.d / 2, r, { fill: "main", ...o });

/* ---------- Seating ---------- */

const sofa: ShapeDef = {
  params: [
    { key: "seats", label: "Seats", type: "number", min: 1, max: 5 },
    { key: "arms", label: "Armrests", type: "flag" },
  ],
  plan(c) {
    const { w, d } = c;
    const arm = c.flag("arms", true) ? Math.min(150, w * 0.16) : 0;
    const back = d * 0.24;
    const seats = c.num("seats", 3);
    const inner = w - arm * 2;
    return [
      soft(c, 70),
      round(-w / 2, -d / 2, w / 2, -d / 2 + back, 60, { fill: "main", ...thin }),
      ...(arm ? [-1, 1].map((s) => {
        const x = s < 0 ? -w / 2 : w / 2 - arm;
        return round(x, -d / 2 + back * 0.5, x + arm, d / 2, 50, { fill: "main", ...thin });
      }) : []),
      ...cells(seats, inner).map((x) =>
        round(x - inner / seats / 2 + 6, -d / 2 + back, x + inner / seats / 2 - 6, d / 2 - 14, 45, { fill: "accent", ...thin })),
    ];
  },
  solid(c) {
    const { w, d, h } = c;
    const arm = c.flag("arms", true) ? Math.min(150, w * 0.16) : 0;
    const seats = c.num("seats", 3);
    const back = d * 0.24;
    const leg = Math.min(130, h * 0.16);
    const seatTop = h * 0.52;
    const inner = w - arm * 2;
    return [
      ...legs(c, w, d, leg, 70),
      box("main", 0, 0, leg, w, d, seatTop * 0.62 - leg, 25),
      box("main", 0, -d / 2 + back / 2, leg, w, back, h - leg, 45),
      ...(arm ? [-1, 1].map((s) => box("main", s * (w / 2 - arm / 2), 0, leg, arm, d, h * 0.72 - leg, 40)) : []),
      ...cells(seats, inner).flatMap((x) => [
        box("accent", x, back / 2, seatTop * 0.6, inner / seats - 10, d - back - 10, seatTop * 0.42, 45),
        box("accent", x, -d / 2 + back + 60, seatTop, inner / seats - 24, 130, h * 0.42, 50, { rx: -10 }),
      ]),
    ];
  },
};

const cornerSofa: ShapeDef = {
  params: [{ key: "seats", label: "Seats", type: "number", min: 2, max: 5 }],
  plan(c) {
    const { w, d } = c;
    const depth = Math.min(950, d * 0.62, w * 0.5);
    const back = depth * 0.24;
    const x0 = -w / 2;
    const y0 = -d / 2;
    const seats = c.num("seats", 2);
    const run = w - depth - 110;
    return [
      { closed: true, fill: "main", pts: [
        { x: x0, y: y0 }, { x: w / 2, y: y0 }, { x: w / 2, y: y0 + depth },
        { x: x0 + depth, y: y0 + depth }, { x: x0 + depth, y: d / 2 }, { x: x0, y: d / 2 },
      ] },
      path([x0 + back, d / 2, x0 + back, y0 + back, w / 2, y0 + back]),
      round(x0 + back, y0 + back, x0 + depth - 10, d / 2 - 12, 45, { fill: "accent", ...thin }),
      ...range(seats).map((i) =>
        round(x0 + depth + (run * i) / seats, y0 + back, x0 + depth + (run * (i + 1)) / seats - 10, y0 + depth - 12, 45, { fill: "accent", ...thin })),
      round(w / 2 - 110, y0 + back * 0.5, w / 2, y0 + depth, 45, { fill: "main", ...thin }),
    ];
  },
  solid(c) {
    const { w, d, h } = c;
    const depth = Math.min(950, d * 0.62, w * 0.5);
    const back = depth * 0.24;
    const leg = Math.min(110, h * 0.14);
    const top = h * 0.52;
    const seats = c.num("seats", 2);
    const run = w - depth - 110;
    const zRow = -d / 2 + depth / 2;
    const xCol = -w / 2 + depth / 2;
    return [
      ...legs(c, w, depth, leg, 70).map((p) => ({ ...p, z: p.z + zRow })),
      ...[-1, 1].map((s) => cyl("dark", xCol + s * depth * 0.38, d / 2 - 70, 0, 30, leg)),
      box("main", 0, zRow, leg, w, depth, top * 0.62 - leg, 25),
      box("main", xCol, depth / 2, leg, depth, d - depth, top * 0.62 - leg, 25),
      box("main", 0, -d / 2 + back / 2, leg, w, back, h - leg, 45),
      box("main", -w / 2 + back / 2, 0, leg, back, d, h - leg, 45),
      box("main", w / 2 - 55, zRow, leg, 110, depth, h * 0.72 - leg, 40),
      box("accent", xCol + back / 2, back / 2, top * 0.6, depth - back - 12, d - back - 12, top * 0.42, 45),
      ...range(seats).flatMap((i) => {
        const x = -w / 2 + depth + (run * (i + 0.5)) / seats;
        return [
          box("accent", x, zRow + back / 2, top * 0.6, run / seats - 10, depth - back - 12, top * 0.42, 45),
          box("accent", x, -d / 2 + back + 60, top, run / seats - 24, 130, h * 0.42, 50, { rx: -10 }),
        ];
      }),
      box("accent", -w / 2 + back + 60, depth * 0.35, top, 130, depth * 0.7, h * 0.42, 50, { rz: 10 }),
    ];
  },
};

const chairParts = (c: Ctx, w: number, d: number, h: number): Part[] => {
  const seat = Math.min(460, h * 0.53);
  return [
    ...legs(c, w * 0.92, d * 0.92, seat, 28),
    box("main", 0, 0, seat, w, d, 45, 18),
    ...(h - seat > 120
      ? [box("main", 0, -d / 2 + 22, seat + (h - seat) * 0.35, w * 0.94, 36, (h - seat) * 0.65, 16, { rx: -7 }),
         ...[-1, 1].map((s) => cyl("wood", s * w * 0.4, -d / 2 + 26, seat, 22, (h - seat) * 0.5))]
      : []),
  ];
};
const chairPlan = (w: number, d: number): PlanShape[] => [
  round(-w / 2, -d / 2 + 30, w / 2, d / 2, 60, { fill: "main" }),
  round(-w / 2, -d / 2, w / 2, -d / 2 + 55, 25, { fill: "main", ...thin }),
];

const chair: ShapeDef = {
  plan: (c) => chairPlan(c.w, c.d),
  solid: (c) => chairParts(c, c.w, c.d, c.h),
};

const stool: ShapeDef = {
  plan: (c) => [oval(0, 0, c.w / 2, c.d / 2, { fill: "main" }), oval(0, 0, c.w * 0.36, c.d * 0.36, thin)],
  solid: (c) => [
    ...legs(c, c.w * 0.8, c.d * 0.8, c.h - 60, 20),
    cyl("dark", 0, 0, c.h * 0.32, c.w * 0.72, 14),
    cyl("main", 0, 0, c.h - 60, c.w, 60),
  ],
};

const officeChair: ShapeDef = {
  plan: (c) => [
    ...range(5).map((i) => {
      const a = (i * 72 - 90) * (Math.PI / 180);
      return path([0, 0, Math.cos(a) * c.w * 0.48, Math.sin(a) * c.d * 0.48]);
    }),
    round(-c.w * 0.38, -c.d * 0.34, c.w * 0.38, c.d * 0.4, 90, { fill: "main" }),
    round(-c.w * 0.36, -c.d * 0.46, c.w * 0.36, -c.d * 0.3, 50, { fill: "main", ...thin }),
    ...[-1, 1].map((s) => round(s * c.w * 0.42 - 25, -c.d * 0.18, s * c.w * 0.42 + 25, c.d * 0.2, 20, { fill: "dark", ...thin })),
  ],
  solid: (c) => {
    const seat = Math.min(480, c.h * 0.44);
    return [
      ...range(5).flatMap((i) => turn([box("dark", 0, c.w * 0.22, 55, 40, c.w * 0.44, 28), ball("dark", 0, c.w * 0.42, 0, 55)], i * 72, 0, 0)),
      cyl("metal", 0, 0, 60, 50, seat - 60),
      box("main", 0, 20, seat, c.w * 0.74, c.d * 0.72, 80, 38),
      box("main", 0, -c.d * 0.36, seat + 110, c.w * 0.7, 65, c.h - seat - 110, 32, { rx: -6 }),
      box("dark", 0, -c.d * 0.4, seat - 10, 60, 30, 180),
      ...[-1, 1].flatMap((s) => [
        box("dark", s * c.w * 0.41, 0, seat, 30, 40, 190),
        box("dark", s * c.w * 0.41, 20, seat + 190, 60, 250, 30, 12),
      ]),
    ];
  },
};

const bench: ShapeDef = {
  plan: (c) => [soft(c, 40), round(-c.w / 2 + 30, -c.d / 2 + 30, c.w / 2 - 30, c.d / 2 - 30, 30, thin)],
  solid: (c) => [...legs(c, c.w, c.d, c.h * 0.7, 50), box("main", 0, 0, c.h * 0.7, c.w, c.d, c.h * 0.3, 40)],
};

/* ---------- Tables ---------- */

const table: ShapeDef = {
  params: [
    { key: "round", label: "Round top", type: "flag" },
    { key: "shelf", label: "Lower shelf", type: "flag" },
    { key: "glassTop", label: "Glass top", type: "flag" },
  ],
  plan: (c) => {
    const top = c.flag("glassTop", false) ? "glass" : "main";
    return c.flag("round", false)
      ? [oval(0, 0, c.w / 2, c.d / 2, { fill: top }), oval(0, 0, c.w / 2 - 25, c.d / 2 - 25, thin)]
      : [soft(c, 25, { fill: top }), rect(-c.w / 2 + 25, -c.d / 2 + 25, c.w / 2 - 25, c.d / 2 - 25, thin)];
  },
  solid(c) {
    const top = c.flag("glassTop", false) ? "glass" : "main";
    const t = Math.min(40, c.h * 0.12);
    if (c.flag("round", false)) {
      return [
        { ...cyl(top, 0, 0, c.h - t, c.w, t), d: c.d },
        cyl(c.style === "industrial" ? "dark" : "wood", 0, 0, 20, Math.min(110, c.w * 0.14), c.h - t - 20),
        { ...cyl(c.style === "industrial" ? "dark" : "wood", 0, 0, 0, c.w * 0.5, 25, 0.9), d: c.d * 0.5 },
        ...(c.flag("shelf", false) ? [{ ...cyl("main", 0, 0, c.h * 0.35, c.w * 0.7, 20), d: c.d * 0.7 }] : []),
      ];
    }
    return [
      ...legs(c, c.w, c.d, c.h - t, 50),
      box(top, 0, 0, c.h - t, c.w, c.d, t, 6),
      ...(c.flag("shelf", false) ? [box("main", 0, 0, c.h * 0.28, c.w - 90, c.d - 90, 20)] : []),
    ];
  },
};

/** A table with chairs around it. The size covers the chairs too. */
const tableSet: ShapeDef = {
  params: [
    { key: "seats", label: "Seats", type: "number", min: 2, max: 16, step: 2 },
    { key: "round", label: "Round top", type: "flag" },
  ],
  plan(c) {
    const { tw, td, spots } = tableLayout(c);
    return [
      ...spots.flatMap((s) => spin(chairPlan(430, 440).map((p) => ({ ...p, fill: "accent" as const })), s.deg, s.x, s.y)),
      c.flag("round", false)
        ? oval(0, 0, tw / 2, td / 2, { fill: "main" })
        : round(-tw / 2, -td / 2, tw / 2, td / 2, 25, { fill: "main" }),
    ];
  },
  solid(c) {
    const { tw, td, spots } = tableLayout(c);
    const chairs = chairParts({ ...c, h: 860 }, 430, 440, 860).map((p) => (p.m === "main" ? { ...p, m: "accent" as const } : p));
    return [
      ...table.solid({ ...c, w: tw, d: td }),
      ...spots.flatMap((s) => turn(chairs, s.deg, s.x, s.y)),
    ];
  },
};

function tableLayout(c: Ctx) {
  const reach = 330;
  const tw = Math.max(400, c.w - reach * 2);
  const td = Math.max(400, c.d - reach * 2);
  const seats = Math.round(c.num("seats", 6));
  const out = 130;
  if (c.flag("round", false)) {
    return { tw, td, spots: range(seats).map((i) => {
      const a = (i / seats) * 360;
      const r = a * (Math.PI / 180);
      return { x: Math.sin(r) * -(tw / 2 + out), y: Math.cos(r) * -(td / 2 + out), deg: -a };
    }) };
  }
  const heads = seats >= 6 || seats === 2 ? (seats === 2 ? 0 : 2) : 0;
  const perSide = Math.max(1, Math.floor((seats - heads) / 2));
  return { tw, td, spots: [
    ...cells(perSide, tw - 100).map((x) => ({ x, y: -td / 2 - out, deg: 0 })),
    ...cells(perSide, tw - 100).map((x) => ({ x, y: td / 2 + out, deg: 180 })),
    ...(heads ? [{ x: -tw / 2 - out, y: 0, deg: -90 }, { x: tw / 2 + out, y: 0, deg: 90 }] : []),
  ] };
}

const desk: ShapeDef = {
  params: [
    { key: "drawers", label: "Drawers", type: "number", min: 0, max: 5 },
    { key: "panel", label: "Front panel", type: "flag" },
  ],
  plan: (c) => [
    outline(c),
    ...(c.num("drawers", 3) ? [rect(c.w / 2 - 420, -c.d / 2 + 30, c.w / 2 - 20, c.d / 2 - 30, { ...thin, dash: true })] : []),
    ...(c.flag("panel", false) ? [rect(-c.w / 2 + 30, -c.d / 2 + 30, c.w / 2 - 30, -c.d / 2 + 60, thin)] : []),
  ],
  solid(c) {
    const drawers = c.num("drawers", 3);
    return [
      ...legs(c, c.w, c.d, c.h - 35, 45),
      box("main", 0, 0, c.h - 35, c.w, c.d, 35, 5),
      ...(drawers ? [
        box("main", c.w / 2 - 220, 0, 90, 400, c.d - 60, c.h - 125),
        ...range(drawers).flatMap((i) => {
          const h = (c.h - 145) / drawers;
          return [box("accent", c.w / 2 - 220, c.d / 2 - 24, 100 + h * i, 384, 16, h - 10), box("metal", c.w / 2 - 220, c.d / 2 - 8, 100 + h * i + h * 0.55, 130, 16, 10)];
        }),
      ] : []),
      ...(c.flag("panel", false) ? [box("main", 0, -c.d / 2 + 45, 120, c.w - 80, 25, c.h - 160)] : []),
    ];
  },
};

/* ---------- Beds ---------- */

const bed: ShapeDef = {
  params: [
    { key: "pillows", label: "Pillows", type: "number", min: 1, max: 4 },
    { key: "headboard", label: "Headboard height", type: "number", min: 0, max: 2000, step: 50 },
  ],
  plan(c) {
    const { w, d } = c;
    const n = c.num("pillows", 2);
    const pw = (w - 100) / n;
    return [
      round(-w / 2, -d / 2, w / 2, d / 2, 40, { fill: "white" }),
      rect(-w / 2, -d / 2, w / 2, -d / 2 + 70, { fill: "main", ...thin }),
      ...cells(n, w - 60).map((x) => round(x - pw / 2 + 25, -d / 2 + 110, x + pw / 2 - 25, -d / 2 + 470, 70, { fill: "white", ...thin })),
      round(-w / 2 + 12, -d / 2 + 640, w / 2 - 12, d / 2 - 12, 40, { fill: "accent", ...thin }),
      path([-w / 2 + 12, -d / 2 + 820, w / 2 - 12, -d / 2 + 820]),
    ];
  },
  solid(c) {
    const { w, d, h } = c;
    const n = c.num("pillows", 2);
    const pw = (w - 100) / n;
    const head = c.num("headboard", 1050);
    const frame = h * 0.5;
    return [
      ...legs(c, w, d, frame * 0.45, 70),
      box("main", 0, 0, frame * 0.45, w, d, frame * 0.55, 12),
      box("white", 0, 30, frame, w - 50, d - 90, h - frame, 60),
      box("accent", 0, 330, frame + 30, w - 24, d - 700, h - frame - 5, 50),
      box("white", 0, -d / 2 + 740, h - 12, w - 30, 200, 32, 14),
      ...cells(n, w - 60).map((x) => box("white", x, -d / 2 + 290, h - 5, pw - 50, 360, 120, 55, { rx: -12 })),
      ...(head > 0 ? [box("main", 0, -d / 2 + 35, 0, w, 70, Math.max(h, head), c.style === "industrial" ? 4 : 30)] : []),
    ];
  },
};

const bunk: ShapeDef = {
  plan: (c) => [
    outline(c),
    rect(-c.w / 2 + 40, -c.d / 2 + 40, c.w / 2 - 40, c.d / 2 - 40, { fill: "white", ...thin }),
    round(-c.w * 0.36, -c.d / 2 + 90, c.w * 0.36, -c.d / 2 + 400, 60, { fill: "white", ...thin }),
    path([-c.w / 2, -c.d / 2, c.w / 2, c.d / 2], { dash: true }),
    ...range(4).map((i) => path([c.w / 2, c.d / 2 - 480 + i * 110, c.w / 2 + 60, c.d / 2 - 480 + i * 110])),
  ],
  solid(c) {
    const { w, d, h } = c;
    const deck = (y: number) => [
      box("main", 0, 0, y, w - 80, d - 80, 110),
      box("white", 0, 0, y + 110, w - 110, d - 110, 140, 40),
      box("white", 0, -d / 2 + 250, y + 240, w * 0.7, 300, 90, 40),
      box("accent", 0, d * 0.15, y + 130, w - 100, d * 0.62, 140, 40),
    ];
    return [
      ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => box("main", sx * (w / 2 - 35), sz * (d / 2 - 35), 0, 70, 70, h))),
      ...deck(250),
      ...deck(h - 620),
      ...[-1, 1].map((s) => box("main", s * (w / 2 - 20), s > 0 ? -d * 0.12 : 0, h - 220, 30, s > 0 ? d * 0.7 : d - 100, 120)),
      ...range(5).map((i) => cyl("main", w / 2 + 25, d / 2 - 270, 120 + i * ((h - 500) / 5), 34, 360, 1, { rx: 90 })),
      ...[-1, 1].map((s) => box("main", w / 2 + 25, d / 2 - 270 + s * 190, 0, 45, 45, h - 180)),
    ];
  },
};

/* ---------- Storage ---------- */

const cabinet: ShapeDef = {
  params: [
    { key: "doors", label: "Doors", type: "number", min: 0, max: 8 },
    { key: "drawers", label: "Drawers", type: "number", min: 0, max: 8 },
    { key: "glass", label: "Glass doors", type: "flag" },
    { key: "top", label: "Worktop", type: "flag" },
    { key: "hanging", label: "Wall-mounted symbol", type: "flag" },
    { key: "rail", label: "Clothes rail symbol", type: "flag" },
  ],
  plan(c) {
    const { w, d } = c;
    const hung = c.flag("hanging", false);
    const doors = c.num("doors", 2);
    return [
      outline(c, hung ? { dash: true, fill: "none" } : {}),
      path([-w / 2, d / 2 - 22, w / 2, d / 2 - 22], hung ? { dash: true } : {}),
      ...range(doors - 1).map((i) => path([-w / 2 + (w * (i + 1)) / doors, d / 2 - 22, -w / 2 + (w * (i + 1)) / doors, d / 2])),
      ...(hung ? [path([-w / 2, -d / 2, w / 2, d / 2], { dash: true })] : []),
      ...(c.flag("rail", false) ? [
        path([-w / 2 + 30, 0, w / 2 - 30, 0]),
        ...cells(Math.floor(w / 130), w - 80).map((x, i) => path([x - 12 * (i % 3 - 1), -d * 0.34, x + 12 * (i % 3 - 1), d * 0.32])),
      ] : []),
    ];
  },
  solid(c) {
    const { w, d, h } = c;
    const hung = c.flag("hanging", false);
    const top = c.flag("top", false) ? 35 : 0;
    const foot = hung ? 0 : Math.min(80, h * 0.1);
    const body = h - top - foot;
    const doors = c.num("doors", 2);
    const drawers = c.num("drawers", 0);
    const glass = c.flag("glass", false);
    const share = drawers && doors ? 0.3 : drawers ? 1 : 0;
    const drawerRows = doors ? 1 : drawers;
    const drawerCols = doors ? drawers : 1;
    const doorH = body * (1 - share);
    const grip = c.style === "classic";
    return [
      ...(foot ? [box("dark", 0, -20, 0, w - 40, d - 60, foot)] : []),
      ...(glass
        ? [box("main", 0, -d / 2 + 10, foot, w, 20, body), box("main", 0, 0, foot, w, d - 25, 20), box("main", 0, 0, foot + body - 20, w, d - 25, 20),
           ...[-1, 1].map((s) => box("main", s * (w / 2 - 10), 0, foot, 20, d - 25, body)),
           ...range(3).map((i) => box("glass", 0, 0, foot + (body * (i + 1)) / 4, w - 40, d - 60, 10))]
        : [box("main", 0, -10, foot, w, d - 25, body)]),
      ...cells(doors, w).flatMap((x, i) => {
        const dw = w / doors - 6;
        const side = i % 2 ? -1 : 1;
        return [
          box(glass ? "glass" : "accent", x, d / 2 - 11, foot + 4, dw, 20, doorH - 8),
          grip
            ? ball("metal", x + side * dw * 0.4, d / 2 - 6, foot + doorH * (hung ? 0.15 : 0.6), 30)
            : box("metal", x + side * (dw / 2 - 40), d / 2 + 2, foot + doorH * (hung ? 0.06 : 0.55), 12, 18, Math.min(220, doorH * 0.35)),
        ];
      }),
      ...range(drawerRows).flatMap((row) => cells(drawerCols, w).flatMap((x) => {
        const dh = (body * share) / Math.max(1, drawerRows);
        const y = foot + doorH * (doors ? 1 : 0) + dh * row;
        return drawers ? [
          box("accent", x, d / 2 - 11, y + 4, w / drawerCols - 6, 20, dh - 8),
          box("metal", x, d / 2 + 2, y + dh * 0.6, Math.min(180, (w / drawerCols) * 0.4), 18, 12),
        ] : [];
      })),
      ...(top ? [box("paper", 0, 0, h - top, w + 10, d + 10, top, 4)] : []),
    ];
  },
};

const shelf: ShapeDef = {
  params: [{ key: "shelves", label: "Shelves", type: "number", min: 1, max: 10 }],
  plan: (c) => [outline(c), rect(-c.w / 2 + 25, -c.d / 2 + 15, c.w / 2 - 25, c.d / 2, thin), path([-c.w / 2 + 25, -c.d / 2 + 15, c.w / 2 - 25, c.d / 2])],
  solid(c) {
    const { w, d, h } = c;
    const n = c.num("shelves", 5);
    const step = (h - 25) / n;
    const books: Part[] = range(n).flatMap((row) =>
      range(Math.floor((w - 120) / 62)).flatMap((i) => {
        const seed = (i * 7 + row * 13) % 10;
        if (seed > 6) return [];
        const bh = Math.min(step - 60, 190 + seed * 14);
        const slot = (["accent", "paper", "dark", "wood"] as const)[(i + row) % 4];
        return bh > 60 ? [box(slot, -w / 2 + 65 + i * 62, -10, 25 + row * step, 26 + (seed % 4) * 7, d * 0.6, bh)] : [];
      }));
    return [
      ...[-1, 1].map((s) => box("main", s * (w / 2 - 12), 0, 0, 24, d, h)),
      ...range(n + 1).map((i) => box("main", 0, 0, i * step, w - 40, d - 10, 24)),
      ...(c.style === "industrial" ? [] : [box("main", 0, -d / 2 + 6, 0, w - 20, 10, h)]),
      ...books,
    ];
  },
};

/* ---------- Living ---------- */

const screenPlan = (c: Ctx): PlanShape[] => [
  rect(-c.w / 2, -20, c.w / 2, 20, { fill: "dark" }),
  round(-c.w * 0.2, -c.d / 2, c.w * 0.2, c.d / 2, 30, thin),
];
const tv: ShapeDef = {
  params: [{ key: "stand", label: "Stand", type: "flag" }],
  plan: screenPlan,
  solid: (c) => {
    const lift = c.flag("stand", true) ? 60 : 0;
    return [
      box("dark", 0, 0, lift, c.w, 40, c.h - lift, 6),
      box("screen", 0, 20, lift + 12, c.w - 24, 4, c.h - lift - 24),
      ...(lift ? [box("dark", 0, 0, 0, c.w * 0.4, c.d, 14, 5), box("dark", 0, 0, 10, 60, 30, lift)] : []),
    ];
  },
};

const lamp: ShapeDef = {
  light: 0.86,
  plan: (c) => [
    oval(0, 0, c.w / 2, c.d / 2, { fill: "accent" }), oval(0, 0, c.w * 0.2, c.d * 0.2, thin),
    path([-c.w / 2, 0, c.w / 2, 0]), path([0, -c.d / 2, 0, c.d / 2]),
  ],
  solid: (c) => {
    const shade = Math.min(300, c.h * 0.3);
    return [
      cyl("main", 0, 0, 0, c.w * 0.65, 22), cyl("main", 0, 0, 20, 22, c.h - shade * 0.6),
      { ...cyl("glow", 0, 0, c.h - shade, c.w, shade, 0.72), d: c.d },
    ];
  },
};

const rug: ShapeDef = {
  params: [{ key: "round", label: "Round", type: "flag" }],
  plan: (c) => c.flag("round", false)
    ? [oval(0, 0, c.w / 2, c.d / 2, { fill: "main", lw: 0.7 }), oval(0, 0, c.w / 2 - 110, c.d / 2 - 110, thin)]
    : [outline(c, { lw: 0.7 }), rect(-c.w / 2 + 110, -c.d / 2 + 110, c.w / 2 - 110, c.d / 2 - 110, thin), rect(-c.w / 2 + 160, -c.d / 2 + 160, c.w / 2 - 160, c.d / 2 - 160, thin)],
  solid: (c) => c.flag("round", false)
    ? [{ ...cyl("main", 0, 0, 1, c.w, c.h), d: c.d }, { ...cyl("accent", 0, 0, 2, c.w - 220, c.h), d: c.d - 220 }]
    : [box("main", 0, 0, 1, c.w, c.d, c.h), box("accent", 0, 0, 2, c.w - 220, c.d - 220, c.h), box("main", 0, 0, 3, c.w - 320, c.d - 320, c.h)],
};

const plant: ShapeDef = {
  plan: (c) => {
    const r = Math.min(c.w, c.d) / 2;
    return [
      foliage(r, 9, 0.42, { fill: "leaf" }), oval(0, 0, r * 0.38, r * 0.38, thin),
      ...range(9).map((i) => {
        const a = (i / 9) * Math.PI * 2 + 0.35;
        return path([0, 0, Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78]);
      }),
    ];
  },
  solid: (c) => {
    const pot = Math.min(c.h * 0.3, 380);
    const r = Math.min(c.w, c.d);
    return [
      cyl("main", 0, 0, 0, r * 0.4, pot, 1.3), cyl("soil", 0, 0, pot - 12, r * 0.48, 16),
      cyl("trunk", 0, 0, pot, 24, (c.h - pot) * 0.6),
      ...range(14).map((i): Part => {
        const a = (i * 137.5 * Math.PI) / 180;
        const k = i / 14;
        const reach = r * (0.34 - 0.18 * k);
        const lh = (c.h - pot) * (0.42 - 0.12 * k);
        return {
          ...ball("leaf", Math.cos(a) * reach * 0.7, Math.sin(a) * reach * 0.7, pot + (c.h - pot) * k * 0.62, r * 0.24, lh, 26),
          ry: 90 + i * 137.5, rx: 34 - 22 * k,
        };
      }),
    ];
  },
};

const tree: ShapeDef = {
  params: [{ key: "kind", label: "Tree type", type: "select", options: [["broadleaf", "Broadleaf"], ["conifer", "Conifer"], ["palm", "Palm"]] }],
  plan: (c) => {
    const r = Math.min(c.w, c.d) / 2;
    const spikes = c.str("kind", "broadleaf") !== "broadleaf";
    return [
      foliage(r, spikes ? 16 : 11, spikes ? 0.3 : 0.13, { fill: "leaf" }),
      foliage(r * 0.62, spikes ? 12 : 8, spikes ? 0.3 : 0.16, thin), oval(0, 0, r * 0.08, r * 0.08, { fill: "trunk", ...thin }),
    ];
  },
  solid: (c) => {
    const r = Math.min(c.w, c.d);
    const kind = c.str("kind", "broadleaf");
    if (kind === "conifer") {
      return [cyl("trunk", 0, 0, 0, r * 0.12, c.h * 0.3),
        ...range(4).map((i) => cyl("leaf", 0, 0, c.h * (0.14 + i * 0.2), r * (1 - i * 0.21), c.h * 0.3, 0.12))];
    }
    if (kind === "palm") {
      return [cyl("trunk", 0, 0, 0, r * 0.1, c.h * 0.88, 0.7),
        ...range(9).flatMap((i) => turn([{ ...ball("leaf", 0, r * 0.26, c.h * 0.8, r * 0.13, 40, r * 0.52), rx: 18 }], i * 40, 0, 0))];
    }
    const s = c.h * 0.42;
    return [
      cyl("trunk", 0, 0, 0, r * 0.1, c.h * 0.6, 0.6),
      ball("leaf", 0, 0, c.h * 0.4, r * 0.78, c.h * 0.6),
      ...range(6).map((i) => {
        const a = (i / 6) * Math.PI * 2;
        return ball("leaf", Math.cos(a) * r * 0.24, Math.sin(a) * r * 0.24, c.h * (0.36 + (i % 3) * 0.07), r * 0.5, s);
      }),
    ];
  },
};

const fireplace: ShapeDef = {
  light: 0.3,
  plan: (c) => [outline(c), { closed: true, fill: "dark", ...thin, pts: [
    { x: -c.w * 0.3, y: c.d / 2 }, { x: -c.w * 0.22, y: -c.d * 0.2 }, { x: c.w * 0.22, y: -c.d * 0.2 }, { x: c.w * 0.3, y: c.d / 2 }] }],
  solid: (c) => [
    ...[-1, 1].map((s) => box("main", s * c.w * 0.38, 0, 0, c.w * 0.24, c.d, c.h * 0.72)),
    box("main", 0, 0, c.h * 0.6, c.w, c.d, c.h * 0.4), box("dark", 0, -c.d * 0.35, 0, c.w * 0.54, c.d * 0.28, c.h * 0.6),
    box("accent", 0, 20, c.h * 0.62, c.w + 80, c.d + 60, 60, 8), box("dark", 0, 0, 0, c.w * 0.54, c.d, 30),
    ...[-1, 0, 1].map((i) => cyl("trunk", i * 40, c.d * 0.12, 70 + (i ? 0 : 60) - c.w * 0.17, 70, c.w * 0.34, 1, { rz: 90 })),
    ball("glow", 0, c.d * 0.1, 90, c.w * 0.26, c.h * 0.24, 90),
  ],
};

const divider: ShapeDef = {
  params: [
    { key: "slats", label: "Slats", type: "number", min: 2, max: 40 },
    { key: "solid", label: "Solid panel", type: "flag" },
  ],
  plan: (c) => c.flag("solid", false) ? [outline(c)] : [
    outline(c, { fill: "none", ...thin }),
    ...cells(c.num("slats", 12), c.w).map((x) => rect(x - c.w / c.num("slats", 12) / 4, -c.d / 2, x + c.w / c.num("slats", 12) / 4, c.d / 2, { fill: "main", ...thin })),
  ],
  solid: (c) => c.flag("solid", false) ? [box("main", 0, 0, 0, c.w, c.d, c.h)] : [
    box("main", 0, 0, 0, c.w, c.d, 40), box("main", 0, 0, c.h - 40, c.w, c.d, 40),
    ...cells(c.num("slats", 12), c.w).map((x) => box("main", x, 0, 30, c.w / c.num("slats", 12) / 2, c.d * 0.8, c.h - 60)),
  ],
};

/* ---------- Kitchen and appliances ---------- */

const applianceDoor = (c: Ctx, y: number, h: number): Part[] => [
  box("main", 0, c.d / 2 - 14, y, c.w - 8, 28, h, 6),
  box("metal", 0, c.d / 2 + 24, y + h - 70, c.w * 0.72, 18, 18), 
];
const fridge: ShapeDef = {
  params: [{ key: "doors", label: "Doors", type: "number", min: 1, max: 4 }],
  plan: (c) => [outline(c), path([-c.w / 2, c.d / 2 - 60, c.w / 2, c.d / 2 - 60]), path([-c.w / 2, -c.d / 2, c.w / 2, c.d / 2 - 60]), path([c.w / 2, -c.d / 2, -c.w / 2, c.d / 2 - 60])],
  solid: (c) => {
    const n = c.num("doors", 2);
    const cols = n > 2 ? 2 : 1;
    const top = c.h * 0.62;
    return [
      box("main", 0, -30, 30, c.w, c.d - 60, c.h - 30, 8), box("dark", 0, -30, 0, c.w - 40, c.d - 100, 30),
      ...cells(cols, c.w).flatMap((x, i) => {
        const s = cols > 1 ? (i ? -1 : 1) : 1;
        const dw = c.w / cols - 8;
        const split = n > 1 ? [[30, c.h - top - 6], [30 + c.h - top, top - 36]] : [[30, c.h - 36]];
        return split.flatMap(([y, h]) => [box("main", x, c.d / 2 - 30, y, dw, 54, h, 8), box("metal", x + s * (dw / 2 - 45), c.d / 2 + 16, y + h * 0.25, 20, 24, h * 0.5)]);
      }),
    ];
  },
};
const burners = (c: Ctx) => [[-1, -1, 0.15], [1, -1, 0.11], [-1, 1, 0.11], [1, 1, 0.15]].map(([sx, sy, r]) => ({ x: sx * c.w * 0.23, y: sy * c.d * 0.2 - c.d * 0.03, r: r * Math.min(c.w, c.d) }));
const stove: ShapeDef = {
  params: [{ key: "oven", label: "Oven below", type: "flag" }],
  plan: (c) => [outline(c), ...burners(c).flatMap((b) => [oval(b.x, b.y, b.r, b.r, thin), oval(b.x, b.y, b.r * 0.4, b.r * 0.4, thin)]), ...cells(4, c.w * 0.7).map((x) => oval(x, c.d * 0.43, 14, 14, thin))],
  solid: (c) => {
    const tall = c.flag("oven", true) && c.h > 300;
    return [
      ...(tall ? [box("main", 0, -15, 0, c.w, c.d - 30, c.h - 30, 4), box("dark", 0, c.d / 2 - 14, c.h * 0.16, c.w * 0.86, 28, c.h * 0.55, 6), box("metal", 0, c.d / 2 + 24, c.h * 0.74, c.w * 0.74, 18, 18)] : []),
      box("dark", 0, 0, tall ? c.h - 30 : 0, c.w, c.d, tall ? 30 : c.h * 0.6, 4),
      ...burners(c).flatMap((b) => [cyl("metal", b.x, b.y, c.h - 4, b.r * 1.9, 8), cyl("dark", b.x, b.y, c.h, b.r * 1.1, 14)]),
      ...(tall ? cells(4, c.w * 0.7).map((x) => cyl("metal", x, c.d / 2 - 6, c.h * 0.84, 40, 24, 1, { rx: 90 })) : []),
    ];
  },
};
const oven: ShapeDef = {
  plan: (c) => [outline(c), path([-c.w / 2, c.d / 2 - 40, c.w / 2, c.d / 2 - 40]), rect(-c.w * 0.36, -c.d * 0.34, c.w * 0.36, c.d * 0.3, { ...thin, dash: true })],
  solid: (c) => [box("main", 0, -10, 0, c.w, c.d - 20, c.h, 5), box("dark", 0, c.d / 2 - 10, c.h * 0.1, c.w * 0.88, 20, c.h * 0.6, 5), box("screen", 0, c.d / 2 - 4, c.h * 0.8, c.w * 0.3, 14, c.h * 0.1), box("metal", 0, c.d / 2 + 24, c.h * 0.71, c.w * 0.76, 16, 16)],
};
const microwave: ShapeDef = {
  plan: (c) => [outline(c), path([c.w * 0.24, -c.d / 2, c.w * 0.24, c.d / 2]), rect(-c.w * 0.42, -c.d * 0.34, c.w * 0.16, c.d * 0.34, thin)],
  solid: (c) => [box("main", 0, 0, 0, c.w, c.d, c.h, 10), box("dark", -c.w * 0.12, c.d / 2, c.h * 0.12, c.w * 0.66, 10, c.h * 0.76, 4), box("screen", c.w * 0.36, c.d / 2, c.h * 0.66, c.w * 0.18, 10, c.h * 0.16), box("metal", c.w * 0.21, c.d / 2 + 18, c.h * 0.2, 12, 14, c.h * 0.6)],
};
const dishwasher: ShapeDef = {
  plan: (c) => [outline(c), path([-c.w / 2, c.d / 2 - 30, c.w / 2, c.d / 2 - 30]), round(-c.w * 0.36, -c.d * 0.38, c.w * 0.36, c.d * 0.32, 60, thin), path([-c.w * 0.36, -c.d * 0.03, c.w * 0.36, -c.d * 0.03]), path([0, -c.d * 0.38, 0, c.d * 0.32])],
  solid: (c) => [box("main", 0, -14, 60, c.w, c.d - 28, c.h - 60), box("dark", 0, -40, 0, c.w - 20, c.d - 100, 60), ...applianceDoor(c, 64, c.h - 70)],
};
const washer: ShapeDef = {
  plan: (c) => [outline(c), oval(0, 0, c.w * 0.36, c.d * 0.36, thin), oval(0, 0, c.w * 0.12, c.d * 0.12, thin), path([-c.w / 2, c.d / 2 - 40, c.w / 2, c.d / 2 - 40])],
  solid: (c) => [box("main", 0, 0, 0, c.w, c.d, c.h, 12), cyl("metal", 0, c.d / 2, c.h * 0.18, c.w * 0.62, 30, 1, { rx: 90 }), cyl("dark", 0, c.d / 2 + 8, c.h * 0.23, c.w * 0.48, 30, 1, { rx: 90 }), box("screen", c.w * 0.22, c.d / 2, c.h * 0.86, c.w * 0.36, 8, c.h * 0.07)].map((p) => (p.rx ? { ...p, y: c.h * 0.42 - p.h / 2 } : p)),
};

const tap = (x: number, z: number, y: number): Part[] => [
  cyl("metal", x, z, y, 26, 190), cyl("metal", x, z + 60, y + 178, 22, 130, 1, { rx: 90 }), cyl("metal", x + 40, z, y, 18, 50),
].map((p) => (p.rx ? { ...p, y: y + 178 - 65 } : p));

const kitchenSink: ShapeDef = {
  params: [
    { key: "bowls", label: "Bowls", type: "number", min: 1, max: 2 },
    { key: "cabinet", label: "Cabinet below", type: "flag" },
  ],
  plan: (c) => {
    const n = c.num("bowls", 1);
    return [
      outline(c, { fill: "paper" }),
      ...cells(n, c.w * 0.86).map((x) => round(x - (c.w * 0.4) / n, -c.d * 0.24, x + (c.w * 0.4) / n, c.d * 0.36, 50, { fill: "white", ...thin })),
      ...cells(n, c.w * 0.86).map((x) => oval(x, c.d * 0.06, 22, 22, thin)),
      path([0, -c.d * 0.38, 0, -c.d * 0.02], { lw: 1.4 }), oval(0, -c.d * 0.38, 26, 26, { fill: "metal", ...thin }),
    ];
  },
  solid: (c) => {
    const n = c.num("bowls", 1);
    const under = c.flag("cabinet", true);
    const y = under ? c.h - 35 : c.h * 0.5;
    return [
      ...(under ? cabinet.solid({ ...c, h: c.h - 35 }).filter((p) => p.m !== "paper") : []),
      box("paper", 0, 0, y, c.w, c.d, 35, 4),
      ...cells(n, c.w * 0.86).flatMap((x) => [box("metal", x, c.d * 0.06, y + 20, (c.w * 0.8) / n, c.d * 0.6, 18, 8), box("dark", x, c.d * 0.06, y + 30, (c.w * 0.8) / n - 40, c.d * 0.6 - 40, 9, 4)]),
      ...tap(0, -c.d * 0.36, y + 35),
    ];
  },
};

const counter: ShapeDef = {
  params: [
    { key: "doors", label: "Doors", type: "number", min: 0, max: 8 },
    { key: "drawers", label: "Drawers", type: "number", min: 0, max: 8 },
    { key: "overhang", label: "Seating overhang", type: "number", min: 0, max: 500, step: 10 },
  ],
  plan: (c) => {
    const over = c.num("overhang", 0);
    return [
      outline(c, { fill: "paper" }), path([-c.w / 2, c.d / 2 - 25, c.w / 2, c.d / 2 - 25]),
      ...(over ? [path([-c.w / 2, -c.d / 2 + over, c.w / 2, -c.d / 2 + over], { dash: true })] : []),
    ];
  },
  solid: (c) => {
    const over = c.num("overhang", 0);
    return [
      ...move(cabinet.solid({ ...c, d: c.d - over - 20, h: c.h - 40, flag: (k, f) => (k === "top" || k === "hanging" ? false : c.flag(k, f)) }), 0, over / 2 - 10),
      box("paper", 0, 0, c.h - 40, c.w, c.d, 40, 4),
    ];
  },
};

/* ---------- Bathroom ---------- */

const toilet: ShapeDef = {
  plan: (c) => [
    round(-c.w / 2, -c.d / 2, c.w / 2, -c.d / 2 + c.d * 0.27, 30, { fill: "white" }),
    { closed: true, fill: "white", pts: [
      { x: -c.w * 0.36, y: -c.d * 0.23 }, { x: c.w * 0.36, y: -c.d * 0.23 },
      ...arcPts({ x: 0, y: 0 }, 1, 0, 180, 12).map((p) => ({ x: p.x * c.w * 0.46, y: c.d * 0.12 + p.y * c.d * 0.38 }))] },
    oval(0, c.d * 0.13, c.w * 0.3, c.d * 0.26, thin),
  ],
  solid: (c) => [
    box("main", 0, -c.d / 2 + c.d * 0.13, c.h * 0.48, c.w, c.d * 0.24, c.h * 0.5, 25), box("main", 0, -c.d / 2 + c.d * 0.13, c.h * 0.96, c.w + 10, c.d * 0.26, 25, 10),
    box("main", 0, -c.d * 0.1, 0, c.w * 0.6, c.d * 0.62, c.h * 0.42, 40), { ...cyl("main", 0, c.d * 0.12, c.h * 0.12, c.w * 0.62, c.h * 0.36, 1.45), d: c.d * 0.5 },
    { ...cyl("white", 0, c.d * 0.12, c.h * 0.48, c.w * 0.96, 34), d: c.d * 0.74 }, cyl("metal", 0, -c.d / 2 + c.d * 0.13, c.h * 0.98, 40, 24),
  ],
};
const basin: ShapeDef = {
  params: [{ key: "pedestal", label: "Pedestal", type: "flag" }],
  plan: (c) => [round(-c.w / 2, -c.d / 2, c.w / 2, c.d / 2, c.d * 0.4, { fill: "white" }), oval(0, c.d * 0.08, c.w * 0.38, c.d * 0.32, thin), oval(0, c.d * 0.04, 16, 16, thin), path([0, -c.d * 0.42, 0, -c.d * 0.12], { lw: 1.4 })],
  solid: (c) => [
    ...(c.flag("pedestal", true) ? [cyl("main", 0, -c.d * 0.1, 0, c.w * 0.32, c.h - 150, 0.8)] : []),
    box("main", 0, 0, c.h - 160, c.w, c.d, 160, 60), { ...cyl("dark", 0, c.d * 0.08, c.h - 4, c.w * 0.72, 6), d: c.d * 0.6 }, { ...cyl("white", 0, c.d * 0.08, c.h - 2, c.w * 0.68, 6), d: c.d * 0.56 }, ...tap(0, -c.d * 0.38, c.h),
  ],
};
const vanity: ShapeDef = {
  params: [
    { key: "basins", label: "Basins", type: "number", min: 1, max: 2 },
    { key: "doors", label: "Doors", type: "number", min: 0, max: 6 },
    { key: "drawers", label: "Drawers", type: "number", min: 0, max: 6 },
  ],
  plan: (c) => [outline(c, { fill: "paper" }), ...cells(c.num("basins", 1), c.w).flatMap((x) => [oval(x, c.d * 0.06, Math.min(230, c.w * 0.34), c.d * 0.32, { fill: "white", ...thin }), path([x, -c.d * 0.42, x, -c.d * 0.1], { lw: 1.4 })])],
  solid: (c) => [
    ...cabinet.solid({ ...c, h: c.h - 130 }), box("paper", 0, 0, c.h - 130, c.w, c.d, 30, 4),
    ...cells(c.num("basins", 1), c.w).flatMap((x) => [{ ...cyl("white", x, c.d * 0.06, c.h - 100, Math.min(380, c.w * 0.55), 100, 1.18), d: c.d * 0.6 }, { ...cyl("dark", x, c.d * 0.06, c.h - 2, Math.min(390, c.w * 0.56), 4), d: c.d * 0.62 }, ...tap(x, -c.d * 0.4, c.h - 100)]),
  ],
};
const bathtub: ShapeDef = {
  params: [{ key: "freestanding", label: "Freestanding", type: "flag" }],
  plan: (c) => {
    const free = c.flag("freestanding", false);
    return [soft(c, free ? c.d / 2 : 40, { fill: "white" }), round(-c.w / 2 + 70, -c.d / 2 + 70, c.w / 2 - 70, c.d / 2 - 70, c.d * 0.34, thin), oval(-c.w / 2 + 200, 0, 25, 25, thin), oval(-c.w / 2 + 35, 0, 20, 20, thin)];
  },
  solid: (c) => {
    const r = c.flag("freestanding", false) ? c.d * 0.42 : 40;
    const t = 70;
    return [
      box("main", 0, 0, 0, c.w, c.d, c.h * 0.4, r * 0.5),
      ...[-1, 1].flatMap((s) => [box("main", 0, s * (c.d / 2 - t / 2), 0, c.w, t, c.h, 28), box("main", s * (c.w / 2 - t / 2), 0, 0, t, c.d, c.h, 28)]),
      box("water", 0, 0, c.h * 0.4, c.w - t * 2, c.d - t * 2, c.h * 0.35), ...tap(-c.w / 2 + 40, -c.d * 0.1, c.h),
    ];
  },
};
const shower: ShapeDef = {
  params: [{ key: "sides", label: "Glass sides", type: "select", options: [["corner", "Two sides"], ["front", "Front only"], ["none", "None"]] }],
  plan: (c) => {
    const { w, d } = c;
    const sides = c.str("sides", "corner");
    return [
      outline(c, { fill: "white" }), path([-w / 2, -d / 2, w / 2, d / 2]), path([w / 2, -d / 2, -w / 2, d / 2]), oval(0, 0, 40, 40, { fill: "white", ...thin }),
      ...(sides !== "none" ? [rect(-w / 2, d / 2 - 25, w / 2, d / 2, { fill: "glass", ...thin })] : []),
      ...(sides === "corner" ? [rect(w / 2 - 25, -d / 2, w / 2, d / 2, { fill: "glass", ...thin })] : []),
    ];
  },
  solid: (c) => {
    const { w, d, h } = c;
    const sides = c.str("sides", "corner");
    return [
      box("white", 0, 0, 0, w, d, 60, 10), cyl("metal", 0, 0, 58, 90, 6),
      ...(sides !== "none" ? [box("glass", 0, d / 2 - 12, 60, w, 10, h - 60), box("metal", 0, d / 2 - 12, h - 20, w, 20, 20), box("metal", w * 0.2, d / 2 + 14, h * 0.45, 16, 30, 300)] : []),
      ...(sides === "corner" ? [box("glass", w / 2 - 12, 0, 60, 10, d, h - 60), box("metal", w / 2 - 12, 0, h - 20, 20, d, 20)] : []),
      cyl("metal", -w * 0.2, -d / 2 + 30, 900, 24, h - 950), box("metal", -w * 0.2, -d / 2 + 140, h - 60, 24, 240, 20), cyl("metal", -w * 0.2, -d / 2 + 260, h - 85, 220, 22),
    ];
  },
};
const showerHead: ShapeDef = {
  plan: (c) => [oval(0, c.d * 0.2, c.w * 0.4, c.w * 0.4, { fill: "metal" }), path([0, -c.d / 2, 0, c.d * 0.2], { lw: 1.4 }), oval(0, c.d * 0.2, c.w * 0.2, c.w * 0.2, thin)],
  solid: (c) => [box("metal", 0, 0, c.h * 0.7, 24, c.d, 20), cyl("metal", 0, c.d * 0.25, c.h * 0.3, c.w, c.h * 0.4, 0.6)],
};
const mirror: ShapeDef = {
  params: [{ key: "round", label: "Round", type: "flag" }],
  plan: (c) => [outline(c, { fill: "mirror" }), ...cells(Math.max(2, Math.floor(c.w / 120)), c.w).map((x) => path([x - 20, c.d / 2, x + 20, -c.d / 2]))],
  solid: (c) => c.flag("round", false)
    ? [{ ...cyl("main", 0, 0, c.h / 2 - c.d / 2, c.w, c.d, 1, { rx: 90 }), d: c.h }, { ...cyl("mirror", 0, 3, c.h / 2 - c.d / 2, c.w - 30, c.d, 1, { rx: 90 }), d: c.h - 30 }]
    : [box("main", 0, 0, 0, c.w, c.d, c.h, 4), box("mirror", 0, c.d / 2, 15, c.w - 30, 4, c.h - 30)],
};
const towelRack: ShapeDef = {
  plan: (c) => [path([-c.w / 2, -c.d / 2, -c.w / 2, c.d / 2, c.w / 2, c.d / 2, c.w / 2, -c.d / 2], { lw: 1 }), path([-c.w / 2, 0, c.w / 2, 0])],
  solid: (c) => [
    ...[0.1, 0.9].map((k) => cyl("metal", 0, c.d * 0.35, c.h * k, 18, c.w, 1, { rz: 90 })).map((p) => ({ ...p, y: p.y - c.w / 2 })),
    ...[-1, 1].map((s) => box("metal", s * (c.w / 2 - 10), 0, c.h * 0.05, 16, c.d, 16)), ...[-1, 1].map((s) => box("metal", s * (c.w / 2 - 10), -c.d / 2 + 8, 0, 16, 16, c.h)),
    box("accent", c.w * 0.1, c.d * 0.35, c.h * 0.1, c.w * 0.5, 40, c.h * 0.82, 10),
  ],
};

/* ---------- Office ---------- */

const monitor: ShapeDef = { ...tv, params: undefined, solid: (c) => [box("dark", 0, 0, c.h * 0.28, c.w, 35, c.h * 0.72, 5), box("screen", 0, 18, c.h * 0.3, c.w - 20, 4, c.h * 0.68), box("metal", 0, -10, 0, 50, 25, c.h * 0.5), box("metal", 0, 0, 0, c.w * 0.4, c.d, 12, 5)] };
const computer: ShapeDef = {
  plan: (c) => [rect(-c.w / 2, -c.d / 2 + 40, c.w * 0.28, -c.d / 2 + 80, { fill: "dark" }), round(-c.w / 2 + 40, c.d * 0.12, c.w * 0.22, c.d * 0.42, 15, { fill: "main", ...thin }), rect(c.w * 0.34, -c.d / 2, c.w / 2, c.d / 2, { fill: "dark", ...thin })],
  solid: (c) => [
    ...move(monitor.solid({ ...c, w: c.w * 0.76, d: c.d * 0.4 }), -c.w * 0.11, -c.d * 0.24),
    box("main", -c.w * 0.14, c.d * 0.28, 0, c.w * 0.56, c.d * 0.26, 18, 6), box("dark", c.w * 0.42, 0, 0, c.w * 0.16, c.d, c.h * 0.86, 5), box("main", c.w * 0.25, c.d * 0.3, 0, 60, 100, 25, 12),
  ],
};

/* ---------- Outdoor ---------- */

const pool: ShapeDef = {
  plan: (c) => [soft(c, 200, { fill: "paper" }), round(-c.w / 2 + 250, -c.d / 2 + 250, c.w / 2 - 250, c.d / 2 - 250, 150, { fill: "water" }), ...range(4).map((i) => path([-c.w / 2 + 250, -c.d / 2 + 500 + i * 250, -c.w / 2 + 900, -c.d / 2 + 500 + i * 250]))],
  solid: (c) => [
    ...[-1, 1].flatMap((s) => [box("paper", 0, s * (c.d / 2 - 125), 0, c.w, 250, 120, 10), box("paper", s * (c.w / 2 - 125), 0, 0, 250, c.d - 500, 120, 10)]),
    box("water", 0, 0, 5, c.w - 500, c.d - 500, 65),
    ...[-1, 1].map((s) => cyl("metal", -c.w / 2 + 200, s * 220, 100, 40, 700)),
  ],
};
const pergola: ShapeDef = {
  params: [{ key: "slats", label: "Beams", type: "number", min: 2, max: 40 }],
  plan: (c) => [outline(c, { dash: true, fill: "none" }), ...cells(c.num("slats", 9), c.w).map((x) => rect(x - 25, -c.d / 2, x + 25, c.d / 2, { ...thin, dash: true })), ...[-1, 1].flatMap((sx) => [-1, 1].map((sy) => rect(sx * (c.w / 2 - 80) - 70, sy * (c.d / 2 - 80) - 70, sx * (c.w / 2 - 80) + 70, sy * (c.d / 2 - 80) + 70, { fill: "main" })))],
  solid: (c) => [
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => box("main", sx * (c.w / 2 - 80), sz * (c.d / 2 - 80), 0, 130, 130, c.h - 200))),
    ...[-1, 1].map((s) => box("main", 0, s * (c.d / 2 - 80), c.h - 240, c.w, 80, 140)), ...cells(c.num("slats", 9), c.w).map((x) => box("main", x, 0, c.h - 110, 50, c.d, 110)),
  ],
};
const gardenLight: ShapeDef = {
  light: 0.9,
  plan: (c) => [oval(0, 0, c.w / 2, c.d / 2, { fill: "accent" }), ...range(8).map((i) => { const a = (i / 8) * Math.PI * 2; return path([Math.cos(a) * c.w * 0.6, Math.sin(a) * c.w * 0.6, Math.cos(a) * c.w * 0.9, Math.sin(a) * c.w * 0.9]); })],
  solid: (c) => [cyl("dark", 0, 0, 0, c.w, 20), cyl("dark", 0, 0, 0, c.w * 0.45, c.h * 0.78), cyl("glow", 0, 0, c.h * 0.78, c.w * 0.75, c.h * 0.17), cyl("dark", 0, 0, c.h * 0.95, c.w, c.h * 0.05, 0.7)],
};
const parking: ShapeDef = {
  params: [{ key: "car", label: "Show car", type: "flag" }],
  plan: (c) => {
    const w = Math.min(c.w * 0.76, 1900);
    const l = Math.min(c.d * 0.88, 4600);
    return [
      outline(c, { fill: "none", dash: true }),
      ...(c.flag("car", true) ? [
        round(-w / 2, -l / 2, w / 2, l / 2, 380, { fill: "main" }), round(-w * 0.4, -l * 0.2, w * 0.4, l * 0.32, 220, thin),
        path([-w * 0.42, -l * 0.17, -w * 0.32, -l * 0.02, w * 0.32, -l * 0.02, w * 0.42, -l * 0.17]), path([-w * 0.42, l * 0.33, -w * 0.32, l * 0.22, w * 0.32, l * 0.22, w * 0.42, l * 0.33]),
        ...[-1, 1].map((s) => round(s * w * 0.55 - 60, -l * 0.17, s * w * 0.55 + 60, -l * 0.12, 20, { fill: "main", ...thin })),
      ] : []),
    ];
  },
  solid: (c) => {
    const w = Math.min(c.w * 0.76, 1900);
    const l = Math.min(c.d * 0.88, 4600);
    return [
      ...[-1, 1].map((s) => box("white", s * (c.w / 2 - 50), 0, 0, 100, c.d, 6)),
      ...(c.flag("car", true) ? [
        box("main", 0, 0, 260, w, l, 480, 190), box("glass", 0, l * 0.06, 700, w * 0.84, l * 0.5, 520, 200), box("main", 0, l * 0.07, 1190, w * 0.74, l * 0.36, 60, 28),
        ...[-1, 1].flatMap((sx) => [-1, 1].flatMap((sz) => [
          { ...cyl("dark", sx * (w / 2 - 110), sz * l * 0.31, 0, 660, 230, 1, { rz: 90 }), y: 330 - 115 }, { ...cyl("metal", sx * (w / 2 - 100), sz * l * 0.31, 0, 400, 240, 1, { rz: 90 }), y: 330 - 120 },
        ])),
        ...[-1, 1].flatMap((s) => [box("glow", s * w * 0.34, -l / 2 + 40, 560, 300, 60, 90, 25), box("accent", s * w * 0.34, l / 2 - 40, 580, 300, 60, 90, 25)]),
      ] : []),
    ];
  },
};
const hedge: ShapeDef = {
  plan: (c) => [soft(c, 120, { fill: "leaf" }), ...cells(Math.max(2, Math.floor(c.w / 350)), c.w).map((x) => oval(x, 0, Math.min(120, c.d * 0.36), Math.min(120, c.d * 0.36), thin))],
  solid: (c) => [box("leaf", 0, 0, 0, c.w, c.d, c.h, Math.min(140, c.d * 0.3))],
};

/* ---------- Architecture ---------- */

/** Steps of a stair as rectangles in plan, lowest first. */
function stairRuns(c: Ctx) {
  const { w, d } = c;
  const n = Math.max(3, Math.round(c.num("steps", 16)));
  const kind = c.str("kind", "straight");
  const steps: { x: number; y: number; w: number; d: number; level: number }[] = [];
  if (kind === "l") {
    const run = Math.min(w, d) * 0.45;
    const first = Math.max(1, Math.round((n - 1) * ((d - run) / (d - run + w - run))));
    const second = n - 1 - first;
    const t1 = (d - run) / first;
    range(first).forEach((i) => steps.push({ x: -w / 2 + run / 2, y: d / 2 - t1 * (i + 0.5), w: run, d: t1, level: i + 1 }));
    steps.push({ x: -w / 2 + run / 2, y: -d / 2 + run / 2, w: run, d: run, level: first + 1 });
    const t2 = (w - run) / Math.max(1, second);
    range(second).forEach((i) => steps.push({ x: -w / 2 + run + t2 * (i + 0.5), y: -d / 2 + run / 2, w: t2, d: run, level: first + 2 + i }));
  } else if (kind === "u") {
    const lane = w / 2 - 40;
    const landing = Math.min(lane, d * 0.4);
    const first = Math.floor((n - 1) / 2);
    const second = n - 1 - first;
    const t1 = (d - landing) / first;
    const t2 = (d - landing) / second;
    range(first).forEach((i) => steps.push({ x: -w / 2 + lane / 2, y: d / 2 - t1 * (i + 0.5), w: lane, d: t1, level: i + 1 }));
    steps.push({ x: 0, y: -d / 2 + landing / 2, w, d: landing, level: first + 1 });
    range(second).forEach((i) => steps.push({ x: w / 2 - lane / 2, y: -d / 2 + landing + t2 * (i + 0.5), w: lane, d: t2, level: first + 2 + i }));
  } else {
    const t = d / n;
    range(n).forEach((i) => steps.push({ x: 0, y: d / 2 - t * (i + 0.5), w, d: t, level: i + 1 }));
  }
  return { steps, n };
}

const stair: ShapeDef = {
  params: [
    { key: "kind", label: "Stair type", type: "select", options: [["straight", "Straight"], ["l", "L-shaped"], ["u", "U-shaped"], ["spiral", "Spiral"]] },
    { key: "steps", label: "Steps", type: "number", min: 3, max: 40 },
    { key: "rail", label: "Handrail", type: "flag" },
    { key: "open", label: "Open risers", type: "flag" },
  ],
  plan(c) {
    if (c.str("kind", "straight") === "spiral") {
      const r = Math.min(c.w, c.d) / 2;
      const n = Math.round(c.num("steps", 16));
      return [
        oval(0, 0, r, r, { fill: "main" }), oval(0, 0, r * 0.12, r * 0.12, { fill: "dark" }),
        ...range(n).map((i) => { const a = (i / n) * Math.PI * 2 * 0.92; return path([Math.cos(a) * r * 0.12, Math.sin(a) * r * 0.12, Math.cos(a) * r, Math.sin(a) * r]); }),
        { closed: false, lw: 0.9, pts: arcPts({ x: 0, y: 0 }, r * 0.6, 12, 300, 10) }, path([r * 0.6 * Math.cos(5.236) - 70, r * 0.6 * Math.sin(5.236) + 60, r * 0.6 * Math.cos(5.236), r * 0.6 * Math.sin(5.236), r * 0.6 * Math.cos(5.236) - 90, r * 0.6 * Math.sin(5.236) - 40], { lw: 0.9 }),
      ];
    }
    const { steps } = stairRuns(c);
    const line = steps.flatMap((s) => [s.x, s.y]);
    const [lx, ly, px, py] = [line[line.length - 2], line[line.length - 1], line[line.length - 4], line[line.length - 3]];
    const a = Math.atan2(ly - py, lx - px);
    const head = (o: number) => [lx - 130 * Math.cos(a + o), ly - 130 * Math.sin(a + o)];
    return [
      ...steps.map((s) => rect(s.x - s.w / 2, s.y - s.d / 2, s.x + s.w / 2, s.y + s.d / 2, { fill: "main", lw: 0.7 })),
      path(line, { lw: 0.9 }), oval(steps[0].x, steps[0].y, 28, 28, { fill: "dark", ...thin }), path([...head(0.45), lx, ly, ...head(-0.45)], { lw: 0.9 }),
    ];
  },
  solid(c) {
    const open = c.flag("open", false);
    const rail = c.flag("rail", true);
    if (c.str("kind", "straight") === "spiral") {
      const r = Math.min(c.w, c.d) / 2;
      const n = Math.round(c.num("steps", 16));
      const wedge = (Math.PI * 2 * 0.92 * r) / n;
      return [cyl("dark", 0, 0, 0, r * 0.24, c.h + 900), ...range(n).flatMap((i) => {
        const deg = (i / n) * 360 * 0.92;
        const y = (c.h * (i + 1)) / n - 50;
        return turn([{ ...box("main", r * 0.54, 0, y, r * 0.92, wedge * 0.8, 50, 6), ry: 0 }, ...(rail ? [cyl("dark", r - 25, 0, y + 50, 22, 900), box("dark", r - 25, 0, y + 940, 40, wedge * 1.25, 40)] : [])], deg, 0, 0);
      })];
    }
    const { steps, n } = stairRuns(c);
    const rise = c.h / n;
    return steps.flatMap((s) => {
      const top = rise * s.level;
      const wide = s.w >= s.d || c.str("kind", "straight") !== "l";
      const rx = wide ? s.w / 2 - 30 : 0;
      const rz = wide ? 0 : s.d / 2 - 30;
      return [
        open ? box("main", s.x, s.y, top - 50, s.w, s.d + 20, 50, 4) : box("main", s.x, s.y, Math.max(0, top - rise * 2.2), s.w, s.d, Math.min(top, rise * 2.2)),
        ...(rail && s.d < 500 && s.w < c.w * 1.01 ? [cyl("metal", s.x + rx, s.y + rz, top, 20, 900), box("wood", s.x + rx, s.y + rz, top + 890, wide ? 50 : s.w + 30, wide ? s.d + 30 : 50, 45)] : []),
      ];
    });
  },
};

const railing: ShapeDef = {
  params: [{ key: "infill", label: "Infill", type: "select", options: [["bars", "Bars"], ["glass", "Glass"], ["rails", "Horizontal rails"]] }],
  plan: (c) => [outline(c, thin), ...cells(Math.max(2, Math.round(c.w / 1000)), c.w).map((x) => rect(x - 20, -c.d / 2, x + 20, c.d / 2, { fill: "dark", ...thin }))],
  solid: (c) => {
    const kind = c.str("infill", "bars");
    return [
      box("main", 0, 0, c.h - 45, c.w, c.d, 45, 8), ...[-1, 1].map((s) => box("main", s * (c.w / 2 - 20), 0, 0, 40, 40, c.h - 40)),
      ...(kind === "glass" ? [box("glass", 0, 0, 80, c.w - 60, 12, c.h - 140)]
        : kind === "rails" ? range(5).map((i) => box("main", 0, 0, 120 + (i * (c.h - 200)) / 5, c.w - 20, 14, 14))
        : [box("main", 0, 0, 80, c.w, 24, 24), ...cells(Math.max(2, Math.round(c.w / 110)), c.w).map((x) => box("main", x, 0, 90, 14, 14, c.h - 130))]),
    ];
  },
};
const column: ShapeDef = {
  params: [
    { key: "round", label: "Round", type: "flag" },
    { key: "capital", label: "Base and capital", type: "flag" },
  ],
  plan: (c) => {
    const body = c.flag("round", false) ? [oval(0, 0, c.w / 2, c.d / 2, { fill: "main", lw: 1.4 })] : [outline(c, { lw: 1.4 })];
    return [...body, path([-c.w / 2, 0, c.w / 2, 0]), path([0, -c.d / 2, 0, c.d / 2])];
  },
  solid: (c) => {
    const cap = c.flag("capital", false) ? Math.min(180, c.h * 0.08) : 0;
    const k = cap ? 0.78 : 1;
    return [
      c.flag("round", false) ? { ...cyl("main", 0, 0, cap, c.w * k, c.h - cap * 2, cap ? 0.88 : 1), d: c.d * k } : box("main", 0, 0, cap, c.w * k, c.d * k, c.h - cap * 2),
      ...(cap ? [box("main", 0, 0, 0, c.w, c.d, cap, 12), box("main", 0, 0, c.h - cap, c.w, c.d, cap, 12)] : []),
    ];
  },
};
const elevator: ShapeDef = {
  plan: (c) => [outline(c, { lw: 1.4 }), rect(-c.w / 2 + 150, -c.d / 2 + 150, c.w / 2 - 150, c.d / 2 - 180, { fill: "white", ...thin }), path([-c.w / 2 + 150, -c.d / 2 + 150, c.w / 2 - 150, c.d / 2 - 180]), path([c.w / 2 - 150, -c.d / 2 + 150, -c.w / 2 + 150, c.d / 2 - 180]), rect(-c.w * 0.28, c.d / 2 - 90, 0, c.d / 2 - 50, { fill: "metal", ...thin }), rect(0, c.d / 2 - 90, c.w * 0.28, c.d / 2 - 50, { fill: "metal", ...thin })],
  solid: (c) => [
    ...[-1, 1].map((s) => box("main", s * (c.w / 2 - 60), 0, 0, 120, c.d, c.h)), box("main", 0, -c.d / 2 + 60, 0, c.w - 240, 120, c.h),
    ...[-1, 1].map((s) => box("main", s * (c.w * 0.39 - 30), c.d / 2 - 60, 0, c.w * 0.22 - 60, 120, c.h)), box("main", 0, c.d / 2 - 60, 2150, c.w - 240, 120, Math.max(10, c.h - 2150)),
    ...[-1, 1].map((s) => box("metal", s * c.w * 0.14, c.d / 2 - 70, 0, c.w * 0.28 - 4, 40, 2150)), box("glow", c.w * 0.36, c.d / 2 + 4, 1050, 50, 10, 110),
  ],
};
const balcony: ShapeDef = {
  plan: (c) => [outline(c), rect(-c.w / 2 + 60, -c.d / 2, c.w / 2 - 60, c.d / 2 - 60, thin)],
  solid: (c) => {
    const rail = Math.max(400, c.h - 150);
    const side = { ...c, d: 60, h: rail };
    return [
      box("main", 0, 0, -150, c.w, c.d, 150), ...move(railing.solid({ ...side, str: () => "bars" }).map((p) => ({ ...p, m: "dark" as const })), 0, c.d / 2 - 30),
      ...[-1, 1].flatMap((s) => turn(railing.solid({ ...side, w: c.d - 60, str: () => "bars" }).map((p) => ({ ...p, m: "dark" as const })), 90, s * (c.w / 2 - 30), 0)),
    ];
  },
};

/* ---------- Ceiling, electrical, plumbing ---------- */

const overhead = (c: Ctx, extra: PlanShape[] = []): PlanShape[] => [oval(0, 0, c.w / 2, c.d / 2, { dash: true, fill: "accent" }), path([-c.w * 0.35, -c.d * 0.35, c.w * 0.35, c.d * 0.35]), path([c.w * 0.35, -c.d * 0.35, -c.w * 0.35, c.d * 0.35]), ...extra];
const pendant: ShapeDef = { light: 0.1, plan: overhead, solid: (c) => {
  const shade = Math.min(c.h * 0.4, 300);
  return [cyl("dark", 0, 0, c.h - 25, 110, 25), cyl("dark", 0, 0, shade, 10, c.h - shade), cyl("main", 0, 0, 0, c.w, shade, 0.35), ball("glow", 0, 0, -shade * 0.1, c.w * 0.4)];
} };
const ceilingLight: ShapeDef = { light: -0.4, plan: overhead, solid: (c) => [{ ...cyl("main", 0, 0, c.h * 0.6, c.w, c.h * 0.4), d: c.d }, { ...cyl("glow", 0, 0, 0, c.w * 0.92, c.h * 0.6, 1.05), d: c.d * 0.92 }] };
const fan: ShapeDef = {
  params: [{ key: "blades", label: "Blades", type: "number", min: 3, max: 6 }],
  plan: (c) => [oval(0, 0, c.w / 2, c.d / 2, { dash: true, lw: THIN }), ...range(c.num("blades", 4)).flatMap((i) => spin([round(c.w * 0.08, -60, c.w * 0.48, 60, 40, { fill: "main", ...thin })], (i * 360) / c.num("blades", 4), 0, 0)), oval(0, 0, c.w * 0.09, c.w * 0.09, { fill: "dark" })],
  solid: (c) => [cyl("dark", 0, 0, c.h - 40, 140, 40), cyl("dark", 0, 0, 80, 28, c.h - 80), cyl("dark", 0, 0, 0, 210, 110, 0.8), ...range(c.num("blades", 4)).flatMap((i) => turn([box("main", c.w * 0.29, 0, 50, c.w * 0.42, 130, 12, 4)], (i * 360) / c.num("blades", 4), 0, 0))],
};
const outlet: ShapeDef = {
  params: [{ key: "sockets", label: "Sockets", type: "number", min: 1, max: 4 }],
  plan: (c) => [{ closed: true, fill: "white", pts: arcPts({ x: 0, y: -c.d / 2 }, c.w / 2, 0, 180, 12) }, path([-c.w * 0.18, -c.d / 2, -c.w * 0.18, c.d * 0.7]), path([c.w * 0.18, -c.d / 2, c.w * 0.18, c.d * 0.7])],
  solid: (c) => [box("white", 0, -c.d / 2 + 6, 0, 86 * c.num("sockets", 1), 12, 86, 5), ...cells(c.num("sockets", 1), 86 * c.num("sockets", 1)).map((x) => ({ ...cyl("dark", x, -c.d / 2 + 13, 0, 40, 4, 1, { rx: 90 }), y: 41 }))],
};
const lightSwitch: ShapeDef = {
  plan: (c) => [oval(0, 0, c.w * 0.3, c.w * 0.3, { fill: "white" }), path([0, 0, c.w * 0.5, c.d * 0.9, c.w * 0.75, c.d * 0.7], { lw: 0.9 })],
  solid: (c) => [box("white", 0, -c.d / 2 + 6, 0, 86, 12, 86, 5), box("paper", 0, -c.d / 2 + 14, 15, 40, 8, 56, 3, { rx: 5 })],
};
const breaker: ShapeDef = { plan: (c) => [outline(c), { closed: true, fill: "dark", ...thin, pts: [{ x: -c.w / 2, y: -c.d / 2 }, { x: c.w / 2, y: -c.d / 2 }, { x: -c.w / 2, y: c.d / 2 }] }], solid: (c) => [box("main", 0, 0, 0, c.w, c.d, c.h, 5), box("dark", 0, c.d / 2, c.h * 0.3, c.w * 0.7, 6, c.h * 0.4)] };
const airCon: ShapeDef = { plan: (c) => [outline(c), path([-c.w * 0.45, c.d * 0.25, c.w * 0.45, c.d * 0.25]), ...cells(3, c.w * 0.8).map((x) => path([x, c.d / 2 + 30, x, c.d / 2 + 160, x - 30, c.d / 2 + 120]))], solid: (c) => [box("main", 0, 0, 0, c.w, c.d, c.h, 40), box("dark", 0, c.d * 0.3, 10, c.w * 0.86, c.d * 0.3, 14), box("screen", c.w * 0.38, c.d / 2 - 2, c.h * 0.55, 60, 6, 18)] };
const drain: ShapeDef = { plan: (c) => [outline(c, { fill: "metal" }), oval(0, 0, c.w * 0.32, c.w * 0.32, thin), path([-c.w * 0.23, -c.w * 0.23, c.w * 0.23, c.w * 0.23]), path([c.w * 0.23, -c.w * 0.23, -c.w * 0.23, c.w * 0.23])], solid: (c) => [box("metal", 0, 0, 0, c.w, c.d, c.h), ...cells(4, c.w * 0.8).map((x) => box("dark", x, 0, c.h, 8, c.d * 0.7, 1))] };
const waterHeater: ShapeDef = { plan: (c) => [oval(0, 0, c.w / 2, c.d / 2, { fill: "main" }), oval(0, 0, c.w * 0.12, c.d * 0.12, thin), path([-c.w * 0.35, c.d * 0.35, c.w * 0.35, -c.d * 0.35])], solid: (c) => [{ ...cyl("main", 0, 0, 0, c.w, c.h - 60), d: c.d }, { ...cyl("main", 0, 0, c.h - 60, c.w, 60, 0.6), d: c.d }, box("dark", 0, c.d / 2 - 10, c.h * 0.2, 160, 40, 120, 8), cyl("metal", c.w * 0.2, 0, c.h - 60, 30, 200), cyl("metal", -c.w * 0.2, 0, c.h - 60, 30, 200)] };
const wallTap: ShapeDef = { plan: (c) => [oval(0, -c.d * 0.2, c.w * 0.4, c.w * 0.4, { fill: "metal" }), path([0, -c.d / 2, 0, c.d / 2], { lw: 1.4 })], solid: (c) => [{ ...cyl("metal", 0, 0, 0, 26, c.d, 1, { rx: 90 }), y: c.h * 0.6 - c.d / 2 }, cyl("metal", 0, c.d * 0.4, c.h * 0.2, 22, c.h * 0.4), cyl("metal", 0, c.d * 0.1, c.h * 0.6, 14, c.h * 0.3), box("metal", 0, c.d * 0.1, c.h * 0.88, 70, 14, 10)] };
const waterTank: ShapeDef = { plan: (c) => [oval(0, 0, c.w / 2, c.d / 2, { fill: "main" }), oval(0, 0, c.w * 0.4, c.d * 0.4, thin), oval(0, 0, c.w * 0.16, c.d * 0.16, thin)], solid: (c) => [{ ...cyl("main", 0, 0, 0, c.w, c.h * 0.84), d: c.d }, { ...cyl("main", 0, 0, c.h * 0.84, c.w, c.h * 0.12, 0.45), d: c.d }, cyl("dark", 0, 0, c.h * 0.95, c.w * 0.4, c.h * 0.05), ...range(4).map((i) => ({ ...cyl("main", 0, 0, c.h * (0.12 + i * 0.2), c.w + 30, 40), d: c.d + 30 }))] };

/** Roof window. The 3D view cuts the ceiling above it. */
const skylight: ShapeDef = {
  params: [{ key: "panels", label: "Panels", type: "number", min: 1, max: 8 }],
  plan: (c) => [outline(c, { fill: "glass", dash: true }), rect(-c.w / 2 + 60, -c.d / 2 + 60, c.w / 2 - 60, c.d / 2 - 60, { ...thin, dash: true }), path([-c.w / 2, -c.d / 2, c.w / 2, c.d / 2], { dash: true }), path([c.w / 2, -c.d / 2, -c.w / 2, c.d / 2], { dash: true }), ...range(c.num("panels", 1) - 1).map((i) => path([-c.w / 2 + (c.w * (i + 1)) / c.num("panels", 1), -c.d / 2, -c.w / 2 + (c.w * (i + 1)) / c.num("panels", 1), c.d / 2], { dash: true }))],
  solid: (c) => [
    ...[-1, 1].flatMap((s) => [box("main", 0, s * (c.d / 2 - 30), 0, c.w, 60, c.h), box("main", s * (c.w / 2 - 30), 0, 0, 60, c.d - 120, c.h)]),
    ...range(c.num("panels", 1) - 1).map((i) => box("main", -c.w / 2 + (c.w * (i + 1)) / c.num("panels", 1), 0, 0, 50, c.d - 120, c.h)), box("glass", 0, 0, c.h * 0.6, c.w - 120, c.d - 120, 16),
  ],
};

/* ---------- Plain volumes for custom objects ---------- */

const block: ShapeDef = {
  params: [{ key: "round", label: "Round", type: "flag" }],
  plan: (c) => [c.flag("round", false) ? oval(0, 0, c.w / 2, c.d / 2, { fill: "main" }) : outline(c), path([-c.w * 0.15, 0, c.w * 0.15, 0]), path([0, -c.d * 0.15, 0, c.d * 0.15])],
  solid: (c) => [c.flag("round", false) ? { ...cyl("main", 0, 0, 0, c.w, c.h), d: c.d } : box("main", 0, 0, 0, c.w, c.d, c.h, 6)],
};

export const SHAPES: Record<string, ShapeDef> = {
  sofa, cornerSofa, chair, stool, officeChair, bench, table, tableSet, desk, bed, bunk, cabinet, shelf,
  tv, lamp, rug, plant, tree, fireplace, divider, fridge, stove, oven, microwave, dishwasher, washer,
  kitchenSink, counter, toilet, basin, vanity, bathtub, shower, showerHead, mirror, towelRack, monitor,
  computer, pool, pergola, gardenLight, parking, hedge, stair, railing, column, elevator, balcony,
  pendant, ceilingLight, fan, outlet, lightSwitch, breaker, airCon, drain, waterHeater, wallTap,
  waterTank, skylight, block,
};

export const shapeOf = (name: string): ShapeDef => SHAPES[name] ?? block;

/** Values an object uses for the options it does not set, read from its own drawing code. */
export function defaultParams(shape: string, w: number, d: number, h: number, style: string): Record<string, ParamValue> {
  const seen: Record<string, ParamValue> = {};
  const ctx = makeCtx(w, d, h, style, {});
  const read = <T extends ParamValue>(key: string, fallback: T): T => {
    seen[key] ??= fallback;
    return fallback;
  };
  const probe = { ...ctx, num: read, str: read, flag: read };
  const def = shapeOf(shape);
  def.plan(probe);
  def.solid(probe);
  return seen;
}
