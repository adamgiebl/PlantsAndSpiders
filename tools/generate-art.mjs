/**
 * Fabricates the SVG art that the reworked game needs but the original
 * project never had: two extra plant stages, one spritesheet per spider
 * species, the scarecrow, and the whole icon set used by the shop.
 *
 *   npm run art
 *
 * Everything is written straight into public/ — the game loads plain .svg
 * files, so re-running this is the only build step the art has.
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const PUBLIC = join(ROOT, 'public')

const write = (relative, contents) => {
    const target = join(PUBLIC, relative)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, contents.trim() + '\n')
    console.log('  wrote', relative)
}

const round = n => Math.round(n * 100) / 100
const points = list => list.map(([x, y]) => `${round(x)},${round(y)}`).join(' ')

/* =======================================================================
 * Plants — palmate, serrated, unmistakably the plant this game is about
 * ===================================================================== */

/**
 * One serrated leaflet, base at the origin, tip at (0, -length).
 * The teeth are built by alternating an outer point on the leaflet
 * envelope with an inner notch placed slightly closer to the base, which
 * is what makes them sweep upwards the way real ones do.
 */
const leaflet = (length, width, teeth = 9) => {
    // lanceolate: tapers to a point at both the stalk and the tip, widest
    // just past the middle, which is what stops the leaf centre turning into
    // a solid blob once nine leaflets overlap there
    const A = 1.35
    const B = 1.0
    const peak = Math.pow(A / (A + B), A) * Math.pow(B / (A + B), B)
    const envelope = t => (Math.pow(t, A) * Math.pow(1 - t, B)) / peak
    const right = []

    for (let i = 0; i <= teeth; i++) {
        const t = i / teeth
        right.push([width * envelope(t), -length * t])
        if (i < teeth) {
            const inner = (i + 0.42) / teeth
            right.push([width * envelope(inner) * 0.44, -length * inner])
        }
    }

    const left = right
        .slice(0, -1)
        .reverse()
        .map(([x, y]) => [-x, y])

    return `<polygon points="${points([[0, 6], ...right, ...left])}"/>`
}

/** A full palmate leaf: an odd number of leaflets fanned around the stalk. */
const leaf = (size, leaflets = 7) => {
    const half = (leaflets - 1) / 2
    const parts = []

    for (let i = 0; i < leaflets; i++) {
        const offset = i - half
        const spread = (offset / half) * 72
        const scale = 1 - Math.pow(Math.abs(offset) / (half + 0.6), 1.5) * 0.62
        parts.push(
            `<g transform="rotate(${round(spread)})">${leaflet(size * scale, size * 0.1 * (0.7 + scale * 0.4))}</g>`
        )
    }

    return `<g class="leaf">${parts.join('')}<line x1="0" y1="0" x2="0" y2="12" stroke-width="2"/></g>`
}

const budCluster = (size, seed = 1) => {
    const blobs = []
    const rand = mulberry(seed)
    for (let i = 0; i < 13; i++) {
        const a = rand() * Math.PI * 2
        const r = Math.pow(rand(), 0.6) * size * 0.5
        const x = Math.cos(a) * r
        const y = Math.sin(a) * r * 1.45 - size * 0.1
        blobs.push(
            `<ellipse cx="${round(x)}" cy="${round(y)}" rx="${round(size * 0.2)}" ry="${round(size * 0.27)}" transform="rotate(${round(
                rand() * 60 - 30
            )} ${round(x)} ${round(y)})" fill="#1f7a15"/>`
        )
    }
    const hairs = []
    for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (rand() - 0.5) * 2.6
        const r = size * 0.4
        hairs.push(
            `<line x1="${round(Math.cos(a) * r * 0.4)}" y1="${round(Math.sin(a) * r * 0.4)}" x2="${round(
                Math.cos(a) * r * 1.15
            )}" y2="${round(Math.sin(a) * r * 1.5)}" stroke="#e6a63c" stroke-width="1.6" stroke-linecap="round"/>`
        )
    }
    return `<g>${blobs.join('')}${hairs.join('')}</g>`
}

