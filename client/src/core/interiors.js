import { sampleArt, openArt, starterRows } from './edition.js'
// Calibration uses the original room plate's coordinates. Each row records
// opening top, front edge, recess at the back of the visible board, and slope.
// backing gives the two Y cuts inside each opening where only the back wall
// is visible. The frame, visible shelf surfaces and light strips stay rigid.
export const rooms = {
  window: {
    label: ['The window seat'],
    finish: 'oak',
    direction: 'left',
    type: 'cabinet',
    cells: [
      [252, 645],
      [667, 1133],
      [1158, 1571],
      [1593, 1672]
    ],
    shelves: [
      [39, 232, 0, 0],
      [249, 441, 1, 0],
      [458, 678, 21, -2]
    ],
    backing: [
      [83, 224],
      [275, 432],
      [474, 648]
    ],
    left: 225,
    right: 1672,
    rows: [
      [
        ['artbooks', 445, 121],
        ['poetry', 756, 111],
        ['novelStack', 908, 65],
        ['jug', 1047, 123],
        ['literature', 1357, 124],
        ['novels', 1671, 118]
      ],
      [
        ['fern', 354, 162],
        ['beach', 511, 129],
        ['essays', 840, 115],
        ['horse', 1064, 86],
        ['novels', 1238, 122],
        ['travel', 1449, 76],
        ['poetry', 1662, 117]
      ],
      [
        ['paperback', 443, 117],
        ['archive', 785, 126],
        ['basket', 990, 102],
        ['heirloom', 1356, 124],
        ['clock', 1642, 86]
      ]
    ]
  },
  sunset: {
    label: ['Late afternoon'],
    finish: 'walnut',
    direction: 'left',
    type: 'open',
    cells: [[22, 1427]],
    shelves: [
      [0, 253, 0, 0],
      [299, 530, 6, -1],
      [561, 821, 53, -5]
    ],
    backing: [
      [0, 249],
      [350, 519],
      [632, 764]
    ],
    left: 0,
    right: 1450,
    rows: [
      [
        ['pothos', 113, 219],
        ['magazines', 391, 124],
        ['jug', 650, 116],
        ['stems', 1089, 205],
        ['poetry', 1306, 132]
      ],
      [
        ['record', 193, 176],
        ['novelStack', 395, 88],
        ['camera', 394, 77, 86],
        ['novels', 785, 124],
        ['horse', 976, 90],
        ['artbooks', 1238, 121]
      ],
      [
        ['radio', 165, 122],
        ['paperback', 468, 119],
        ['bowl', 988, 67],
        ['beach', 1203, 129],
        ['fern', 1334, 182]
      ]
    ]
  },
  dusk: {
    label: ['Blue hour'],
    finish: 'walnut',
    direction: 'front',
    type: 'cabinet',
    cells: [
      [321, 1022],
      [1055, 1672]
    ],
    shelves: [
      [45, 275, 0, -2],
      [300, 518, 4, -3],
      [546, 770, 32, -3]
    ],
    backing: [
      [96, 265],
      [329, 506],
      [563, 734]
    ],
    left: 302,
    right: 1672,
    rows: [
      [
        ['literature', 561, 128],
        ['globe', 873, 167],
        ['horse', 1198, 96],
        ['heirloom', 1502, 125]
      ],
      [
        ['beach', 451, 135],
        ['novelStack', 605, 87],
        ['poetry', 883, 125],
        ['artbooks', 1264, 118],
        ['jug', 1556, 140]
      ],
      [
        ['fern', 424, 178],
        ['radio', 639, 112],
        ['archive', 921, 131],
        ['bowl', 1174, 65],
        ['magazines', 1464, 131]
      ]
    ]
  },
  paper: {
    label: ['The home library'],
    finish: 'maple',
    direction: 'right',
    type: 'cabinet',
    cells: [
      [9, 347],
      [366, 676],
      [695, 1003],
      [1019, 1332],
      [1350, 1663]
    ],
    shelves: [
      [9, 242, 0, 0],
      [255, 471, 1, 0],
      [485, 681, 15, 0],
      [695, 888, 39, 1]
    ],
    backing: [
      [55, 237],
      [280, 466],
      [503, 663],
      [706, 846]
    ],
    left: 0,
    right: 1672,
    rows: [
      [
        ['literature', 178, 104],
        ['travel', 518, 91],
        ['magazines', 851, 106],
        ['poetry', 1099, 130],
        ['bowl', 1247, 59],
        ['artbooks', 1509, 103]
      ],
      [
        ['novels', 83, 112],
        ['jug', 239, 117],
        ['essays', 519, 98],
        ['design', 789, 128],
        ['novelStack', 930, 82],
        ['heirloom', 1174, 101],
        ['paperback', 1506, 100]
      ],
      [
        ['fiction', 178, 101],
        ['beach', 468, 134],
        ['horse', 590, 85],
        ['artbooks', 850, 102],
        ['travel', 1176, 92],
        ['poetry', 1421, 109],
        ['novels', 1581, 112]
      ],
      [
        ['basket', 175, 137],
        ['magazines', 520, 106],
        ['heirloom', 849, 99],
        ['nordic', 1095, 101],
        ['stack', 1246, 77],
        ['fern', 1501, 162]
      ]
    ]
  }
}
export const photoKeys = Object.keys(rooms)
export const SX = 1920 / 1672,
  SY = 1080 / 941
