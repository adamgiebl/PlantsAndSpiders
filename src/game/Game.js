import { ctx, mask, maskCtx, viewport, onResize, DISPLAY_FONT } from '../core/canvas'
import { input } from '../core/input'
import { loadImage } from '../core/assets'
import { audioPlayer } from '../audio/AudioPlayer'
import { fx } from '../fx/fx'
import { clamp, formatNumber } from '../core/helpers'

import { loadCharacter } from '../entities/Character'
import { loadScene } from '../entities/Scene'
import { loadPlantFactory } from '../entities/Plant'
import { loadLampFactory } from '../entities/Lamp'
import { loadSpiderFactory, Acid } from '../entities/Spider'
import { loadTurret } from '../entities/Turret'
import { SapOrb, loadOrbImage } from '../entities/SapOrb'

import { RunState } from './RunState'
import { save, persist, metaLevel } from './save'
import { GAME, PLANT_SEED_COST, buildWave, seasonScore, sporesFromScore, PLANT_MAX_STAGE } from './balance'
import { hud } from '../ui/hud'
import { shop } from '../ui/shop'
import { screens } from '../ui/screens'

const MAX_DELTA = 1 / 20
const INTERACT_REACH = 200

/** The lighting is low frequency, so half resolution is indistinguishable. */
const MASK_SCALE = 0.5
const NIGHT = 'rgba(4, 8, 14, 0.74)'

export class Game {
    constructor() {
        this.run = new RunState()
        this.phase = 'idle'
        this.time = 0
        this.plants = []
        this.lamps = []
        this.spiders = []
        this.orbs = []
        this.acid = []
        this.spawnQueue = []
        this.spawnTimer = 0
        this.waveDef = null
        this.intermission = 0
        this.lastChance = 0
        this.banner = null
        this.lastFrame = 0
        this.running = false
        this.paused = false

        // The shed slides up over the bottom of the screen, so the world pans
        // up by the same amount to keep the pots and the gardener in frame.
        this.camera = { y: 0, target: 0 }
        this.aim = { x: 0, y: 0 }
    }

    async load() {
        this.scene = await loadScene()
        this.character = await loadCharacter(this.run)
        this.plantFactory = await loadPlantFactory()
        this.lampFactory = await loadLampFactory()
        this.spiderFactory = await loadSpiderFactory()
        this.turret = await loadTurret()
        this.orbImage = await loadOrbImage()
        this.acidImage = await loadImage('images/Acid.svg')
        this.seedImage = await loadImage('images/SeedPod.svg')

        input.listen()
        input.onPress('KeyR', () => this.character.startReload())
        input.onPress('KeyE', () => this.interact())

        onResize(() => this.handleResize())

        shop.bind(this)
        screens.bind(this)
        hud.bind(this)
    }

    handleResize() {
        this.scene.invalidate()
        this.layoutPots()
        this.lamps = this.rebuildLamps()
        this.turret.reposition()
        fx.seedFireflies()
    }

    rebuildLamps() {
        const previous = this.lamps
        const lamps = this.lampFactory.createLamps(3, 0.6)
        lamps.forEach((lamp, i) => {
            if (previous[i]) {
                lamp.on = previous[i].on
                lamp.broken = previous[i].broken
                lamp.repairTimer = previous[i].repairTimer
                lamp.intensity = previous[i].intensity
            }
        })
        return lamps
    }

    /* ------------------------------------------------------------ lifecycle */

    startSeason() {
        this.run.reset()
        this.time = 0
        this.spiders = []
        this.orbs = []
        this.acid = []
        this.spawnQueue = []
        this.lastChance = 0
        this.banner = null
        fx.reset()

        this.plants = []
        this.layoutPots()
        this.plants.forEach(plant => plant.plant(this.run.stats.startStage))

        this.lamps = this.lampFactory.createLamps(3, 0.6)
        this.character.x = viewport.width / 2 - this.character.width / 2
        this.character.refill()

        this.beginIntermission(true)

        if (!this.running) {
            this.running = true
            this.lastFrame = performance.now()
            window.requestAnimationFrame(this.loop)
        }
    }

