import { viewport } from '../core/canvas'
import { loadImage } from '../core/assets'
import { audioPlayer } from '../audio/AudioPlayer'
import { fx } from '../fx/fx'

/**
 * The Scarecrow upgrade: a straw gunner that picks off spiders on its own.
 * It is the closest thing the game has to idle income on the defence side.
 */
export class Turret {
    constructor(image) {
        this.image = image
        this.width = 116
        this.height = 178
        this.x = viewport.width - this.width - 14
        this.y = viewport.groundY - this.height
        this.cooldown = 0
        this.angle = 0
        this.recoil = 0
        this.tracers = []
        this.built = false
    }

    reposition() {
        this.x = viewport.width - this.width - 14
        this.y = viewport.groundY - this.height
    }

    get muzzleX() {
        return this.x + this.width * 0.5 + Math.cos(this.angle) * 62
    }

    get muzzleY() {
        return this.y + this.height * 0.42 + Math.sin(this.angle) * 62
    }

    update(dt, { run, spiders }) {
        this.built = run.stats.turretLevel > 0
        this.recoil = Math.max(0, this.recoil - dt * 5)

        for (let i = this.tracers.length - 1; i >= 0; i--) {
            this.tracers[i].life -= dt
            if (this.tracers[i].life <= 0) this.tracers.splice(i, 1)
        }

        if (!this.built) return

        const origin = { x: this.x + this.width * 0.5, y: this.y + this.height * 0.42 }
        let best = null
        let bestDistance = run.stats.turretRange

        spiders.forEach(spider => {
            if (spider.state === 'dying') return
            const d = Math.hypot(spider.centerX - origin.x, spider.centerY - origin.y)
            if (d < bestDistance) {
                bestDistance = d
                best = spider
            }
        })

        if (best) {
            const wanted = Math.atan2(best.centerY - origin.y, best.centerX - origin.x)
            this.angle += angleDelta(this.angle, wanted) * Math.min(1, dt * 8)
        }

        this.cooldown -= dt
        if (best && this.cooldown <= 0) {
            this.cooldown = run.stats.turretCooldown
            this.recoil = 1
            best.damage(run.stats.turretDamage, { from: origin })
            this.tracers.push({ x1: origin.x, y1: origin.y, x2: best.centerX, y2: best.centerY, life: 0.1 })
            audioPlayer.play('gunshot', { volume: 0.22 })
            fx.glow(origin.x, origin.y, 150, { life: 0.08 })
        }
    }

    draw(ctx) {
        if (!this.built) return

        ctx.save()
        ctx.translate(-this.recoil * 4, 0)
        ctx.drawImage(this.image, this.x, this.y, this.width, this.height)
        ctx.restore()

        this.tracers.forEach(tracer => {
            ctx.save()
            ctx.globalAlpha = tracer.life / 0.1
            ctx.strokeStyle = 'rgba(255, 230, 150, 0.9)'
            ctx.lineWidth = 2
            ctx.beginPath()
            ctx.moveTo(tracer.x1, tracer.y1)
            ctx.lineTo(tracer.x2, tracer.y2)
            ctx.stroke()
            ctx.restore()
        })
    }
}

const angleDelta = (from, to) => {
    let delta = (to - from) % (Math.PI * 2)
    if (delta > Math.PI) delta -= Math.PI * 2
    if (delta < -Math.PI) delta += Math.PI * 2
    return delta
}

export const loadTurret = async () => new Turret(await loadImage('images/Scarecrow.svg'))