export const photoItems = [
  ['paperback', 'Dog-eared paperbacks', null, 'books', 128],
  ['fern', 'Maidenhair fern', null, 'plants', 191],
  ['beach', 'Seaside photograph', null, 'art', 142],
  ['novelStack', 'Favourite novels', null, 'books', 97],
  ['jug', 'Glazed pitcher', null, 'decor', 147],
  ['artbooks', 'Art and design', null, 'books', 143],
  ['poetry', 'Poetry', null, 'books', 136],
  ['horse', 'Carved horse', null, 'figures', 113],
  ['basket', 'Woven basket', null, 'decor', 119],
  ['stems', 'Dried flowers', null, 'plants', 198],
  ['travel', 'Travel writing', null, 'books', 115],
  ['archive', 'Archive boxes', null, 'decor', 141],
  ['paris', 'Paris photograph', null, 'art', 144],
  ['magazines', 'Design journals', null, 'books', 151],
  ['bowl', 'Stoneware bowl', null, 'decor', 82],
  ['novels', 'New fiction', null, 'books', 133],
  ['heirloom', 'Old bindings', null, 'books', 139],
  ['essays', 'Essays', null, 'books', 124],
  ['fiction', 'Modern classics', null, 'books', 119],
  ['literature', 'Literature', null, 'books', 126]
]
export function photoRoom(key) {
  const p = rooms[key]
  return {
    photo: key,
    type: p.type,
    finish: p.finish,
    direction: p.direction,
    cols: p.cells.length,
    rows: p.shelves.length,
    base: true,
    depth: 9,
    thickness: 20,
    heights: [],
    divisions: [],
    shadow: 81,
    light: 72,
    warmth: 45,
    led: 0,
    focus: 14,
    grain: 19,
    match: 90
  }
}
export function photoGeometry(room) {
  const p = rooms[room.photo]
  const boards = room.boards ?? p.shelves.map((_, i) => i)
  const sections = boards.map((source, r) => {
    const start = r ? boards[r - 1] + 1 : 0
    const top = p.shelves[start][0]
    const [, front, reveal, tilt] = p.shelves[source]
    const delta = room.heights?.[r] || 0,
      previous = r ? room.heights?.[r - 1] || 0 : 0
    const y = top * SY + previous,
      lower = front * SY + delta
    const cells = p.cells.map(([l, u], c) => ({
      x: (room.mirrored ? 1672 - u : l) * SX,
      w: (u - l) * SX,
      y,
      h: lower - y,
      c,
      r
    }))
    return {
      cells,
      start,
      source,
      mirrored: room.mirrored,
      n: cells.length,
      h: lower - y,
      r,
      y,
      lower,
      floor: lower - reveal * SY * 0.44,
      tilt: tilt * SY,
      reveal: reveal * SY
    }
  })
  return { sections, outer: 0, t: 18, bottom: sections.at(-1).lower + 18 }
}
export function seat(row, x, depth = 44) {
  return (
    row.floor +
    ((row.tilt || 0) * (row.mirrored ? 1920 - x : x)) / 1920 +
    (row.reveal || 0) * (0.44 - depth * 0.01)
  )
}
export function photoObjects(room, create, layout) {
  const sections = photoGeometry(room).sections
  const upright = new Set([
    'artbooks',
    'novels',
    'poetry',
    'paperback',
    'essays',
    'literature',
    'magazines',
    'fiction',
    'travel',
    'heirloom',
    'design',
    'nordic'
  ])
  const list = []
  for (const [r, row] of (layout || rooms[room.photo].rows).entries()) {
    for (const [j, [key, u, height, above = 0, depth]] of row.entries()) {
      const z = depth ?? (above ? list.at(-1).recess : 27 + ((Math.round(u) + r * 9 + j * 17) % 36))
      const x = u * SX
      const o = create(key, x, seat(sections[r], x, z) - above * SY, height * SY)
      o.recess = z
      if (!openArt && upright.has(key) && !arrangements[room.arrangement]?.naturalSize) {
        o.stretch = (room.photo === 'paper' ? 68 : room.photo === 'sunset' ? 86 : 78) + ((r * 3 + j * 4) % 12)
        if (key === 'travel' || key === 'nordic') o.stretch += 10
        o.h *= 100 / o.stretch
      }
      list.push(o)
    }
  }
  return list
}