    /** Rebuilds the pot row, keeping whatever was already growing in it. */
    layoutPots() {
        const wanted = this.run.stats.pots
        const fresh = this.plantFactory.createPlants(wanted)

        fresh.forEach((plant, i) => {
            const old = this.plants[i]
            if (!old) return
            plant.alive = old.alive
            plant.growth = old.growth
            plant.stage = old.stage
            plant.sway = old.sway
            plant.updateBounds()
        })

        // spiders hold references to the old pots
        this.spiders.forEach(spider => {
            if (!spider.target) return
            const index = this.plants.indexOf(spider.target)
            spider.target = index >= 0 ? fresh[index] || null : null
            spider.state = 'descend'
        })

        this.plants = fresh
    }

    beginIntermission(first = false) {
        this.phase = 'intermission'
        this.intermission = GAME.intermissionSeconds
        shop.open()

        if (!first) {
            const bonus = Math.round(40 + this.run.wave * 26 * this.run.stats.sapMult)
            this.run.addSap(bonus)
            this.showBanner(`WAVE ${this.run.wave} CLEARED`, `+${formatNumber(bonus)} Sap harvest bonus`, '#9dff6b')
            audioPlayer.play('victory', { volume: 0.7 })
        } else {
            this.showBanner('THE GARDEN AT NIGHT', 'Grow, defend, upgrade. Good luck.', '#9dff6b', 4)
        }
    }

    startWave() {
        this.run.wave += 1
        this.waveDef = buildWave(this.run.wave)
        this.spawnQueue = [...this.waveDef.spawns]
        this.spawnTimer = 0.6
        this.phase = 'wave'
        this.intermission = 0
        shop.close()

        if (this.waveDef.isBoss) {
            this.showBanner(`WAVE ${this.run.wave}`, 'A BROODMOTHER IS COMING', '#ff6fd8')
            audioPlayer.play('boss', { volume: 0.8 })
        } else {
            this.showBanner(`WAVE ${this.run.wave}`, `${this.waveDef.spawns.length} spiders inbound`, '#ffd84d')
            audioPlayer.play('wave', { volume: 0.8 })
        }
    }

    /** Skipping the rest of the intermission pays a bounty for the bravery. */
    startWaveEarly() {
        if (this.phase !== 'intermission') return
        const bonus = Math.round(this.intermission * (8 + this.run.wave * 2) * this.run.stats.sapMult)
        if (bonus > 0) {
            this.run.addSap(bonus)
            fx.text(viewport.width / 2, viewport.height * 0.4, `EARLY BIRD +${formatNumber(bonus)}`, {
                color: '#ffd84d',
                size: 34
            })
        }
        this.startWave()
    }

    endWave() {
        this.spiders = []
        this.acid = []
        this.beginIntermission(false)
    }

    endSeason() {
        this.phase = 'over'
        this.run.over = true
        shop.close()

        const score = seasonScore({
            sapEarned: this.run.sapEarned,
            wave: this.run.wave,
            spidersKilled: this.run.spidersKilled
        })
        const spores = sporesFromScore(score, metaLevel('scavenger'))

        save.spores += spores
        save.seasons += 1
        save.totalSpiders += this.run.spidersKilled
        save.bestWave = Math.max(save.bestWave, this.run.wave)
        save.bestScore = Math.max(save.bestScore, score)
        persist()

        screens.showSeasonOver({ score, spores })
    }

    /* --------------------------------------------------------------- actions */

    seedCost() {
        return PLANT_SEED_COST(this.run.wave)
    }

    sowPot(plant) {
        if (!plant || plant.alive) return false
        const cost = this.seedCost()
        if (this.run.sap < cost) {
            audioPlayer.play('denied', { volume: 0.6 })
            fx.text(plant.potCenterX, plant.y - 30, 'NOT ENOUGH SAP', { color: '#ff6b6b', size: 20 })
            return false
        }
        this.run.sap -= cost
        plant.plant(this.run.stats.startStage)

        // the shed is forced open during a last-chance countdown; once the
        // garden is saved, get it out of the way again
        if (this.lastChance > 0 && this.phase === 'wave') shop.close()
        this.lastChance = 0
        shop.refresh()
        return true
    }

    /** `E` is context sensitive: cut a bloom if there is one, else sow a seed. */
    interact() {
        if (this.phase === 'over') return

        const nearest = predicate => {
            const options = this.plants
                .filter(predicate)
                .map(plant => ({ plant, distance: Math.abs(plant.potCenterX - this.character.centerX) }))
                .filter(entry => entry.distance < INTERACT_REACH)
                .sort((a, b) => a.distance - b.distance)
            return options.length ? options[0].plant : null
        }

        const bloom = nearest(plant => plant.harvestable)
        if (bloom) {
            this.harvestPlant(bloom)
            return
        }

        const empty = nearest(plant => !plant.alive)
        if (empty) this.sowPot(empty)
    }

