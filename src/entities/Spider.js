import { viewport, DISPLAY_FONT } from '../core/canvas'
import { loadImage, loadManifest, rasterize, makeGlowSprite } from '../core/assets'
import { audioPlayer } from '../audio/AudioPlayer'
import { fx } from '../fx/fx'
import { SPIDERS } from '../game/balance'
import { clamp, randomFromRange, randomIntFromRange } from '../core/helpers'

/**
 * One spider. All species share this class — the differences live in the
 * species entry from balance.js plus a couple of behaviour flags (silk,
 * ranged, boss).
 */
export class Spider {
    constructor({ species, sheet, splash, frameSize, x, y, hpMult, speedMult, sapMult, wave }) {
        const def = SPIDERS[species]

        this.species = species
        this.def = def
        this.sheet = sheet
        this.splash = splash
        this.frameSize = frameSize

        this.size = def.size
        this.width = def.size
        this.height = def.size
        this.x = x
        this.y = y

        this.maxHp = def.hp * hpMult
        this.hp = this.maxHp
        this.speed = def.speed * speedMult
        this.sapValue = def.sap * sapMult
        this.biteDps = def.biteDps * (1 + (wave - 1) * 0.05)
        this.armor = def.armor || 0
        this.isBoss = Boolean(def.boss)

        this.state = 'descend'
        this.dead = false
        this.removable = false
        this.target = null
        this.facing = Math.PI / 2
        this.stride = randomFromRange(0, 40)
        this.hitFlash = 0
        this.deathTimer = 0
        this.splashAngle = 0

        this.silkAnchor = def.silk ? { x, y: -40 } : null
        this.silkPhase = randomFromRange(0, Math.PI * 2)
        this.shotTimer = def.ranged ? randomFromRange(0.4, def.ranged.cooldown) : 0
        this.broodTimer = def.broodInterval || 0
    }

    get centerX() {
        return this.x + this.width / 2
    }

    get centerY() {
        return this.y + this.height / 2
    }

    get hitRadius() {
        return this.size * 0.52
    }

    /** Picks the closest living plant, preferring the one already chosen. */
    acquireTarget(plants) {
        if (this.target && this.target.alive) return this.target

        let best = null
        let bestDistance = Infinity
        plants.forEach(plant => {
            if (!plant.alive) return
            const d = Math.hypot(plant.potCenterX - this.centerX, plant.topY - this.centerY)
            if (d < bestDistance) {
                bestDistance = d
                best = plant
            }
        })

        if (this.target && this.target !== best) this.target.attackers.delete(this)
        this.target = best
        return best
    }

    update(dt, world) {
        this.hitFlash = Math.max(0, this.hitFlash - dt * 6)

        if (this.state === 'dying') {
            this.deathTimer -= dt
            if (this.deathTimer <= 0) this.removable = true
            return
        }

        const target = this.acquireTarget(world.plants)
        if (!target) {
            // nothing left to eat — march on the gardener instead
            this.moveTowards(world.character.centerX, world.character.centerY, dt, world)
            return
        }

        if (this.state === 'latched') {
            if (!target.alive || !target.attackers.has(this)) {
                this.state = 'descend'
            } else {
                this.stride += dt * 30
                return
            }
        }

        const aimX = target.potCenterX
        const aimY = target.bounds.y + target.bounds.height * 0.55

        if (this.def.ranged) {
            const distance = Math.hypot(aimX - this.centerX, aimY - this.centerY)
            this.shotTimer -= dt
            if (distance <= this.def.ranged.range) {
                this.stride += dt * 20
                this.faceTowards(aimX, aimY)
                if (this.shotTimer <= 0) {
                    this.shotTimer = this.def.ranged.cooldown
                    world.spawnAcid(this, target)
                }
                // shuffle sideways so it is not a completely static target
                this.x += Math.sin(world.time * 1.6 + this.silkPhase) * 26 * dt
                return
            }
        }

        if (this.isBoss) {
            this.broodTimer -= dt
            if (this.broodTimer <= 0) {
                this.broodTimer = this.def.broodInterval
                for (let i = 0; i < this.def.broodSize; i++) {
                    world.spawnBrood(this)
                }
                fx.ring(this.centerX, this.centerY, this.size * 0.5, {
                    color: 'rgba(224,95,174,0.8)',
                    life: 0.5,
                    grow: 1.4
                })
            }
        }

        this.moveTowards(aimX, aimY, dt, world)

        if (this.overlaps(target.bounds)) {
            this.state = 'latched'
            target.attackers.add(this)
            audioPlayer.play('spiderBite', { volume: 0.5 })
            fx.kick(4)
        }
    }