// Curated arrangements reuse the same calibrated rooms. Entries are positioned
// in the original plate coordinate system, with optional lift and shelf depth.
export const arrangements = {
  kew: {
    label: ['Kew · Walnut'],
    photo: 'sunset',
    naturalSize: true,
    settings: {
      direction: 'right',
      focus: 6,
      grain: 13,
      aperture: 22,
      distortion: 0,
      shadow: 85,
      grounding: 91,
      match: 87
    },
    get rows() {
      return sampleArt ? starterRows : arrangements.hd30.rows
    }
  },
  hd30: {
    label: ['The full collection'],
    photo: 'sunset',
    naturalSize: true,
    settings: { focus: 5, grain: 14, aperture: 24, shadow: 86, grounding: 86, match: 88 },
    rows: [
      [
        ['pothos', 114, 189, 0, 36],
        ['design', 299, 149, 0, 56],
        ['bust', 475, 169, 0, 25],
        ['astro', 640, 114, 0, 51],
        ['robot', 722, 143, 0, 41],
        ['lamp', 920, 199, 0, 58],
        ['stack', 1112, 94, 0, 30],
        ['camera', 1111, 84, 93],
        ['knot', 1244, 72, 0, 53],
        ['globe', 1350, 174, 0, 31]
      ],
      [
        ['bonsai', 125, 156, 0, 36],
        ['clock', 291, 96, 0, 56],
        ['poetry', 425, 142, 0, 25],
        ['wood-04', 552, 107, 0, 51],
        ['orange', 714, 162, 0, 41],
        ['novels', 904, 137, 0, 58],
        ['helmet', 1043, 139, 0, 30],
        ['radio', 1244, 124, 0, 51],
        ['horse', 1233, 84, 122],
        ['ring', 1384, 85, 0, 31]
      ],
      [
        ['monstera', 106, 193, 0, 36],
        ['leather', 304, 98, 0, 56],
        ['van', 310, 77, 97],
        ['jug', 437, 103, 0, 51],
        ['classics', 626, 137, 0, 41],
        ['orchid', 809, 181, 0, 58],
        ['sport-02', 967, 133, 0, 30],
        ['hobby-01', 1101, 114, 0, 51],
        ['fern', 1249, 142, 0, 53],
        ['cactus', 1372, 85, 0, 31]
      ]
    ]
  },
  voyage: {
    label: ['Travel journals'],
    photo: 'window',
    rows: [
      [
        ['novel-16', 374, 122],
        ['travel-06', 562, 134],
        ['covers-08', 755, 146],
        ['shelf-03', 935, 123],
        ['travel-21', 1071, 129],
        ['house-04', 1257, 159],
        ['novel-04', 1458, 119],
        ['artbooks', 1668, 56]
      ],
      [
        ['photo-08', 345, 135],
        ['sea-02', 536, 115],
        ['essays', 838, 111],
        ['wood-04', 1057, 94],
        ['pile-14', 1274, 84],
        ['analog-25', 1268, 79, 80],
        ['house-24', 1466, 140],
        ['ceramic-02', 1645, 114]
      ],
      [
        ['hobby-02', 343, 160],
        ['people-17', 465, 154],
        ['sea-03', 567, 93],
        ['found-05', 794, 137],
        ['novel-01', 1013, 116],
        ['artbooks', 1357, 120],
        ['clock', 1642, 86]
      ]
    ]
  },
  vinyl: {
    label: ['The listening room'],
    photo: 'sunset',
    rows: [
      [
        ['house-22', 146, 181],
        ['novel-10', 390, 145],
        ['wood-02', 614, 106],
        ['tales-01', 1075, 155],
        ['analog-01', 1286, 122]
      ],
      [
        ['record', 176, 179],
        ['analog-20', 441, 145],
        ['pile-12', 774, 84],
        ['analog-12', 780, 86, 82],
        ['shelf-15', 1118, 141],
        ['hobby-27', 1320, 181]
      ],
      [
        ['light-13', 151, 187],
        ['novel-11', 398, 155],
        ['ceramic-16', 654, 62],
        ['photo-05', 1070, 169],
        ['flowers-02', 1305, 186]
      ]
    ]
  },
  club: {
    label: ['After hours'],
    photo: 'dusk',
    rows: [
      [
        ['tin-01', 398, 158],
        ['tin-09', 524, 176],
        ['tin-04', 668, 105],
        ['novel-06', 878, 141],
        ['tech-20', 1166, 171],
        ['tech-10', 1345, 103],
        ['tech-02', 1501, 127]
      ],
      [
        ['sport-02', 431, 162],
        ['photo-30', 643, 161],
        ['people-05', 819, 159],
        ['sport-28', 947, 101],
        ['shelf-16', 1212, 150],
        ['analog-03', 1490, 147]
      ],
      [
        ['novel-17', 486, 148],
        ['fantasy-03', 728, 125],
        ['fantasy-02', 883, 169],
        ['candle-08', 1174, 157],
        ['pile-16', 1425, 109],
        ['tech-28', 1422, 84, 104]
      ]
    ]
  }
}