/** Deterministic PRNG so regenerating the art gives byte-identical files. */
const mulberry = seed => {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6d2b79f5) >>> 0
        let t = Math.imul(a ^ (a >>> 15), 1 | a)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

/**
 * A plant stage. Leaves are hung off a slightly curved main stem, biggest
 * at the bottom, and (for the last stage) topped with resinous buds.
 */
const plant = ({ width, height, nodes, leafSize, sway, buds = 0, seed = 7 }) => {
    const rand = mulberry(seed)
    const cx = width / 2
    const baseY = height - 4
    const topY = height * 0.06

    const stemAt = t => {
        const y = baseY + (topY - baseY) * t
        const x = cx + Math.sin(t * 2.1) * sway * t
        return [x, y]
    }

    const stemPath = []
    for (let i = 0; i <= 24; i++) {
        const [x, y] = stemAt(i / 24)
        stemPath.push(`${i === 0 ? 'M' : 'L'}${round(x)} ${round(y)}`)
    }

    const foliage = []
    for (let i = 0; i < nodes; i++) {
        const t = 0.1 + (i / Math.max(1, nodes - 1)) * 0.82
        const [x, y] = stemAt(t)
        const scale = (1 - t * 0.45) * leafSize
        const side = i % 2 === 0 ? 1 : -1
        const tilt = side * (52 - t * 16) + (rand() - 0.5) * 14
        const count = scale > 55 ? 9 : scale > 26 ? 7 : 5
        const shade = i % 2 === 0 ? '#12a512' : '#0d8a0d'
        foliage.push(
            `<g fill="${shade}" transform="translate(${round(x)} ${round(y)}) rotate(${round(tilt)}) scale(${round(
                0.92 + rand() * 0.16
            )})">${leaf(scale, count)}</g>`
        )
    }

    // crown leaf, pointing straight up
    const [tx, ty] = stemAt(0.99)
    foliage.push(`<g transform="translate(${round(tx)} ${round(ty)})">${leaf(leafSize * 0.62, 7)}</g>`)

    // resin-heavy flower tops, small and clustered near the crown
    const flowers = []
    for (let i = 0; i < buds; i++) {
        const t = 0.5 + (i / Math.max(1, buds)) * 0.46
        const [x, y] = stemAt(t)
        flowers.push(
            `<g transform="translate(${round(x + (rand() - 0.5) * width * 0.26)} ${round(
                y - leafSize * 0.05
            )})">${budCluster(leafSize * (0.3 - t * 0.12), seed + i * 13)}</g>`
        )
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<g fill="#12a512" stroke="#0a6b0a" stroke-width="1.1" stroke-linejoin="round">
<path d="${stemPath.join(' ')}" fill="none" stroke="#0f7a0f" stroke-width="6" stroke-linecap="round"/>
<path d="${stemPath.join(' ')}" fill="none" stroke="#19a319" stroke-width="3" stroke-linecap="round"/>
${foliage.join('\n')}
${flowers.join('\n')}
</g>
</svg>`
}

/* =======================================================================
 * Spiders — one two-frame spritesheet per species
 * ===================================================================== */

/**
 * One leg, drawn as a bowed quadratic from the shoulder to the foot. The
 * control point is pushed along the outward normal so every leg arches away
 * from the body instead of cutting straight through it.
 */
const spiderLeg = (side, index, phase, cfg) => {
    const { body, span, legColor, legWidth } = cfg

    const spread = (-64 + index * 41 + Math.sin(phase + index * 1.35) * 10) * (Math.PI / 180)
    const reach = span * (index === 1 || index === 2 ? 1 : 0.82) * (1 + Math.cos(phase + index) * 0.06)

    const ax = side * body.rx * 0.6
    const ay = -body.ry * 0.2
    const fx = ax + side * Math.cos(spread) * reach
    const fy = ay + Math.sin(spread) * reach

    const dx = fx - ax
    const dy = fy - ay
    const length = Math.hypot(dx, dy) || 1
    const bend = length * 0.2
    const cx = (ax + fx) / 2 - (dy / length) * bend * side
    const cy = (ay + fy) / 2 + (dx / length) * bend * side

    return (
        `<path d="M${round(ax)} ${round(ay)} Q ${round(cx)} ${round(cy)} ${round(fx)} ${round(fy)}" ` +
        `fill="none" stroke="${legColor}" stroke-width="${legWidth}" stroke-linecap="round"/>` +
        `<circle cx="${round(fx)}" cy="${round(fy)}" r="${round(legWidth * 0.42)}" fill="${legColor}"/>`
    )
}

/** A single animation frame. The spider faces up (-y); the game rotates it. */
const spiderFrame = (cfg, phase) => {
    const { body, head, legColor, legWidth, eyes = 8, marking } = cfg
    const legs = []
    const parts = []

    for (let side = -1; side <= 1; side += 2) {
        for (let i = 0; i < 4; i++) legs.push(spiderLeg(side, i, phase, cfg))
    }

    parts.push(legs.join(''))

    // abdomen (rear), then the cephalothorax and head on top of it
    parts.push(
        `<ellipse cx="0" cy="${round(body.ry * 0.55)}" rx="${body.rx}" ry="${body.ry}" fill="${body.fill}"/>`,
        `<ellipse cx="0" cy="${round(body.ry * 0.35)}" rx="${round(body.rx * 0.62)}" ry="${round(
            body.ry * 0.5
        )}" fill="rgba(255,255,255,0.07)"/>`
    )
    if (marking) parts.push(`<g transform="translate(0 ${round(body.ry * 0.45)})">${marking}</g>`)

    parts.push(
        `<ellipse cx="0" cy="${round(-body.ry * 0.35)}" rx="${round(head.r * 0.95)}" ry="${round(
            head.r * 1.1
        )}" fill="${head.fill}"/>`
    )

    // two rows of eyes across the front of the head
    const perRow = Math.ceil(eyes / 2)
    for (let row = 0; row < 2; row++) {
        for (let i = 0; i < perRow; i++) {
            const t = perRow === 1 ? 0.5 : i / (perRow - 1)
            const ex = (t - 0.5) * head.r * (row === 0 ? 1.25 : 0.8)
            const ey = -body.ry * 0.35 - head.r * (row === 0 ? 0.5 : 0.02)
            parts.push(
                `<circle cx="${round(ex)}" cy="${round(ey)}" r="${round(head.r * (row === 0 ? 0.17 : 0.12))}" fill="${
                    cfg.eyeColor || '#f7f2d8'
                }"/>`
            )
        }
    }

    // fangs / pedipalps poking forward
    const fangY = -body.ry * 0.35 - head.r
    parts.push(
        `<path d="M${round(-head.r * 0.5)} ${round(fangY + head.r * 0.25)} q ${round(-head.r * 0.35)} ${round(
            -head.r * 0.4
        )} ${round(-head.r * 0.2)} ${round(-head.r * 0.75)}" fill="none" stroke="${legColor}" stroke-width="${round(
            legWidth * 0.75
        )}" stroke-linecap="round"/>`,
        `<path d="M${round(head.r * 0.5)} ${round(fangY + head.r * 0.25)} q ${round(head.r * 0.35)} ${round(
            -head.r * 0.4
        )} ${round(head.r * 0.2)} ${round(-head.r * 0.75)}" fill="none" stroke="${legColor}" stroke-width="${round(
            legWidth * 0.75
        )}" stroke-linecap="round"/>`
    )

    return parts.join('')
}

