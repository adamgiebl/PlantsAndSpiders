import { viewport, DISPLAY_FONT } from '../core/canvas'
import { loadImage, loadManifest, rasterize } from '../core/assets'
import { audioPlayer } from '../audio/AudioPlayer'
import { fx } from '../fx/fx'
import { clamp, formatNumber } from '../core/helpers'
import {
    PLANT_STAGES,
    PLANT_MAX_STAGE,
    PLANT_STAGE_INCOME,
    PLANT_BASE_GROWTH,
    HARVEST_LUMP_SECONDS,
    HARVEST_RESET_STAGE
} from '../game/balance'

/**
 * A pot and whatever is growing in it.
 *
 * `growth` is the whole economy in one number: it decides the stage (and so
 * the sap income and the sprite), and it doubles as the plant's health — a
 * spider chewing on it drives the same number back down.
 */
export class Plant {
    constructor({ id, x, y, potImage, stageImages, stageSizes }) {
        this.id = id
        this.x = x
        this.y = y
        this.potImage = potImage
        this.stageImages = stageImages
        this.stageSizes = stageSizes
        this.width = 170
        this.height = 120

        this.alive = false
        this.growth = 0
        this.stage = 0
        this.attackers = new Set()
        this.shake = 0
        this.pop = 0
        this.sway = Math.random() * Math.PI * 2
        this.incomeAccumulator = 0
        this.bloomTimer = 0
        this.harvestFlash = 0

        this.updateBounds()
    }

    get potCenterX() {
        return this.x + this.width / 2
    }

    get topY() {
        return this.y + 18
    }

    get maxGrowth() {
        return PLANT_STAGES[PLANT_MAX_STAGE]
    }

    get harvestable() {
        return this.alive && this.stage >= PLANT_MAX_STAGE && this.attackers.size === 0
    }

    /** What one cut is worth: roughly forty seconds of full-bloom income. */
    harvestValue(run) {
        return PLANT_STAGE_INCOME[PLANT_MAX_STAGE] * HARVEST_LUMP_SECONDS * run.stats.sapMult
    }

    harvest(run) {
        if (!this.harvestable) return 0
        const value = this.harvestValue(run)

        this.growth = PLANT_STAGES[HARVEST_RESET_STAGE]
        this.stage = HARVEST_RESET_STAGE
        this.bloomTimer = 0
        this.harvestFlash = 1
        this.pop = 1
        this.updateBounds()

        audioPlayer.play('plant', { volume: 0.8, rate: 1.3 })
        fx.burst(this.potCenterX, this.topY - 120, 30, {
            colors: ['#ffd84d', '#b6ff72', '#e6a63c'],
            speed: [90, 340],
            size: [3, 7],
            life: [0.4, 0.9]
        })
        fx.ring(this.potCenterX, this.topY - 120, 40, { color: 'rgba(255,216,77,0.85)', life: 0.5, grow: 2 })
        return value
    }

    plant(startStage = 0) {
        this.alive = true
        this.growth = PLANT_STAGES[clamp(startStage, 0, PLANT_MAX_STAGE)]
        this.stage = clamp(startStage, 0, PLANT_MAX_STAGE)
        this.pop = 1
        this.updateBounds()
        audioPlayer.play('seed')
        fx.burst(this.potCenterX, this.topY, 16, {
            colors: ['#7ee23c', '#c8ff8f', '#5a4632'],
            speed: [70, 240],
            size: [2, 5],
            life: [0.3, 0.7]
        })
        fx.ring(this.potCenterX, this.topY, 24, { color: 'rgba(126,226,60,0.8)' })
    }

    kill() {
        if (!this.alive) return
        this.alive = false
        this.growth = 0
        this.stage = 0
        this.attackers.clear()
        this.updateBounds()
        audioPlayer.play('glass', { volume: 0.5 })
        fx.kick(14)
        fx.burst(this.potCenterX, this.topY - 40, 40, {
            colors: ['#0d8a0d', '#12a512', '#6b4a24'],
            speed: [90, 420],
            size: [3, 8],
            life: [0.5, 1.1]
        })
        fx.text(this.potCenterX, this.topY - 60, 'WILTED', { color: '#ff5a5a', size: 30 })
    }