    harvestPlant(plant) {
        const value = plant.harvest(this.run)
        if (value <= 0) return false

        this.run.addSap(value)
        this.run.registerHarvest()
        fx.text(plant.potCenterX, plant.bounds.y - 40, `+${formatNumber(value)}`, {
            color: '#ffd84d',
            size: 34
        })
        fx.text(plant.potCenterX, plant.bounds.y - 76, `HARVEST x${this.run.stats.harvestMult.toFixed(2)}`, {
            color: '#b6ff72',
            size: 20
        })
        shop.refresh()
        return true
    }

    harvestAll() {
        return this.plants.filter(plant => plant.harvestable).filter(plant => this.harvestPlant(plant)).length
    }

    buyUpgrade(id) {
        const before = this.run.stats.pots
        if (!this.run.buy(id)) {
            audioPlayer.play('denied', { volume: 0.6 })
            return false
        }
        audioPlayer.play('upgrade', { volume: 0.8 })
        if (this.run.stats.pots !== before) this.layoutPots()
        shop.refresh()
        return true
    }

    showBanner(title, subtitle, color = '#ffffff', duration = 2.6) {
        this.banner = { title, subtitle, color, life: duration, maxLife: duration }
    }

    /* ------------------------------------------------------------ simulation */

    loop = timestamp => {
        if (!this.running) return
        const dt = Math.min(MAX_DELTA, (timestamp - this.lastFrame) / 1000)
        this.lastFrame = timestamp

        if (!this.paused) this.update(dt)
        this.render()

        window.requestAnimationFrame(this.loop)
    }

    update(dt) {
        const run = this.run
        this.time += dt
        run.elapsed += dt
        run.tickCombo(dt)
        fx.update(dt)

        this.camera.target = shop.panHeight
        this.camera.y += (this.camera.target - this.camera.y) * Math.min(1, dt * 5)
        this.aim.x = input.pointer.x
        this.aim.y = input.pointer.y + this.camera.y

        if (this.banner) {
            this.banner.life -= dt
            if (this.banner.life <= 0) this.banner = null
        }

        this.character.update(dt, { canAct: this.phase !== 'over', aim: this.aim })
        if (input.firing && this.phase !== 'over') {
            const origin = this.character.tryFire()
            if (origin) this.resolveShot(origin, this.aim)
        }

        this.lamps.forEach(lamp =>
            lamp.update(dt, { time: this.time, power: run.stats.lampPower, canRepair: run.stats.lampRepair })
        )

        // ---------------------------------------------------------- garden
        let income = 0
        this.plants.forEach(plant => {
            income += plant.update(dt, run)
            if (run.stats.thornsDps > 0) plant.thorns(dt, run.stats.thornsDps)
        })
        if (income > 0) run.addSap(income)

        if (run.stats.trimmerDelay < Infinity) {
            this.plants.forEach(plant => {
                if (plant.harvestable && plant.bloomTimer >= run.stats.trimmerDelay) this.harvestPlant(plant)
            })
        }

        // ---------------------------------------------------------- spiders
        const world = {
            time: this.time,
            run,
            plants: this.plants,
            character: this.character,
            sprinkler: {
                slow: run.stats.sprinklerSlow,
                radius: run.stats.sprinklerRadius,
                zones: this.plants.map(plant => ({ x: plant.potCenterX, y: plant.y }))
            },
            spawnAcid: (spider, target) => this.acid.push(new Acid(spider, target)),
            spawnBrood: boss => this.spawnBrood(boss)
        }

        if (this.phase === 'wave') {
            this.spawnTimer -= dt
            while (this.spawnTimer <= 0 && this.spawnQueue.length) {
                const species = this.spawnQueue.shift()
                this.spiders.push(this.spiderFactory.spawn(species, this.waveDef))
                this.spawnTimer += this.waveDef.spawnInterval
            }
        }

        for (let i = this.spiders.length - 1; i >= 0; i--) {
            const spider = this.spiders[i]
            spider.update(dt, world)
            if (spider.dead && !spider.counted) {
                spider.counted = true
                this.rewardKill(spider)
            }
            if (spider.removable) this.spiders.splice(i, 1)
        }

        for (let i = this.acid.length - 1; i >= 0; i--) {
            this.acid[i].update(dt)
            if (this.acid[i].done) this.acid.splice(i, 1)
        }

        this.turret.update(dt, { run, spiders: this.spiders })

        // ------------------------------------------------------------ orbs
        for (let i = this.orbs.length - 1; i >= 0; i--) {
            const gained = this.orbs[i].update(dt, {
                character: this.character,
                magnetRadius: run.stats.magnetRadius
            })
            if (gained > 0) run.addSap(gained)
            if (this.orbs[i].collected) this.orbs.splice(i, 1)
        }

        // ----------------------------------------------------------- phases
        if (this.phase === 'intermission') {
            this.intermission -= dt
            if (this.intermission <= 0) this.startWave()
        } else if (this.phase === 'wave') {
            const alive = this.spiders.some(spider => spider.state !== 'dying')
            if (!alive && this.spawnQueue.length === 0) this.endWave()
        }

        this.checkGardenLost(dt)
        hud.update(this)
    }

