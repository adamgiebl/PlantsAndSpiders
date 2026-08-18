import { viewport } from '../core/canvas'
import { loadImage, loadManifest, rasterize } from '../core/assets'

export class Scene {
    constructor(manifest) {
        this.source = manifest.image
        this.image = manifest.image
        this.vignette = null
        this.bakedWidth = 0
    }

    /** The background is a 1.4MB PNG; bake it once at screen size. */
    bake() {
        if (this.bakedWidth === viewport.width) return
        this.bakedWidth = viewport.width
        this.image = rasterize(this.source, viewport.width, viewport.height)
    }

    /**
     * Baked to a bitmap rather than kept as a gradient: filling a full-screen
     * rect with a gradient evaluates it per pixel every frame, while blitting
     * the same picture is a straight copy.
     */
    buildVignette() {
        const half = document.createElement('canvas')
        half.width = Math.ceil(viewport.width / 2)
        half.height = Math.ceil(viewport.height / 2)
        const context = half.getContext('2d')

        const gradient = context.createRadialGradient(
            half.width / 2,
            half.height * 0.55,
            half.height * 0.25,
            half.width / 2,
            half.height * 0.55,
            half.height * 0.95
        )
        gradient.addColorStop(0, 'rgba(0,0,0,0)')
        gradient.addColorStop(1, 'rgba(0,0,0,0.55)')
        context.fillStyle = gradient
        context.fillRect(0, 0, half.width, half.height)
        this.vignette = half
    }

    draw(ctx) {
        this.bake()
        ctx.drawImage(this.image, 0, 0)
    }

    drawVignette(ctx) {
        if (!this.vignette) this.buildVignette()
        ctx.drawImage(this.vignette, 0, 0, viewport.width, viewport.height)
    }

    invalidate() {
        this.vignette = null
        this.bakedWidth = 0
    }
}

export const loadScene = async () => {
    const manifest = await loadManifest('scene')
    manifest.image = await loadImage(manifest.mainImageURL)
    return new Scene(manifest)
}
