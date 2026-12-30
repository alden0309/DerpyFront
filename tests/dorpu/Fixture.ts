// DTD: a small made-up city for Derp Theft Dorpu's tests: a grid of
// streets, one avenue, an elevated highway with a ramp at each end, a lake
// and a few buildings. (The real map lives on the server, gated.)

import type { WorldData } from "../../src/dorpu/engine/WorldData";

export function testWorld(): WorldData {
  const nodes: number[] = [];
  const roads: WorldData["roads"] = [];
  const names = ["Orange Ave", "Church St", "I-4", "Lake Test"];
  const node = (x: number, y: number, h = 0) => {
    nodes.push(x, y, h);
    return nodes.length / 3 - 1;
  };
  // a 4x4 grid of street corners, 100 m apart
  const id: number[][] = [];
  for (let i = 0; i < 4; i++) {
    id.push([]);
    for (let j = 0; j < 4; j++) id[i].push(node(i * 100, j * 100));
  }
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      if (i < 3)
        roads.push({
          a: id[i][j],
          b: id[i + 1][j],
          k: j === 1 ? "art" : "st",
          n: 1,
          p: [],
        });
      if (j < 3)
        roads.push({
          a: id[i][j],
          b: id[i][j + 1],
          k: i === 1 ? "art" : "st",
          n: 0,
          p: [i * 100 + 0.1, j * 100 + 50],
        });
    }
  }
  // the highway: up a ramp from (300, 300), along at 7 m, down to (0, 300)?
  // It runs north of the grid: from x=0 to x=300 at y=450.
  const h0 = node(0, 450, 7);
  const h1 = node(300, 450, 7);
  roads.push({ a: h0, b: h1, k: "hwy", n: 2, p: [150, 450] });
  roads.push({ a: id[0][3], b: h0, k: "ramp", n: -1, p: [] });
  roads.push({ a: id[3][3], b: h1, k: "ramp", n: -1, p: [] });
  return {
    v: 1,
    seed: 1,
    bounds: { minX: -200, minY: -200, maxX: 600, maxY: 700 },
    edge: [-200, -200, 600, -200, 600, 700, -200, 700],
    nodes,
    roads,
    names,
    // a square lake in the middle of a block
    water: [{ n: 3, p: [230, 230, 270, 230, 270, 270, 230, 270] }],
    // one building: centre (50, 50), 20 x 20, 10 m tall
    lots: [50, 50, 20, 20, 0, 10, 1],
    trees: [],
    districts: [
      {
        id: "downtown",
        name: "Downtown",
        x: 150,
        y: 150,
        p: [-50, -50, 350, -50, 350, 350, -50, 350],
      },
    ],
    pois: [],
  };
}