    checkGardenLost(dt) {
        if (this.phase === 'over') return
        const anyAlive = this.plants.some(plant => plant.alive)

        if (anyAlive) {
            this.lastChance = 0
            return
        }

        if (this.lastChance === 0) {
            this.lastChance = GAME.lastChanceSeconds
            this.showBanner('THE GARDEN IS BARE', `Sow a seed (E) for ${formatNumber(this.seedCost())} Sap`, '#ff5a5a', 3)
            audioPlayer.play('hush', { volume: 0.8 })
            shop.open()
        }

        this.lastChance -= dt
        if (this.lastChance <= 0) this.endSeason()
    }

    spawnBrood(boss) {
        const spider = this.spiderFactory.spawn('scout', this.waveDef, {
            x: boss.centerX + (Math.random() - 0.5) * boss.size,
            y: boss.centerY
        })
        this.spiders.push(spider)
    }

    rewardKill(spider) {
        const run = this.run
        run.spidersKilled += 1

        const value = spider.sapValue * run.comboMultiplier
        const orbs = clamp(Math.round(1 + Math.log10(1 + value) * 1.6), 1, 6)
        for (let i = 0; i < orbs; i++) {
            this.orbs.push(new SapOrb(spider.centerX, spider.centerY, value / orbs))
        }

        fx.text(spider.centerX, spider.centerY - spider.size * 0.4, `+${formatNumber(value)}`, {
            color: spider.isBoss ? '#ff9ddd' : '#e9ffcf',
            size: spider.isBoss ? 40 : clamp(spider.size * 0.42, 18, 34)
        })
    }

    /** One trigger pull: a cone of shot centred on the crosshair. */
    resolveShot(origin, point = this.aim) {
        const run = this.run
        const radius = run.stats.blastRadius
        run.shotsFired += 1

        fx.ring(point.x, point.y, radius * 0.5, { color: 'rgba(255, 236, 170, 0.7)', life: 0.22, grow: 1.1 })

        let hits = 0
        this.spiders.forEach(spider => {
            if (spider.state === 'dying') return
            const distance = Math.hypot(spider.centerX - point.x, spider.centerY - point.y)
            const range = radius + spider.hitRadius
            if (distance > range) return

            // dead centre hits hardest, the edge of the pattern grazes
            const falloff = clamp(1 - (distance / range) * 0.6, 0.4, 1)
            spider.damage(run.stats.damage * falloff, { from: origin })
            hits += 1
        })

        this.lamps.forEach(lamp => {
            const bounds = lamp.bounds
            if (
                point.x > bounds.x &&
                point.x < bounds.x + bounds.width &&
                point.y > bounds.y &&
                point.y < bounds.y + bounds.height
            ) {
                lamp.shoot()
            }
        })

        if (hits > 0) {
            run.shotsHit += 1
            run.registerHit()
        } else {
            run.breakCombo()
        }
    }

    /* --------------------------------------------------------------- render */