const spiderSheet = cfg => {
    const cell = Math.ceil(((cfg.span + cfg.body.rx) * 2.25) / 2) * 2
    const frames = [0, Math.PI]
        .map((phase, i) => `<g transform="translate(${cell * i + cell / 2} ${cell / 2})">${spiderFrame(cfg, phase)}</g>`)
        .join('\n')

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cell * 2}" height="${cell}" viewBox="0 0 ${
        cell * 2
    } ${cell}">
${frames}
</svg>`

    return { svg, cell }
}

const SPIDER_SPECIES = {
    crawler: {
        body: { rx: 26, ry: 33, fill: '#3a3a3a' },
        head: { r: 21, fill: '#1d1d1d' },
        legColor: '#131313',
        legWidth: 7,
        span: 74,
        marking:
            '<path d="M0 -16 l -10 15 l 10 12 l 10 -12 z" fill="#6e6e6e"/>' +
            '<path d="M0 13 l -7 10 l 7 9 l 7 -9 z" fill="#585858"/>'
    },
    scout: {
        body: { rx: 17, ry: 22, fill: '#8a6a15' },
        head: { r: 14, fill: '#5c460c' },
        legColor: '#4a3809',
        legWidth: 4.5,
        span: 62,
        eyeColor: '#fff6b8',
        marking: '<ellipse cx="0" cy="0" rx="8" ry="13" fill="#e0b52e"/><path d="M0 -14 v28" stroke="#8a6a15" stroke-width="2.5"/>'
    },
    bruiser: {
        body: { rx: 44, ry: 50, fill: '#4a2540' },
        head: { r: 30, fill: '#2c1526' },
        legColor: '#20101c',
        legWidth: 13,
        span: 104,
        eyeColor: '#ff6b6b',
        marking:
            '<path d="M0 -26 l -22 22 l 22 20 l 22 -20 z" fill="#7b3d6b"/>' +
            '<path d="M-26 6 q 26 16 52 0" fill="none" stroke="#8b4c7a" stroke-width="5"/>' +
            '<path d="M-20 22 q 20 12 40 0" fill="none" stroke="#8b4c7a" stroke-width="4"/>'
    },
    weaver: {
        body: { rx: 21, ry: 31, fill: '#cfcabb' },
        head: { r: 16, fill: '#8e8878' },
        legColor: '#6f6a5c',
        legWidth: 4,
        span: 92,
        eyeColor: '#2b2b2b',
        marking:
            '<path d="M-13 -14 h26 M-11 -2 h22 M-8 10 h16 M-5 21 h10" stroke="#8d8776" stroke-width="3.4" fill="none" stroke-linecap="round"/>'
    },
    spitter: {
        body: { rx: 31, ry: 36, fill: '#2f5c1f' },
        head: { r: 22, fill: '#1c3a12' },
        legColor: '#16290e',
        legWidth: 8,
        span: 78,
        eyeColor: '#c9ff4f',
        marking:
            '<ellipse cx="0" cy="4" rx="15" ry="20" fill="#79c132"/>' +
            '<ellipse cx="0" cy="4" rx="7" ry="10" fill="#d5ff6e"/>' +
            '<path d="M-15 -14 q 15 -8 30 0" fill="none" stroke="#8fd646" stroke-width="3"/>'
    },
    broodmother: {
        body: { rx: 58, ry: 66, fill: '#3d1230' },
        head: { r: 38, fill: '#210a1a' },
        legColor: '#170610',
        legWidth: 16,
        span: 128,
        eyeColor: '#ff3b3b',
        marking:
            '<path d="M0 -34 l -30 28 l 30 28 l 30 -28 z" fill="#7a1f5c"/>' +
            '<circle cx="-20" cy="14" r="8" fill="#c33f92"/><circle cx="20" cy="14" r="8" fill="#c33f92"/>' +
            '<circle cx="0" cy="34" r="7" fill="#c33f92"/><circle cx="0" cy="-6" r="9" fill="#e05fae"/>'
    }
}

/* =======================================================================
 * Icons and props
 * ===================================================================== */

const icon = (body, accent = '#7ddc4a') =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><g fill="none" stroke="${accent}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`

