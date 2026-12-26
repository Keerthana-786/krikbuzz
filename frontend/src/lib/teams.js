// Kit colours, shared by the 3D players and the HTML badges
const KITS = {
  CC: ['#d9a322', '#1d3565'],
  MM: ['#24569a', '#d2b069'],
  BB: ['#a8262d', '#1d1c1c'],
  HH: ['#d9691f', '#221d1b'],
  KK: ['#4d2d70', '#cfa94f'],
  DD: ['#3568ad', '#b5332f'],
  JR: ['#bf4a80', '#22335a'],
  PP: ['#b32a33', '#cfcac0'],
}
export function kitFor(short) {
  const [shirt, trim] = KITS[short] || ['#3f7d4a', '#e2b553']
  return { shirt, trim }
}

/** First and second innings in every chart, 2D and 3D. Validated for colour-blind separation. */
export const SERIES = ['#c98f22', '#4f97d1']
