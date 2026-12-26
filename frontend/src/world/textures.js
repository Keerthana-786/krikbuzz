import * as THREE from 'three'

const FONT = '"Barlow Condensed", "Arial Narrow", sans-serif'

export function canvasTexture(w, h, draw, { repeat, srgb = true } = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(canvas)
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(...repeat)
  }
  return t
}

export function drawText(ctx, text, x, y, { size, weight = 600, color = '#f4f1e8', align = 'center', maxWidth, spacing = '0px' }) {
  let px = size
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.fillStyle = color
  ctx.letterSpacing = spacing
  do ctx.font = `${weight} ${px}px ${FONT}`
  while (maxWidth && ctx.measureText(text).width > maxWidth && (px -= 4) > 12)
  ctx.fillText(text, x, y)
}

/** Seats with painted spectators: fills the stands behind the instanced 3D crowd. */
export function seatTexture() {
  return canvasTexture(
    1024,
    512,
    (c, w, h) => {
      c.fillStyle = '#10191a'
      c.fillRect(0, 0, w, h)
      const palette = ['#6e6a5f', '#8d8574', '#4d5a58', '#a58d55', '#39474a', '#7c4a3a', '#c9bfa6', '#2e4c40', '#59606b']
      const rows = 16
      for (let r = 0; r < rows; r++) {
        const y = (r * h) / rows
        c.fillStyle = 'rgba(0,0,0,.45)'
        c.fillRect(0, y, w, 6)
        for (let x = 0; x < w; x += 12) {
          if (Math.random() < 0.2) {
            c.fillStyle = '#1d3a30'
            c.fillRect(x + 1, y + 13, 9, 13)
            continue
          }
          c.fillStyle = palette[(Math.random() * palette.length) | 0]
          c.globalAlpha = 0.45 + Math.random() * 0.4
          c.fillRect(x + 1, y + 13, 9, 17)
          c.fillStyle = ['#8a6446', '#b98d68', '#5d402c'][(Math.random() * 3) | 0]
          c.beginPath()
          c.arc(x + 5.5, y + 10, 3.6, 0, 7)
          c.fill()
          c.globalAlpha = 1
        }
      }
    },
    { repeat: [26, 1] }
  )
}

export function pitchTexture() {
  return canvasTexture(256, 2048, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, 0)
    g.addColorStop(0, '#9c8a5e')
    g.addColorStop(0.5, '#c3ab7c')
    g.addColorStop(1, '#9c8a5e')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    for (let i = 0; i < 9000; i++) {
      c.fillStyle = Math.random() < 0.5 ? 'rgba(88,72,40,.09)' : 'rgba(240,224,180,.09)'
      c.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 3 + Math.random() * 16)
    }
    // Footmarks and the worn good-length areas
    for (const y of [0.13, 0.32, 0.68, 0.87]) {
      for (let i = 0; i < 70; i++) {
        c.fillStyle = 'rgba(92,70,38,.07)'
        c.beginPath()
        c.ellipse(w / 2 + (Math.random() - 0.5) * 130, y * h + (Math.random() - 0.5) * 190, 6 + Math.random() * 16, 10 + Math.random() * 28, 0, 0, 7)
        c.fill()
      }
    }
  })
}

export function ribbonTexture() {
  const t = canvasTexture(
    4096,
    64,
    (c, w, h) => {
      c.fillStyle = '#0c1a14'
      c.fillRect(0, 0, w, h)
      const items = [
        ['BOUNDARYVERSE', '#e2b553'],
        ['STEP INSIDE THE GAME', '#f4f1e8'],
      ]
      const slot = w / 8
      for (let i = 0; i < 8; i++) {
        const [text, color] = items[i % 2]
        if (i % 4 === 0) {
          c.fillStyle = '#d9a941'
          c.fillRect(i * slot, 0, slot, h)
        }
        drawText(c, text, (i + 0.5) * slot, h / 2 + 3, { size: 44, weight: 700, color: i % 4 === 0 ? '#14110a' : color, spacing: '4px' })
      }
    },
    { repeat: [5, 1] }
  )
  return t
}

/** Leather grain, used as a bump map. */
export function leatherTexture() {
  return canvasTexture(
    512,
    256,
    (c, w, h) => {
      c.fillStyle = '#808080'
      c.fillRect(0, 0, w, h)
      for (let i = 0; i < 14000; i++) {
        const v = 95 + Math.random() * 70
        c.fillStyle = `rgba(${v},${v},${v},.35)`
        c.beginPath()
        c.arc(Math.random() * w, Math.random() * h, Math.random() * 1.8, 0, 7)
        c.fill()
      }
    },
    { srgb: false, repeat: [2, 2] }
  )
}

/** A flat sign, sized by its own aspect ratio. */
export function labelTexture(lines, { w = 512, h = 256, bg = null } = {}) {
  return canvasTexture(w, h, (c) => {
    if (bg) {
      c.fillStyle = bg
      c.fillRect(0, 0, w, h)
    }
    lines.forEach((l) => drawText(c, l.text, l.align === 'left' ? 24 : w / 2, l.y * h, { maxWidth: w - 32, ...l }))
  })
}

export function paintScreen(ctx, w, h, { match, station, moment }) {
  ctx.fillStyle = '#08100d'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#d9a941'
  ctx.fillRect(0, 0, w, 8)
  if (moment) {
    ctx.fillStyle = moment === 'WICKET' ? '#7d2a1c' : '#d9a941'
    ctx.fillRect(0, 0, w, h)
    drawText(ctx, moment, w / 2, h / 2 + 14, { size: 300, weight: 700, color: moment === 'WICKET' ? '#fff3ea' : '#14110a', maxWidth: w - 60 })
    return
  }
  if (station === 'cinema') {
    drawText(ctx, 'CRICKET CINEMA', w / 2, h * 0.45, { size: 150, weight: 700, maxWidth: w - 80, spacing: '6px' })
    drawText(ctx, 'NOW SHOWING BELOW', w / 2, h * 0.72, { size: 48, color: '#d9a941', spacing: '6px' })
    return
  }
  if (!match) {
    drawText(ctx, 'BOUNDARYVERSE', w / 2, h / 2, { size: 140, weight: 700, color: '#e2b553', maxWidth: w - 80 })
    return
  }
  const s = match.score
  drawText(ctx, `${match.team_a_short} v ${match.team_b_short}`, 40, 70, { size: 58, align: 'left', color: '#a9b0a6' })
  drawText(ctx, match.status === 'live' ? `INNINGS ${match.current_innings}` : match.status === 'completed' ? 'RESULT' : 'UPCOMING', w - 40, 70, { size: 48, align: 'right', color: '#d9a941' })
  drawText(ctx, match.batting_team.toUpperCase(), 40, 165, { size: 66, align: 'left', maxWidth: w - 80 })
  drawText(ctx, `${s.runs}/${s.wickets}`, 40, 305, { size: 220, weight: 700, align: 'left' })
  drawText(ctx, `${s.overs}`, w - 40, 280, { size: 110, align: 'right' })
  drawText(ctx, 'OVERS', w - 40, 355, { size: 40, align: 'right', color: '#a9b0a6' })
  const foot = match.result_text || (s.target ? `TARGET ${s.target}   NEED ${s.required_runs} OFF ${s.balls_remaining}` : `RUN RATE ${s.run_rate.toFixed(2)}`)
  drawText(ctx, foot.toUpperCase(), w / 2, h - 50, { size: 56, color: '#e2b553', maxWidth: w - 80 })
}
