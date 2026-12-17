// Each placement is [object, horizontal centre, height, optional lift, recess].
// Photographic rooms use the original 1672 px plate. Custom rooms use 1920 px.
// The full collection already uses all 30 matching originals in interiors.js.
export const openScenes = {
  kew: [
    [['design', 152, 147], ['ring', 340, 132], ['bust', 515, 180], ['stack', 721, 93],
      ['camera', 722, 89, 92], ['poetry', 933, 139], ['clock', 1072, 97], ['monstera', 1288, 199]],
    [['orange', 138, 164], ['classics', 366, 134], ['van', 579, 78], ['cactus', 903, 125],
      ['novels', 1090, 150], ['jug', 1310, 163]],
    [['pothos', 139, 199], ['leather', 365, 111], ['horse', 568, 139], ['globe', 804, 178],
      ['radio', 1036, 139], ['fern', 1294, 155]]
  ],
  voyage: [
    [['globe', 339, 158], ['classics', 515, 128], ['camera', 758, 85], ['design', 916, 124],
      ['wood-04', 1063, 109], ['pothos', 1262, 155], ['novels', 1446, 134]],
    [['stack', 362, 80], ['van', 362, 65, 79], ['jug', 544, 144], ['poetry', 770, 141],
      ['helmet', 946, 142], ['cactus', 1064, 86], ['leather', 1280, 103], ['horse', 1474, 119]],
    [['hobby-01', 371, 146], ['fern', 541, 126], ['bonsai', 805, 167], ['clock', 1019, 101],
      ['radio', 1284, 130], ['orchid', 1484, 183]]
  ],
  vinyl: [
    [['monstera', 139, 215], ['novels', 358, 176], ['jug', 533, 150], ['bust', 773, 198],
      ['poetry', 1017, 155], ['lamp', 1277, 208]],
    [['classics', 186, 155], ['clock', 437, 126], ['radio', 720, 176],
      ['stack', 1016, 117], ['camera', 1015, 91, 116], ['pothos', 1271, 195]],
    [['fern', 146, 161], ['leather', 403, 129], ['ring', 663, 164],
      ['design', 931, 185], ['knot', 1133, 100], ['globe', 1310, 195]]
  ],
  club: [
    [['lamp', 446, 193], ['classics', 711, 152], ['horse', 900, 108],
      ['bust', 1173, 180], ['leather', 1383, 118], ['globe', 1572, 162]],
    [['radio', 482, 152], ['poetry', 718, 151], ['clock', 882, 121],
      ['stack', 1186, 98], ['camera', 1186, 94, 97], ['helmet', 1380, 171], ['jug', 1557, 163]],
    [['sport-02', 437, 154], ['design', 676, 175], ['van', 906, 92],
      ['bonsai', 1210, 176], ['novels', 1410, 136], ['wood-04', 1559, 125]]
  ],
  window: [
    [['monstera', 354, 166], ['design', 532, 130], ['poetry', 773, 141], ['ring', 927, 108],
      ['clock', 1051, 94], ['classics', 1298, 133], ['orchid', 1487, 159]],
    [['bonsai', 382, 143], ['wood-04', 559, 114], ['leather', 813, 113], ['camera', 813, 68, 112],
      ['jug', 1025, 148], ['cactus', 1230, 101], ['novels', 1420, 132]],
    [['lamp', 369, 179], ['knot', 548, 107], ['stack', 797, 97], ['fern', 1014, 160],
      ['radio', 1300, 138], ['bust', 1480, 153]]
  ],
  sunset: [
    [['pothos', 152, 211], ['leather', 421, 128], ['camera', 421, 101, 127],
      ['knot', 703, 154], ['design', 1014, 166], ['orchid', 1261, 214]],
    [['bust', 156, 182], ['novels', 376, 173], ['jug', 882, 139],
      ['classics', 1121, 154], ['clock', 1341, 104]],
    [['orange', 157, 181], ['stack', 413, 117], ['van', 411, 88, 116], ['horse', 641, 125],
      ['poetry', 1004, 159], ['bonsai', 1253, 182]]
  ],
  dusk: [
    [['fern', 452, 171], ['novels', 666, 158], ['bust', 876, 185],
      ['radio', 1216, 154], ['clock', 1430, 110], ['wood-04', 1578, 148]],
    [['leather', 479, 137], ['ring', 712, 142], ['globe', 910, 179],
      ['orange', 1180, 163], ['classics', 1453, 158]],
    [['design', 473, 180], ['camera', 681, 102], ['orchid', 893, 181],
      ['helmet', 1199, 173], ['stack', 1452, 109], ['horse', 1452, 91, 108]]
  ],
  paper: [
    [['classics', 184, 161], ['orchid', 514, 191], ['poetry', 795, 153], ['clock', 946, 90],
      ['design', 1172, 177], ['leather', 1506, 127], ['camera', 1506, 86, 126]],
    [['novels', 117, 151], ['wood-04', 265, 129], ['stack', 520, 108], ['horse', 520, 86, 107],
      ['classics', 852, 151], ['bonsai', 1174, 168], ['poetry', 1508, 177]],
    [['monstera', 178, 161], ['leather', 523, 121], ['bust', 774, 146], ['ring', 919, 104],
      ['novels', 1178, 149], ['design', 1460, 143], ['cactus', 1600, 78]],
    [['design', 173, 156], ['globe', 522, 159], ['stack', 846, 97], ['van', 846, 70, 96],
      ['classics', 1176, 138], ['fern', 1502, 152]]
  ],
  studio: [
    [['pothos', 140, 219], ['design', 346, 161], ['bust', 620, 219], ['ring', 809, 137],
      ['classics', 1187, 183], ['stack', 1590, 110], ['camera', 1590, 98, 109], ['cactus', 1791, 123]],
    [['radio', 245, 180], ['novels', 639, 195], ['jug', 828, 175],
      ['leather', 1099, 108], ['van', 1099, 78, 107], ['clock', 1317, 136], ['monstera', 1678, 230]],
    [['orange', 153, 204], ['poetry', 354, 169], ['astro', 623, 206], ['robot', 799, 182],
      ['globe', 1197, 211], ['bonsai', 1657, 204]]
  ],
  collection: [
    [['robot', 157, 274], ['astro', 366, 228], ['design', 648, 219], ['globe', 1056, 323],
      ['stack', 1436, 154], ['van', 1435, 134, 153], ['wood-04', 1755, 242]],
    [['bust', 216, 337], ['camera', 469, 128], ['classics', 795, 195], ['helmet', 1177, 263],
      ['radio', 1499, 193], ['horse', 1762, 149]]
  ],
  personal: [
    [['sport-02', 143, 184], ['novels', 345, 153], ['orchid', 614, 222], ['clock', 813, 132],
      ['globe', 1097, 209], ['wood-04', 1309, 145], ['design', 1581, 161], ['astro', 1791, 182]],
    [['helmet', 207, 224], ['leather', 478, 133], ['hobby-01', 801, 201], ['poetry', 1072, 185],
      ['radio', 1452, 156], ['robot', 1737, 217]],
    [['pothos', 148, 222], ['bust', 353, 193], ['van', 721, 147], ['ring', 1076, 170],
      ['stack', 1290, 91], ['camera', 1290, 90, 90], ['classics', 1587, 141], ['cactus', 1803, 123]]
  ],
  minimal: [
    [['monstera', 264, 271], ['stack', 605, 102], ['ring', 1302, 172], ['novels', 1617, 202]],
    [['bust', 369, 255], ['knot', 601, 137], ['clock', 1374, 143], ['bonsai', 1662, 227]],
    [['radio', 246, 167], ['design', 536, 193], ['orchid', 1460, 269], ['jug', 1711, 172]]
  ],
  gallery: [
    [['bust', 200, 269], ['leather', 451, 145], ['horse', 818, 185], ['wood-04', 1097, 202], ['pothos', 1582, 260]],
    [['lamp', 225, 258], ['classics', 532, 172], ['globe', 810, 218], ['bonsai', 1281, 242], ['ring', 1658, 192]],
    [['stack', 213, 105], ['camera', 216, 94, 104], ['design', 465, 182],
      ['knot', 966, 174], ['astro', 1452, 190], ['robot', 1697, 228]]
  ],
  library: [
    [['classics', 199, 135], ['design', 526, 123], ['clock', 676, 89], ['bust', 955, 141],
      ['novels', 1272, 133], ['jug', 1417, 110], ['leather', 1712, 116]],
    [['poetry', 138, 131], ['wood-04', 277, 108], ['classics', 588, 135], ['stack', 891, 77],
      ['camera', 892, 73, 76], ['ring', 1043, 89], ['design', 1348, 128], ['fern', 1714, 134]],
    [['bonsai', 201, 141], ['leather', 571, 117], ['novels', 888, 129], ['cactus', 1038, 104],
      ['poetry', 1275, 131], ['horse', 1422, 93], ['classics', 1721, 139]],
    [['design', 200, 131], ['globe', 512, 129], ['poetry', 655, 113], ['classics', 956, 128],
      ['stack', 1340, 82], ['van', 1340, 65, 81], ['novels', 1665, 122], ['clock', 1818, 87]],
    [['leather', 206, 126], ['pothos', 578, 144], ['design', 889, 115], ['knot', 1050, 77],
      ['classics', 1341, 141], ['poetry', 1652, 127], ['ring', 1817, 108]]
  ]
}