    moveTowards(x, y, dt, world) {
        const dx = x - this.centerX
        const dy = y - this.centerY
        const length = Math.hypot(dx, dy) || 1

        let speed = this.speed
        if (world.sprinkler.slow > 0 && world.sprinkler.zones.some(zone => Math.hypot(zone.x - this.centerX, zone.y - this.centerY) < world.sprinkler.radius)) {
            speed *= 1 - world.sprinkler.slow
        }

        let vx = (dx / length) * speed
        let vy = (dy / length) * speed

        if (this.silkAnchor && this.y < viewport.groundY - 260) {
            // rappelling: mostly vertical, with a pendulum swing
            vx = Math.sin(world.time * 2.2 + this.silkPhase) * speed * 0.55
            vy = Math.abs(vy) * 0.9 + speed * 0.25
            this.silkAnchor.x = this.centerX - Math.sin(world.time * 2.2 + this.silkPhase) * 26
        }

        this.x += vx * dt
        this.y += vy * dt
        this.stride += speed * dt
        this.facing = Math.atan2(vy, vx)
    }

    faceTowards(x, y) {
        this.facing = Math.atan2(y - this.centerY, x - this.centerX)
    }

    overlaps(rect) {
        return (
            rect.width > 0 &&
            this.x < rect.x + rect.width &&
            this.x + this.width > rect.x &&
            this.y < rect.y + rect.height &&
            this.y + this.height > rect.y
        )
    }

    /** Returns the damage actually dealt, so the shot can report a hit. */
    damage(amount, { silent = false, from = null } = {}) {
        if (this.state === 'dying') return 0

        const dealt = Math.max(0.5, amount - this.armor)
        this.hp -= dealt
        this.hitFlash = 1

        if (!silent) {
            fx.burst(this.centerX, this.centerY, 6, {
                colors: ['#8fdc4a', '#d9ffb0', '#3a7a1a'],
                speed: [60, 220],
                size: [2, 5],
                life: [0.2, 0.5]
            })
        }

        if (this.hp <= 0) this.die(from)
        return dealt
    }

    die(from) {
        this.state = 'dying'
        this.dead = true
        this.deathTimer = 1.4
        if (this.target) this.target.attackers.delete(this)

        const source = from || { x: this.centerX, y: viewport.groundY }
        this.splashAngle = Math.atan2(this.centerX - source.x, this.centerY - source.y)

        audioPlayer.play('splash', { volume: 0.5 })
        fx.burst(this.centerX, this.centerY, this.isBoss ? 60 : 18, {
            colors: ['#8fdc4a', '#4f9c1f', '#d9ffb0'],
            speed: [80, this.isBoss ? 520 : 300],
            size: [2, this.isBoss ? 9 : 6],
            life: [0.3, 0.9]
        })
        if (this.isBoss) {
            fx.kick(22)
            fx.ring(this.centerX, this.centerY, this.size * 0.4, { color: 'rgba(255,120,200,0.9)', life: 0.7, grow: 3 })
        }
    }

    draw(ctx) {
        if (this.silkAnchor && this.state !== 'dying') {
            ctx.save()
            ctx.strokeStyle = 'rgba(233, 233, 220, 0.35)'
            ctx.lineWidth = 1.5
            ctx.beginPath()
            ctx.moveTo(this.silkAnchor.x, this.silkAnchor.y)
            ctx.lineTo(this.centerX, this.centerY)
            ctx.stroke()
            ctx.restore()
        }

        if (this.state === 'dying') {
            const fade = clamp(this.deathTimer / 1.4, 0, 1)
            ctx.save()
            ctx.globalAlpha = fade
            ctx.translate(this.centerX, this.centerY)
            ctx.rotate(-this.splashAngle + Math.PI)
            ctx.drawImage(
                this.splash,
                -this.width * 0.75,
                -this.height * 0.6,
                this.width * 1.5,
                this.height * 1.7
            )
            ctx.restore()
            return
        }

        const frame = Math.floor(this.stride / 26) % 2
        const cell = this.frameSize

        ctx.save()
        ctx.translate(this.centerX, this.centerY)
        ctx.rotate(this.facing + Math.PI / 2)
        ctx.drawImage(
            this.sheet,
            frame * cell,
            0,
            cell,
            cell,
            -this.width / 2,
            -this.height / 2,
            this.width,
            this.height
        )
        if (this.hitFlash > 0) {
            ctx.globalAlpha = this.hitFlash * 0.75
            ctx.globalCompositeOperation = 'lighter'
            ctx.drawImage(
                this.sheet,
                frame * cell,
                0,
                cell,
                cell,
                -this.width / 2,
                -this.height / 2,
                this.width,
                this.height
            )
        }
        ctx.restore()

        if (this.maxHp > 12 && this.hp < this.maxHp) this.drawHealthBar(ctx)
    }

