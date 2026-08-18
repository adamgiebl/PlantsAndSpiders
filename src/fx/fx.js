import { randomFromRange, randomIntFromRange, clamp } from '../core/helpers'
import { viewport, DISPLAY_FONT } from '../core/canvas'
import { makeGlowSprite } from '../core/assets'

/**
 * A tiny particle / floating-text / camera-shake system. Everything here is
 * purely cosmetic — nothing in it can change the outcome of a wave.
 */
class Fx {
    constructor() {
        this.particles = []
        this.texts = []
        this.rings = []
        this.glows = []
        this.shake = { power: 0, decay: 6 }
        this.offset = { x: 0, y: 0 }
        this.fireflies = []
    }

    reset() {
        this.particles.length = 0
        this.texts.length = 0
        this.rings.length = 0
        this.glows.length = 0
        this.shake.power = 0
        this.seedFireflies()
    }

    seedFireflies() {
        this.fireflies = Array.from({ length: 26 }, () => ({
            x: randomFromRange(0, viewport.width),
            y: randomFromRange(viewport.height * 0.25, viewport.height - 40),
            phase: randomFromRange(0, Math.PI * 2),
            speed: randomFromRange(6, 20),
            drift: randomFromRange(0.3, 1.1),
            size: randomFromRange(1.2, 2.6)
        }))
    }

    burst(x, y, count, options = {}) {
        const {
            colors = ['#ffffff'],
            speed = [60, 260],
            size = [2, 5],
            life = [0.3, 0.8],
            gravity = 900,
            drag = 0.9,
            spread = Math.PI * 2,
            angle = 0
        } = options

        for (let i = 0; i < count; i++) {
            const a = angle + randomFromRange(-spread / 2, spread / 2)
            const v = randomFromRange(speed[0], speed[1])
            this.particles.push({
                x,
                y,
                vx: Math.cos(a) * v,
                vy: Math.sin(a) * v,
                size: randomFromRange(size[0], size[1]),
                life: randomFromRange(life[0], life[1]),
                maxLife: 0,
                color: colors[randomIntFromRange(0, colors.length - 1)],
                gravity,
                drag
            })
            const p = this.particles[this.particles.length - 1]
            p.maxLife = p.life
        }
    }

    text(x, y, value, options = {}) {
        const { color = '#ffffff', size = 26, life = 1.1, rise = 62, weight = '' } = options
        this.texts.push({ x, y, value, color, size, life, maxLife: life, rise, weight })
    }

    ring(x, y, radius, options = {}) {
        const { color = 'rgba(255,255,255,0.8)', life = 0.35, width = 3, grow = 1.9 } = options
        this.rings.push({ x, y, radius, color, life, maxLife: life, width, grow })
    }

    /** A short-lived light source drawn into the lighting mask. */
    glow(x, y, radius, options = {}) {
        const { life = 0.12 } = options
        this.glows.push({ x, y, radius, life, maxLife: life })
    }

    kick(power) {
        this.shake.power = Math.min(34, this.shake.power + power)
    }

    update(dt) {
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i]
            p.life -= dt
            if (p.life <= 0) {
                this.particles.splice(i, 1)
                continue
            }
            p.vy += p.gravity * dt
            p.vx *= Math.pow(p.drag, dt * 60)
            p.x += p.vx * dt
            p.y += p.vy * dt
        }

        for (let i = this.texts.length - 1; i >= 0; i--) {
            const t = this.texts[i]
            t.life -= dt
            if (t.life <= 0) this.texts.splice(i, 1)
            else t.y -= t.rise * dt
        }

        for (let i = this.rings.length - 1; i >= 0; i--) {
            const r = this.rings[i]
            r.life -= dt
            if (r.life <= 0) this.rings.splice(i, 1)
        }

        for (let i = this.glows.length - 1; i >= 0; i--) {
            const g = this.glows[i]
            g.life -= dt
            if (g.life <= 0) this.glows.splice(i, 1)
        }

        if (this.shake.power > 0) {
            this.shake.power = Math.max(0, this.shake.power - this.shake.decay * dt * 10)
            this.offset.x = randomFromRange(-1, 1) * this.shake.power
            this.offset.y = randomFromRange(-1, 1) * this.shake.power * 0.6
        } else {
            this.offset.x = 0
            this.offset.y = 0
        }

        const t = performance.now() / 1000
        this.fireflies.forEach(f => {
            f.x += Math.cos(t * f.drift + f.phase) * f.speed * dt
            f.y += Math.sin(t * f.drift * 0.7 + f.phase) * f.speed * 0.6 * dt
            if (f.x < -20) f.x = viewport.width + 20
            if (f.x > viewport.width + 20) f.x = -20
        })
    }

    drawFireflies(ctx) {
        const t = performance.now() / 1000
        ctx.save()
        this.fireflies.forEach(f => {
            const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.4 + f.phase))
            ctx.globalAlpha = pulse * 0.75
            ctx.fillStyle = '#d9ff8a'
            ctx.beginPath()
            ctx.arc(f.x, f.y, f.size, 0, Math.PI * 2)
            ctx.fill()
        })
        ctx.restore()
    }

    /** Particles and rings sit in the world, so the lighting pass tints them. */
    draw(ctx) {
        ctx.save()
        this.particles.forEach(p => {
            ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1)
            ctx.fillStyle = p.color
            ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size)
        })
        ctx.globalAlpha = 1

        this.rings.forEach(r => {
            const t = 1 - r.life / r.maxLife
            ctx.globalAlpha = 1 - t
            ctx.strokeStyle = r.color
            ctx.lineWidth = r.width * (1 - t * 0.6)
            ctx.beginPath()
            ctx.arc(r.x, r.y, r.radius * (1 + t * r.grow), 0, Math.PI * 2)
            ctx.stroke()
        })
        ctx.restore()
    }

    /** Readouts, drawn after the darkness so a number is never swallowed by it. */
    drawTexts(ctx) {
        ctx.save()
        ctx.textAlign = 'center'
        this.texts.forEach(t => {
            const progress = 1 - t.life / t.maxLife
            ctx.globalAlpha = progress > 0.65 ? 1 - (progress - 0.65) / 0.35 : 1
            ctx.font = `${t.weight} ${DISPLAY_FONT(t.size)}`.trim()
            ctx.lineWidth = 4
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.65)'
            ctx.strokeText(t.value, t.x, t.y)
            ctx.fillStyle = t.color
            ctx.fillText(t.value, t.x, t.y)
        })
        ctx.restore()
    }

    /**
     * Carved out of the night sheet — the caller has already put the mask in
     * `destination-out`, so this must not touch the composite mode.
     */
    drawGlows(maskCtx) {
        if (!this.glows.length) return
        maskCtx.save()
        this.glows.forEach(g => {
            maskCtx.globalAlpha = (g.life / g.maxLife) * 0.95
            maskCtx.drawImage(MUZZLE_GLOW, g.x - g.radius, g.y - g.radius, g.radius * 2, g.radius * 2)
        })
        maskCtx.restore()
    }
}

const MUZZLE_GLOW = makeGlowSprite(160, [255, 236, 170])

export const fx = new Fx()