const ICONS = {
    damage: icon(
        '<circle cx="32" cy="32" r="6"/><circle cx="15" cy="20" r="3.4"/><circle cx="48" cy="18" r="3.4"/><circle cx="17" cy="46" r="3.4"/><circle cx="47" cy="45" r="3.4"/><circle cx="32" cy="11" r="2.6"/><circle cx="32" cy="53" r="2.6"/>',
        '#ff9d4d'
    ),
    spread: icon('<path d="M14 32h10"/><path d="M40 32h10"/><path d="M32 14v10"/><path d="M32 40v10"/><circle cx="32" cy="32" r="7"/><path d="M8 12c6 4 10 10 12 18"/><path d="M56 12c-6 4-10 10-12 18"/>', '#ffce4d'),
    magazine: icon('<rect x="20" y="14" width="24" height="36" rx="3"/><path d="M26 22h12M26 30h12M26 38h12"/>', '#c9a06a'),
    reload: icon('<path d="M50 26a19 19 0 1 0 3 12"/><path d="M52 12v14H38"/>', '#7fd6ff'),
    combo: icon('<path d="M32 8l7 15 16 2-12 11 3 16-14-8-14 8 3-16-12-11 16-2z"/>', '#ff6fd8'),
    fertilizer: icon('<path d="M32 52V26"/><path d="M32 30c-12 0-16-8-16-16 12 0 16 6 16 16z"/><path d="M32 34c12 0 16-8 16-18-12 0-16 8-16 18z"/><path d="M22 52h20"/>', '#7ddc4a'),
    yield: icon('<path d="M16 24h32l-4 26H20z"/><path d="M24 24c0-8 4-12 8-12s8 4 8 12"/><circle cx="32" cy="38" r="5"/>', '#ffd84d'),
    pot: icon('<path d="M14 22h36l-5 30H19z"/><path d="M12 14h40v8H12z"/><path d="M32 22v-8"/>', '#e08c3c'),
    thorns: icon(
        '<path d="M11 53C24 47 36 35 46 12"/><path d="M20 42l-9 2 6 7z"/><path d="M30 31l10 2-8 6z"/><path d="M36 22l-9 1 5 7z"/><path d="M44 26l9-1-6-6z"/>',
        '#9be36b'
    ),
    sprinkler: icon('<path d="M32 12v14"/><circle cx="32" cy="30" r="5"/><path d="M18 40c0 6 6 10 14 10s14-4 14-10"/><path d="M14 24c4 2 6 5 6 9M50 24c-4 2-6 5-6 9"/>', '#6fd0ff'),
    magnet: icon(
        '<path d="M18 48V30a14 14 0 0 1 28 0v18"/><path d="M18 40h11M35 40h11"/><path d="M18 48h11M35 48h11"/>',
        '#ff7f6f'
    ),
    boots: icon(
        '<path d="M22 12h12v20l14 9v9H18V30z"/><path d="M18 42h30"/><path d="M34 20h-8"/>',
        '#c8b28a'
    ),
    lamp: icon('<path d="M32 8v10"/><path d="M18 34l14-16 14 16z"/><path d="M14 50l8-14M50 50l-8-14M32 38v14"/>', '#ffe680'),
    trimmer: icon(
        '<path d="M14 12l26 30M50 12L24 42"/><circle cx="20" cy="50" r="7"/><circle cx="44" cy="50" r="7"/><path d="M32 30l4 5"/>',
        '#b9d7ff'
    ),
    turret: icon('<path d="M32 14v34"/><path d="M16 24h32"/><circle cx="32" cy="12" r="5"/><path d="M22 48l10-8 10 8"/>', '#d9c07a'),
    sap: icon('<path d="M32 10c8 12 14 19 14 27a14 14 0 0 1-28 0c0-8 6-15 14-27z"/>', '#8ee34a'),
    spore: icon('<circle cx="32" cy="32" r="12"/><path d="M32 20V8M32 56V44M20 32H8M56 32H44M23 23l-8-8M49 49l8 8M41 23l8-8M23 41l-8 8"/>', '#b18cff'),
    wave: icon('<path d="M8 38c6-10 12-10 18 0s12 10 18 0 8-8 12-4"/><path d="M8 24c6-10 12-10 18 0s12 10 18 0 8-8 12-4"/>', '#7fd6ff')
}