    render() {
        const pan = this.camera.y

        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.globalCompositeOperation = 'source-over'

        ctx.save()
        ctx.translate(0, -pan)
        this.scene.draw(ctx)
        // the strip the pan uncovers sits behind the shed, but paint it anyway
        if (pan > 0) {
            ctx.fillStyle = '#141414'
            ctx.fillRect(0, viewport.height, viewport.width, pan)
        }
        ctx.restore()

        ctx.save()
        ctx.translate(fx.offset.x, fx.offset.y - pan)

        fx.drawFireflies(ctx)
        this.drawSprinklers(ctx)
        this.turret.draw(ctx)
        this.plants.forEach(plant => plant.draw(ctx))
        this.spiders.forEach(spider => spider.draw(ctx))
        this.acid.forEach(drop => drop.draw(ctx, this.acidImage))
        this.character.draw(ctx)
        this.orbs.forEach(orb => orb.draw(ctx, this.orbImage))
        this.lamps.forEach(lamp => lamp.drawBody(ctx))
        fx.draw(ctx)

        ctx.restore()

        this.renderLighting(pan)

        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.globalCompositeOperation = 'source-over'
        this.scene.drawVignette(ctx)

        // drawn on top of the darkness so readouts stay legible
        ctx.save()
        ctx.translate(fx.offset.x, fx.offset.y - pan)
        this.plants.forEach(plant => {
            plant.drawGauge(ctx, this.run)
            plant.drawHarvestPrompt(
                ctx,
                this.run,
                Math.abs(plant.potCenterX - this.character.centerX) < INTERACT_REACH
            )
        })
        this.drawSeedPrompts(ctx)
        fx.drawTexts(ctx)
        ctx.restore()

        this.drawReticle(ctx)
        this.drawBanner(ctx)
    }

    /**
     * Night is a single sheet of darkness laid over the scene, with the lamps
     * and every other light source erased out of it.
     *
     * Painting light into a mask and multiplying it over the frame is the
     * obvious way to do this, but a full-screen `multiply` costs an order of
     * magnitude more than a plain alpha blend. Carving holes with
     * `destination-out` and compositing normally gets the same picture for a
     * fraction of the fill cost, which is what keeps a boss wave at 60fps.
     */
    renderLighting(pan) {
        const scale = MASK_SCALE

        maskCtx.setTransform(scale, 0, 0, scale, 0, 0)
        maskCtx.globalCompositeOperation = 'source-over'
        maskCtx.globalAlpha = 1
        maskCtx.fillStyle = NIGHT
        maskCtx.fillRect(0, 0, viewport.width, viewport.height)

        maskCtx.globalCompositeOperation = 'destination-out'

        maskCtx.save()
        maskCtx.translate(fx.offset.x, fx.offset.y - pan)
        this.lamps.forEach(lamp => lamp.drawLight(maskCtx))
        this.orbs.forEach(orb => orb.drawGlow(maskCtx))
        this.spiders.forEach(spider => spider.drawGlow(maskCtx))
        maskCtx.restore()

        maskCtx.save()
        maskCtx.translate(0, -pan)
        this.character.drawLantern(maskCtx)
        this.character.drawFlash(maskCtx)
        fx.drawGlows(maskCtx)
        maskCtx.restore()

        maskCtx.globalAlpha = 1
        maskCtx.globalCompositeOperation = 'source-over'

        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.globalCompositeOperation = 'source-over'
        ctx.drawImage(mask, 0, 0, viewport.width, viewport.height)

        // a warm wash where the lamps actually point, painted over the darkness
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        ctx.translate(fx.offset.x, fx.offset.y - pan)
        this.lamps.forEach(lamp => lamp.drawWarmth(ctx))
        ctx.restore()
        ctx.globalCompositeOperation = 'source-over'
    }

    drawSprinklers(ctx) {
        const radius = this.run.stats.sprinklerRadius
        if (radius <= 0) return

        ctx.save()
        ctx.strokeStyle = 'rgba(110, 200, 255, 0.22)'
        ctx.fillStyle = 'rgba(110, 200, 255, 0.07)'
        ctx.lineWidth = 2
        this.plants.forEach(plant => {
            ctx.beginPath()
            ctx.ellipse(plant.potCenterX, viewport.groundY - 6, radius, radius * 0.16, 0, 0, Math.PI * 2)
            ctx.fill()
            ctx.stroke()
        })
        ctx.restore()
    }

