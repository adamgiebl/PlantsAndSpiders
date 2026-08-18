import { viewport } from '../core/canvas'
import { loadImage, loadManifest, makeGlowSprite } from '../core/assets'
import { audioPlayer } from '../audio/AudioPlayer'
import { fx } from '../fx/fx'
import { clamp } from '../core/helpers'

/**
 * A hanging lamp. Its cone is drawn into the lighting mask rather than the
 * scene, so shooting one out genuinely darkens that stretch of the garden.
 */
export class Lamp {
    constructor({ id, x, width, height, image, color, lightWidth, count, turnOnAt }) {
        this.id = id
        this.x = x
        this.y = 0
        this.width = width
        this.height = height
        this.image = image
        this.color = color
        this.lightWidth = lightWidth
        this.count = count
        this.turnOnAt = turnOnAt

        this.on = false
        this.broken = false
        this.repairTimer = 0
        this.flicker = 0
        this.intensity = 0
    }

    get centerX() {
        return this.x + this.width / 2
    }

    update(dt, { time, power, canRepair }) {
        if (!this.on && time >= this.turnOnAt && !this.broken) {
            this.on = true
            this.flicker = 0.7
            audioPlayer.play('shell', { volume: 0.25 })
        }

        if (this.broken && canRepair) {
            this.repairTimer -= dt
            if (this.repairTimer <= 0) {
                this.broken = false
                this.on = true
                this.flicker = 1
                audioPlayer.play('shell', { volume: 0.4 })
                fx.ring(this.centerX, this.height, 30, { color: 'rgba(255,244,190,0.9)', life: 0.5 })
            }
        }

        this.flicker = Math.max(0, this.flicker - dt * 2)
        const target = this.on && !this.broken ? power : 0
        this.intensity += (target - this.intensity) * Math.min(1, dt * 6)
    }

    shoot() {
        if (this.broken) return false
        this.broken = true
        this.on = false
        this.repairTimer = 9
        audioPlayer.play('glass')
        fx.kick(6)
        fx.burst(this.centerX, this.height, 26, {
            colors: ['#fff7cf', '#c8c1a0', '#8f8a70'],
            speed: [80, 380],
            size: [2, 6],
            life: [0.4, 1]
        })
        return true
    }

    /** Clickable box is the lamp housing itself. */
    get bounds() {
        return { x: this.x, y: this.y, width: this.width, height: this.height }
    }

    drawBody(ctx) {
        ctx.save()
        if (this.broken) ctx.globalAlpha = 0.75
        ctx.drawImage(this.image, this.x, this.y, this.width, this.height)
        ctx.restore()
    }

    /** Traces the cone this lamp throws down the room. */
    cone(context) {
        const offset = 10
        const perspective = 40
        const bottom = viewport.height

        context.beginPath()
        context.moveTo(this.x + offset, this.y + this.height)
        if (this.id === 0) {
            context.lineTo(this.x - this.lightWidth, bottom - 65)
            context.lineTo(this.x - this.lightWidth - perspective, bottom)
        } else {
            context.lineTo(this.x - this.lightWidth, bottom)
        }
        if (this.id === this.count - 1) {
            context.lineTo(this.x + this.width + this.lightWidth + perspective, bottom)
            context.lineTo(this.x + this.width + this.lightWidth, bottom - 65)
        } else {
            context.lineTo(this.x + this.width + this.lightWidth, bottom)
        }
        context.lineTo(this.x + this.width - offset, this.y + this.height)
        context.closePath()
    }

    get strength() {
        return clamp(this.intensity * (1 - this.flicker * 0.5 * Math.random()), 0, 1)
    }

    /** Erases the cone out of the night sheet (see Game.renderLighting). */
    drawLight(maskCtx) {
        const strength = this.strength
        if (strength <= 0.02) return

        maskCtx.globalAlpha = strength * 0.94
        maskCtx.fillStyle = '#000'
        this.cone(maskCtx)
        maskCtx.fill()

        const hotspot = this.width * 0.9
        maskCtx.globalAlpha = strength
        maskCtx.drawImage(BULB_GLOW, this.centerX - hotspot, this.height - hotspot, hotspot * 2, hotspot * 2)
        maskCtx.globalAlpha = 1
    }

    /** The warm tint, added on top of the darkened frame. */
    drawWarmth(ctx) {
        const strength = this.strength
        if (strength <= 0.02) return

        ctx.globalAlpha = strength * 0.1
        ctx.fillStyle = this.color
        this.cone(ctx)
        ctx.fill()
        ctx.globalAlpha = 1
    }
}

const BULB_GLOW = makeGlowSprite(128, [255, 250, 214])

export class LampFactory {
    constructor(manifest) {
        this.manifest = manifest
    }

    createLamps(count, startDelay) {
        const { width, height, image, color, lightWidth, lightMargin } = this.manifest
        const spacing = Math.max(60, Math.min(lightMargin, (viewport.width - 160 - width * count) / Math.max(1, count - 1)))
        const totalWidth = width * count + spacing * (count - 1)
        const offset = (viewport.width - totalWidth) / 2

        return Array.from({ length: count }, (unused, i) => {
            void unused
            return new Lamp({
                id: i,
                x: offset + (width + spacing) * i,
                width,
                height,
                image,
                color,
                lightWidth,
                count,
                turnOnAt: startDelay + i * 0.45
            })
        })
    }
}

export const loadLampFactory = async () => {
    const manifest = await loadManifest('light')
    manifest.image = await loadImage(manifest.mainImageURL)
    return new LampFactory(manifest)
}
