// Single source of truth for the drawing surfaces.
//
// Two canvases are used: the visible one, and an off-screen "mask" that holds
// the night-time lighting. The mask is painted dark, lamps/flashes/glows carve
// bright areas into it, and it is multiplied over the scene at the end of the
// frame.

export const canvas = document.querySelector('canvas')
export const ctx = canvas.getContext('2d')

export const mask = document.createElement('canvas')
export const maskCtx = mask.getContext('2d')

export const GROUND_HEIGHT = 15

/** Anton with a condensed fallback, so canvas text survives a font failure. */
export const DISPLAY_FONT = size => `${size}px Anton, Impact, 'Arial Narrow', sans-serif`

const listeners = new Set()

export const viewport = {
    width: 0,
    height: 0,
    groundY: 0
}

const applySize = () => {
    const width = Math.max(640, window.innerWidth)
    const height = Math.max(420, window.innerHeight)

    canvas.width = width
    canvas.height = height
    // the lighting mask is deliberately half size — see Game.renderLighting
    mask.width = Math.ceil(width * 0.5)
    mask.height = Math.ceil(height * 0.5)

    viewport.width = width
    viewport.height = height
    viewport.groundY = height - GROUND_HEIGHT

    // canvas resets its context state on resize
    ctx.font = DISPLAY_FONT(30)
    ctx.textBaseline = 'alphabetic'
}

applySize()

export const onResize = callback => {
    listeners.add(callback)
    return () => listeners.delete(callback)
}

let resizeTimer = null
window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer)
    resizeTimer = window.setTimeout(() => {
        applySize()
        listeners.forEach(callback => callback(viewport))
    }, 120)
})