const scarecrow = `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="230" viewBox="0 0 150 230">
<g stroke-linecap="round">
  <path d="M75 96 V226" stroke="#6b4a24" stroke-width="12"/>
  <path d="M20 108 H130" stroke="#6b4a24" stroke-width="10"/>
  <path d="M52 92 h46 l-6 62 h-34 z" fill="#8e6b34" stroke="#5a4218" stroke-width="4"/>
  <path d="M52 100 l-30 12 M98 100 l30 12" stroke="#c9a44c" stroke-width="7"/>
  <circle cx="75" cy="56" r="34" fill="#d3ab4f" stroke="#8a6a22" stroke-width="5"/>
  <path d="M40 34 q35 -22 70 0 l-8 -14 q-27 -14 -54 0 z" fill="#7a5a1c"/>
  <path d="M30 34 h90" stroke="#7a5a1c" stroke-width="9"/>
  <circle cx="63" cy="52" r="6" fill="#241a06"/><circle cx="88" cy="52" r="6" fill="#241a06"/>
  <path d="M62 72 q13 10 26 0" fill="none" stroke="#241a06" stroke-width="4"/>
  <path d="M46 122 h58 l-4 16 h-50 z" fill="#4a4a4a" stroke="#2a2a2a" stroke-width="3"/>
  <path d="M104 128 h34" stroke="#2f2f2f" stroke-width="11"/>
  <path d="M104 128 h34" stroke="#585858" stroke-width="4"/>
</g>
</svg>`

