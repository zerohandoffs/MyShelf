import { sampleArt, starterKeys } from './edition.js'
// Keys are shared with the original catalogue and saved projects.
export const hdKeys = new Set([
  'camera',
  'radio',
  'robot',
  'globe',
  'helmet',
  'astro',
  'monstera',
  'bonsai',
  'pothos',
  'orchid',
  'cactus',
  'fern',
  'classics',
  'design',
  'stack',
  'leather',
  'poetry',
  'novels',
  'jug',
  'ring',
  'knot',
  'bust',
  'horse',
  'wood-04',
  'orange',
  'lamp',
  'clock',
  'sport-02',
  'hobby-01',
  'van'
].filter(key => !sampleArt || starterKeys.has(key)))
export const hdKey = (key) => 'hd-' + key
export const hdThumb = (key) => 'thumb-hd-' + key