    updateBounds() {
        const size = this.stageSizes[this.stage]
        const width = this.alive ? size.width : 0
        const height = this.alive ? size.height : 0
        this.bounds = {
            x: this.potCenterX - width / 2,
            y: this.topY - height,
            width,
            height
        }
    }

    /** Growth, income and chewing damage all land here. */
    update(dt, run) {
        this.shake = Math.max(0, this.shake - dt * 4)
        this.pop = Math.max(0, this.pop - dt * 3)
        this.harvestFlash = Math.max(0, this.harvestFlash - dt * 2)
        this.sway += dt * 1.1

        if (!this.alive) return 0

        const chewing = [...this.attackers].reduce((sum, spider) => sum + spider.biteDps, 0)
        if (chewing > 0) {
            this.growth -= chewing * dt
            this.shake = Math.min(1, this.shake + dt * 3)
            if (this.growth <= 0) {
                this.kill()
                return 0
            }
        } else {
            this.growth = Math.min(this.maxGrowth, this.growth + PLANT_BASE_GROWTH * run.stats.growthMult * dt)
        }

        const stage = stageFor(this.growth)
        if (stage !== this.stage) {
            const grew = stage > this.stage
            this.stage = stage
            this.updateBounds()
            if (grew) {
                this.pop = 1
                audioPlayer.play('plant', { volume: 0.5 })
                fx.text(this.potCenterX, this.bounds.y + 20, `STAGE ${stage + 1}`, {
                    color: '#9dff6b',
                    size: 24
                })
                fx.ring(this.potCenterX, this.topY - this.bounds.height * 0.5, 40, {
                    color: 'rgba(157,255,107,0.55)',
                    grow: 1.2,
                    life: 0.5
                })
            }
        }

        this.bloomTimer = this.harvestable ? this.bloomTimer + dt : 0

        const income = PLANT_STAGE_INCOME[this.stage] * run.stats.sapMult * dt
        this.incomeAccumulator += income
        return income
    }

    /** Thorns damage, applied by the game to everything latched on. */
    thorns(dt, damage) {
        if (damage <= 0) return
        this.attackers.forEach(spider => spider.damage(damage * dt, { silent: true }))
    }

    draw(ctx) {
        const wobble = Math.sin(this.sway) * 1.6 + (this.shake > 0 ? Math.sin(this.sway * 34) * this.shake * 7 : 0)

        if (this.alive) {
            const size = this.stageSizes[this.stage]
            const grow = 1 + this.pop * 0.12
            const width = size.width * grow
            const height = size.height * grow

            ctx.save()
            ctx.translate(this.potCenterX, this.topY)
            ctx.rotate((wobble * Math.PI) / 180)
            ctx.drawImage(this.stageImages[this.stage], -width / 2, -height, width, height)
            ctx.restore()
        }

        ctx.drawImage(this.potImage, this.x, this.y, this.width, this.height)
    }

    /** Growth meter + income readout drawn just above the pot rim. */
    drawGauge(ctx, run) {
        const width = 92
        const x = this.potCenterX - width / 2
        const y = this.y + 4

        ctx.save()
        if (!this.alive) {
            ctx.fillStyle = 'rgba(0,0,0,0.55)'
            ctx.fillRect(x - 6, y - 4, width + 12, 24)
            ctx.fillStyle = '#ff8f6b'
            ctx.font = DISPLAY_FONT(16)
            ctx.textAlign = 'center'
            ctx.fillText('EMPTY', this.potCenterX, y + 13)
            ctx.restore()
            return
        }

        const from = PLANT_STAGES[this.stage]
        const to = PLANT_STAGES[Math.min(PLANT_MAX_STAGE, this.stage + 1)]
        const progress = this.stage >= PLANT_MAX_STAGE ? 1 : clamp((this.growth - from) / (to - from), 0, 1)
        const chewed = this.attackers.size > 0

        ctx.fillStyle = 'rgba(0,0,0,0.5)'
        ctx.fillRect(x - 2, y - 2, width + 4, 10)
        ctx.fillStyle = chewed ? '#ff4d4d' : this.stage >= PLANT_MAX_STAGE ? '#ffd84d' : '#7ee23c'
        ctx.fillRect(x, y, width * progress, 6)

        ctx.font = DISPLAY_FONT(15)
        ctx.textAlign = 'center'
        ctx.fillStyle = chewed ? '#ff8b8b' : 'rgba(226, 255, 205, 0.85)'
        ctx.fillText(
            `${formatNumber(PLANT_STAGE_INCOME[this.stage] * run.stats.sapMult)}/s`,
            this.potCenterX,
            y + 24
        )
        ctx.restore()
    }