    drawHealthBar(ctx) {
        const width = this.size * 0.9
        const x = this.centerX - width / 2
        const y = this.centerY - this.size * 0.72

        ctx.save()
        ctx.fillStyle = 'rgba(0,0,0,0.6)'
        ctx.fillRect(x - 1, y - 1, width + 2, 7)
        ctx.fillStyle = this.isBoss ? '#ff4fa5' : '#ff6b4a'
        ctx.fillRect(x, y, width * clamp(this.hp / this.maxHp, 0, 1), 5)
        if (this.isBoss) {
            ctx.fillStyle = 'rgba(255,180,220,0.9)'
            ctx.font = DISPLAY_FONT(15)
            ctx.textAlign = 'center'
            ctx.fillText(this.def.name.toUpperCase(), this.centerX, y - 11)
        }
        ctx.restore()
    }

    /** Species that carry their own light contribute to the mask. */
    drawGlow(maskCtx) {
        if (this.state === 'dying') return

        const sprite = this.species === 'spitter' ? GLOWS.acid : this.isBoss ? GLOWS.brood : null
        if (!sprite) return

        const radius = this.size * (this.isBoss ? 1.2 : 1.5)
        maskCtx.save()
        maskCtx.globalAlpha = 0.6
        maskCtx.drawImage(sprite, this.centerX - radius, this.centerY - radius, radius * 2, radius * 2)
        maskCtx.restore()
    }
}

/* ---------------------------------------------------------------- factory */

const GLOWS = {
    acid: makeGlowSprite(128, [120, 200, 60]),
    brood: makeGlowSprite(128, [190, 60, 130])
}

export class SpiderFactory {
    constructor(assets) {
        this.assets = assets
    }

    spawn(species, wave, options = {}) {
        const asset = this.assets.species[species]
        const size = SPIDERS[species].size
        const x = options.x ?? randomIntFromRange(-120, viewport.width + 120 - size)
        const y = options.y ?? randomIntFromRange(-260, -size)

        return new Spider({
            species,
            sheet: asset.image,
            frameSize: asset.cell,
            splash: this.assets.splash,
            x,
            y,
            hpMult: wave.hpMult,
            speedMult: wave.speedMult,
            sapMult: wave.sapMult,
            wave: wave.wave
        })
    }
}

export const loadSpiderFactory = async () => {
    const frames = await loadManifest('spiders')
    const species = {}

    await Promise.all(
        Object.entries(SPIDERS).map(async ([id, def]) => {
            const source = await loadImage(def.sprite)
            // bake the two-frame sheet at the size it is actually drawn, so the
            // per-frame rotation is a bitmap blit rather than an SVG re-render
            const cell = Math.ceil(def.size * SPIDER_OVERSAMPLE)
            species[id] = {
                image: rasterize(source, cell * frames[id].frames, cell),
                cell
            }
        })
    )

    return new SpiderFactory({ species, splash: await loadImage('images/SpiderSplash.png') })
}

const SPIDER_OVERSAMPLE = 1.2

/* ------------------------------------------------------------ projectiles */

export class Acid {
    constructor(spider, target) {
        const def = SPIDERS[spider.species].ranged
        this.x = spider.centerX
        this.y = spider.centerY
        this.damage = def.damage * (1 + spider.biteDps * 0.02)
        this.target = target

        const dx = target.potCenterX - this.x
        const dy = target.bounds.y + target.bounds.height * 0.5 - this.y
        const length = Math.hypot(dx, dy) || 1
        this.vx = (dx / length) * def.speed
        this.vy = (dy / length) * def.speed
        this.radius = 11
        this.done = false
        this.spin = 0
    }

    update(dt) {
        this.x += this.vx * dt
        this.y += this.vy * dt
        this.vy += 220 * dt
        this.spin += dt * 6

        if (this.y > viewport.groundY || this.x < -60 || this.x > viewport.width + 60) {
            this.done = true
            return
        }

        if (this.target.alive && pointInBounds(this.x, this.y, this.target.bounds)) {
            this.target.growth -= this.damage
            this.target.shake = 1
            this.done = true
            fx.burst(this.x, this.y, 12, {
                colors: ['#b6f24a', '#79c132'],
                speed: [50, 200],
                size: [2, 5],
                life: [0.2, 0.5]
            })
            if (this.target.growth <= 0) this.target.kill()
        }
    }

    draw(ctx, image) {
        ctx.save()
        ctx.translate(this.x, this.y)
        ctx.rotate(this.spin)
        ctx.drawImage(image, -this.radius, -this.radius, this.radius * 2, this.radius * 2)
        ctx.restore()
    }
}

const pointInBounds = (x, y, bounds) =>
    bounds.width > 0 &&
    x > bounds.x &&
    x < bounds.x + bounds.width &&
    y > bounds.y &&
    y < bounds.y + bounds.height
