import { viewport } from '../core/canvas'
import { loadImage, makeGlowSprite, rasterize } from '../core/assets'
import { audioPlayer } from '../audio/AudioPlayer'
import { fx } from '../fx/fx'
import { clamp, formatNumber, randomFromRange } from '../core/helpers'
import { GAME } from '../game/balance'

/** A blob of sap on the ground. Walk over it, or let the magnet pull it in. */
export class SapOrb {
    constructor(x, y, value) {
        this.x = x
        this.y = y
        this.value = value
        this.vx = randomFromRange(-120, 120)
        this.vy = randomFromRange(-220, -60)
        this.radius = clamp(9 + Math.log10(1 + value) * 7, 9, 26)
        this.life = GAME.orbLifetime
        this.collected = false
        this.bob = randomFromRange(0, Math.PI * 2)
        this.grounded = false
    }

    update(dt, { character, magnetRadius }) {
        this.life -= dt
        if (this.life <= 0) {
            this.collected = true
            return 0
        }

        const dx = character.centerX - this.x
        const dy = character.centerY + 40 - this.y
        const distance = Math.hypot(dx, dy) || 1

        if (distance < magnetRadius) {
            const pull = 1 - distance / magnetRadius
            const speed = 220 + pull * 900
            this.vx += (dx / distance) * speed * dt
            this.vy += (dy / distance) * speed * dt
            this.grounded = false
        } else if (!this.grounded) {
            this.vy += 1400 * dt
        }

        this.x += this.vx * dt
        this.y += this.vy * dt
        this.bob += dt * 4

        if (this.y > viewport.groundY - this.radius) {
            this.y = viewport.groundY - this.radius
            if (Math.abs(this.vy) > 90) {
                this.vy *= -0.42
                this.vx *= 0.7
            } else {
                this.vy = 0
                this.vx *= Math.pow(0.02, dt)
                this.grounded = true
            }
        }

        if (distance < 46) {
            this.collected = true
            audioPlayer.play('pickup', { volume: 0.35 })
            fx.text(this.x, this.y - 12, `+${formatNumber(this.value)}`, { color: '#b6ff72', size: 20 })
            fx.burst(this.x, this.y, 8, {
                colors: ['#b6ff72', '#e6ffcf'],
                speed: [40, 160],
                size: [2, 4],
                life: [0.15, 0.4]
            })
            return this.value
        }

        return 0
    }

    draw(ctx, image) {
        const fade = this.life < 2.5 ? clamp(this.life / 2.5, 0, 1) : 1
        const pulse = 1 + Math.sin(this.bob) * 0.08

        ctx.save()
        ctx.globalAlpha = fade * (this.life < 2.5 && Math.sin(this.bob * 6) < 0 ? 0.4 : 1)
        const size = this.radius * 2 * pulse
        ctx.drawImage(image, this.x - size / 2, this.y - size / 2, size, size)
        ctx.restore()
    }

    drawGlow(maskCtx) {
        const radius = this.radius * 3.4
        maskCtx.globalAlpha = 0.55
        maskCtx.drawImage(SAP_GLOW, this.x - radius, this.y - radius, radius * 2, radius * 2)
        maskCtx.globalAlpha = 1
    }
}

const SAP_GLOW = makeGlowSprite(96, [120, 210, 60])

export const loadOrbImage = async () => rasterize(await loadImage('images/SapOrb.svg'), 64, 64)