    /** Golden "cut me" tag that floats over a plant in full bloom. */
    drawHarvestPrompt(ctx, run, near) {
        if (!this.harvestable) return

        const pulse = 0.72 + 0.28 * Math.sin(this.sway * 3)
        const y = this.bounds.y - 26

        ctx.save()
        ctx.globalAlpha = near ? 1 : 0.65
        ctx.font = DISPLAY_FONT(22)
        ctx.textAlign = 'center'
        ctx.lineWidth = 5
        ctx.strokeStyle = 'rgba(0,0,0,0.7)'
        const label = near ? `[E] HARVEST +${formatNumber(this.harvestValue(run))}` : `+${formatNumber(this.harvestValue(run))}`
        ctx.strokeText(label, this.potCenterX, y)
        ctx.fillStyle = `rgba(255, 216, 77, ${pulse.toFixed(2)})`
        ctx.fillText(label, this.potCenterX, y)
        ctx.restore()
    }
}

const stageFor = growth => {
    let stage = 0
    for (let i = PLANT_MAX_STAGE; i >= 0; i--) {
        if (growth >= PLANT_STAGES[i]) {
            stage = i
            break
        }
    }
    return stage
}

export class PlantFactory {
    constructor(manifest) {
        this.manifest = manifest
    }

    /**
     * A full bloom is nearly half a screen tall, and during an intermission the
     * world pans up to clear the shed. Scaling the sprites to the window keeps
     * the tallest plants inside the frame on short displays.
     */
    get sizeScale() {
        return clamp((viewport.height - 340) / 600, 0.6, 1.05)
    }

    /** Lays `count` pots out in a centred row along the ground. */
    createPlants(count) {
        const { potImage, potMargin } = this.manifest
        const scale = this.sizeScale
        const stageSizes = this.manifest.stageSizes.map(size => ({
            width: size.width * scale,
            height: size.height * scale
        }))

        // the sprites are baked once per layout; a swaying SVG would otherwise
        // be re-rasterised on every single frame
        if (this.bakedScale !== scale) {
            this.bakedScale = scale
            this.baked = this.manifest.stageImages.map((image, i) =>
                rasterize(image, stageSizes[i].width * BAKE_OVERSAMPLE, stageSizes[i].height * BAKE_OVERSAMPLE)
            )
            this.bakedPot = rasterize(potImage, 170 * BAKE_OVERSAMPLE, 120 * BAKE_OVERSAMPLE)
        }
        const stageImages = this.baked
        const width = 170
        const spacing = Math.min(potMargin, (viewport.width - 260 - width * count) / Math.max(1, count - 1))
        const totalWidth = width * count + Math.max(40, spacing) * (count - 1)
        const offset = (viewport.width - totalWidth) / 2

        return Array.from({ length: count }, (unused, i) => {
            void unused
            return new Plant({
                id: i,
                x: offset + (width + Math.max(40, spacing)) * i,
                y: viewport.groundY - 120,
                potImage: this.bakedPot,
                stageImages,
                stageSizes
            })
        })
    }
}

// a little extra resolution so the pop animation does not look soft
const BAKE_OVERSAMPLE = 1.15

export const loadPlantFactory = async () => {
    const manifest = await loadManifest('plant')
    manifest.potImage = await loadImage(manifest.potImageURL)
    manifest.stageImages = await Promise.all(manifest.stageImages.map(loadImage))
    return new PlantFactory(manifest)
}