    /** Floating "sow me" prompt over every empty pot. */
    drawSeedPrompts(ctx) {
        const cost = this.seedCost()
        const affordable = this.run.sap >= cost

        this.plants.forEach(plant => {
            if (plant.alive) return
            const near = Math.abs(plant.potCenterX - this.character.centerX) < 190
            const bob = Math.sin(this.time * 3 + plant.id) * 6
            const x = plant.potCenterX
            const y = plant.y - 74 + bob

            ctx.save()
            ctx.globalAlpha = near ? 1 : 0.6
            ctx.drawImage(this.seedImage, x - 26, y - 32, 52, 64)

            ctx.font = DISPLAY_FONT(19)
            ctx.textAlign = 'center'
            ctx.lineWidth = 4
            ctx.strokeStyle = 'rgba(0,0,0,0.7)'
            const label = near ? `[E]  ${formatNumber(cost)}` : formatNumber(cost)
            ctx.strokeText(label, x, y + 54)
            ctx.fillStyle = affordable ? '#c8ff8f' : '#ff8f8f'
            ctx.fillText(label, x, y + 54)
            ctx.restore()
        })
    }

    drawReticle(ctx) {
        if (!input.pointer.inside || this.phase === 'over') return

        const { x, y } = input.pointer
        const radius = this.run.stats.blastRadius
        const reloading = this.character.reloading > 0
        const progress = reloading ? 1 - this.character.reloading / this.run.stats.reloadTime : 1

        ctx.save()
        ctx.strokeStyle = reloading ? 'rgba(255, 180, 90, 0.55)' : 'rgba(230, 255, 210, 0.55)'
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.arc(x, y, radius, 0, Math.PI * 2)
        ctx.stroke()

        ctx.beginPath()
        ctx.moveTo(x - 9, y)
        ctx.lineTo(x - 3, y)
        ctx.moveTo(x + 3, y)
        ctx.lineTo(x + 9, y)
        ctx.moveTo(x, y - 9)
        ctx.lineTo(x, y - 3)
        ctx.moveTo(x, y + 3)
        ctx.lineTo(x, y + 9)
        ctx.stroke()

        if (reloading) {
            ctx.strokeStyle = '#ffb45a'
            ctx.lineWidth = 3
            ctx.beginPath()
            ctx.arc(x, y, radius + 7, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2)
            ctx.stroke()
        } else {
            // one pip per shell left in the gun
            const shells = this.character.ammo
            const total = this.run.stats.magazine
            for (let i = 0; i < total; i++) {
                const angle = -Math.PI / 2 + (i / total) * Math.PI * 2
                const px = x + Math.cos(angle) * (radius + 9)
                const py = y + Math.sin(angle) * (radius + 9)
                ctx.fillStyle = i < shells ? 'rgba(255, 226, 140, 0.95)' : 'rgba(255, 226, 140, 0.18)'
                ctx.beginPath()
                ctx.arc(px, py, 2.6, 0, Math.PI * 2)
                ctx.fill()
            }
        }
        ctx.restore()
    }

    drawBanner(ctx) {
        if (!this.banner) return
        const { title, subtitle, color, life, maxLife } = this.banner
        const t = 1 - life / maxLife
        const slide = t < 0.12 ? (1 - t / 0.12) * 60 : 0
        const alpha = life < 0.5 ? life / 0.5 : 1

        ctx.save()
        ctx.globalAlpha = alpha
        ctx.textAlign = 'center'
        ctx.translate(viewport.width / 2, viewport.height * 0.22 - slide)

        ctx.font = DISPLAY_FONT(58)
        ctx.lineWidth = 8
        ctx.strokeStyle = 'rgba(0,0,0,0.7)'
        ctx.strokeText(title, 0, 0)
        ctx.fillStyle = color
        ctx.fillText(title, 0, 0)

        ctx.font = DISPLAY_FONT(24)
        ctx.lineWidth = 5
        ctx.strokeText(subtitle, 0, 38)
        ctx.fillStyle = 'rgba(255,255,255,0.85)'
        ctx.fillText(subtitle, 0, 38)
        ctx.restore()
    }

    /* ------------------------------------------------------------- helpers */

    get spidersRemaining() {
        return this.spawnQueue.length + this.spiders.filter(spider => spider.state !== 'dying').length
    }

    get waveTotal() {
        return this.waveDef ? this.waveDef.spawns.length : 0
    }

    get fullyGrownPlants() {
        return this.plants.filter(plant => plant.alive && plant.stage >= PLANT_MAX_STAGE).length
    }

    setPaused(value) {
        this.paused = value
        if (!value) this.lastFrame = performance.now()
    }
}

export const game = new Game()