const sapOrb = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">
<circle cx="24" cy="24" r="20" fill="#3ea511" opacity="0.35"/>
<circle cx="24" cy="24" r="13" fill="#7ee23c"/>
<circle cx="24" cy="24" r="13" fill="none" stroke="#d6ffa8" stroke-width="2"/>
<ellipse cx="19" cy="19" rx="4.5" ry="3.2" fill="#e8ffd0" opacity="0.9" transform="rotate(-35 19 19)"/>
</svg>`

const acid = `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">
<circle cx="20" cy="20" r="18" fill="#8bd63a" opacity="0.3"/>
<circle cx="20" cy="20" r="11" fill="#b6f24a"/>
<circle cx="16" cy="16" r="3" fill="#eaffc0"/>
</svg>`

const seed = `<svg xmlns="http://www.w3.org/2000/svg" width="72" height="88" viewBox="0 0 72 88">
<ellipse cx="36" cy="52" rx="26" ry="32" fill="#f3f0e2" stroke="#4b3a1c" stroke-width="4"/>
<path d="M36 26 q -16 12 -12 34 q 14 -6 12 -34z" fill="#c6b98d"/>
<path d="M36 20 q 10 -16 26 -18 q 2 18 -14 24 q -6 2 -12 -6z" fill="#31a531" stroke="#1c691c" stroke-width="3"/>
<path d="M36 20 v -4" stroke="#1c691c" stroke-width="4" stroke-linecap="round"/>
</svg>`

/* =======================================================================
 * Go
 * ===================================================================== */

console.log('Fabricating art…')

write(
    'plants/Plant5.svg',
    plant({ width: 330, height: 545, nodes: 7, leafSize: 122, sway: 18, buds: 3, seed: 11 })
)
write(
    'plants/Plant6.svg',
    plant({ width: 420, height: 680, nodes: 9, leafSize: 152, sway: 22, buds: 5, seed: 29 })
)

const spiderFrames = {}
Object.entries(SPIDER_SPECIES).forEach(([name, cfg]) => {
    const { svg, cell } = spiderSheet(cfg)
    write(`spiders/${name}.svg`, svg)
    spiderFrames[name] = { cell, frames: 2 }
})
write('manifests/spiders.json', JSON.stringify(spiderFrames, null, 4))

Object.entries(ICONS).forEach(([name, svg]) => write(`icons/${name}.svg`, svg))

write('images/Scarecrow.svg', scarecrow)
write('images/SapOrb.svg', sapOrb)
write('images/Acid.svg', acid)
write('images/SeedPod.svg', seed)

console.log('Done.')
