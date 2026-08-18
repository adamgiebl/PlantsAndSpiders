const BASE = import.meta.env.BASE_URL || '/'

/** Resolves a path inside `public/` against the deploy base (works on GH Pages). */
export const assetUrl = path => `${BASE}${String(path).replace(/^\//, '')}`

const imageCache = new Map()

export const loadImage = url => {
    const resolved = assetUrl(url)
    if (imageCache.has(resolved)) return imageCache.get(resolved)

    const promise = new Promise((resolve, reject) => {
        const image = new Image()
        image.addEventListener('load', () => resolve(image))
        image.addEventListener('error', () => reject(new Error(`Failed to load image: ${resolved}`)))
        image.src = resolved
    })

    imageCache.set(resolved, promise)
    return promise
}

export const loadManifest = name => fetch(assetUrl(`manifests/${name}.json`)).then(res => res.json())

export const loadAnimations = animations => {
    const animationsMap = new Map()
    animations.forEach(animation => {
        const spriteMap = new Map()
        animation.frames.forEach(frame => spriteMap.set(frame.name, frame.rect))
        animationsMap.set(animation.name, spriteMap)
    })
    return animationsMap
}

/**
 * Bakes an SVG (or any image) into a bitmap at the exact size it will be drawn.
 *
 * Canvas re-rasterises an SVG whenever the transform changes, so a plant that
 * sways or a spider that turns costs a full re-render every frame. Blitting a
 * pre-baked canvas instead is what keeps a busy wave at 60fps.
 */
export const rasterize = (image, width, height) => {
    const target = document.createElement('canvas')
    target.width = Math.max(1, Math.round(width))
    target.height = Math.max(1, Math.round(height))
    const context = target.getContext('2d')
    context.drawImage(image, 0, 0, target.width, target.height)
    return target
}

/** A reusable radial falloff, so lights do not build a gradient per frame. */
export const makeGlowSprite = (size = 160, color = [255, 255, 255]) => {
    const target = document.createElement('canvas')
    target.width = size
    target.height = size
    const context = target.getContext('2d')
    const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    gradient.addColorStop(0, `rgba(${color.join(',')}, 1)`)
    gradient.addColorStop(0.45, `rgba(${color.join(',')}, 0.45)`)
    gradient.addColorStop(1, `rgba(${color.join(',')}, 0)`)
    context.fillStyle = gradient
    context.fillRect(0, 0, size, size)
    return target
}
