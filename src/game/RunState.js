import { GAME, UPGRADES, PLANT_STAGE_INCOME, HARVEST_BONUS } from './balance'
import { metaLevel } from './save'
import { clamp } from '../core/helpers'

/**
 * The state of a single season, plus every derived stat the entities read.
 * `stats` is recomputed whenever an upgrade is bought so the hot loop never
 * has to walk the upgrade table.
 */
export class RunState {
    constructor() {
        this.reset()
    }

    reset() {
        this.levels = Object.fromEntries(UPGRADES.map(u => [u.id, 0]))
        this.sap = 120 * metaLevel('heirloom')
        this.sapEarned = this.sap
        this.wave = 0
        this.spidersKilled = 0
        this.shotsFired = 0
        this.shotsHit = 0
        this.plantsLost = 0
        this.bestCombo = 0
        this.harvests = 0
        this.combo = 0
        this.comboTimer = 0
        this.elapsed = 0
        this.over = false
        this.recompute()
    }

    level(id) {
        return this.levels[id] || 0
    }

    upgradeCost(id) {
        const upgrade = UPGRADES.find(u => u.id === id)
        return upgrade.cost(this.level(id))
    }

    canBuy(id) {
        const upgrade = UPGRADES.find(u => u.id === id)
        return this.level(id) < upgrade.max && this.sap >= this.upgradeCost(id)
    }

    buy(id) {
        if (!this.canBuy(id)) return false
        this.sap -= this.upgradeCost(id)
        this.levels[id] += 1
        this.recompute()
        return true
    }

    addSap(amount) {
        this.sap += amount
        this.sapEarned += amount
    }

    /** Every cut plant permanently sweetens the whole garden's yield. */
    registerHarvest() {
        this.harvests += 1
        this.recompute()
    }

    /** Called on every successful hit; drives the score multiplier. */
    registerHit() {
        this.combo += 1
        this.comboTimer = GAME.comboDecay
        if (this.combo > this.bestCombo) this.bestCombo = this.combo
    }

    breakCombo() {
        this.combo = 0
        this.comboTimer = 0
    }

    get comboMultiplier() {
        const s = this.stats
        return clamp(1 + this.combo * s.comboStep, 1, s.comboCap)
    }

    tickCombo(dt) {
        if (this.comboTimer > 0) {
            this.comboTimer -= dt
            if (this.comboTimer <= 0) this.combo = 0
        }
    }

    recompute() {
        const l = id => this.level(id)
        const wideEye = metaLevel('wideeye')

        this.stats = {
            damage: 4 + l('damage') * 2 + metaLevel('gunsmith') * 2,
            blastRadius: (48 + l('spread') * 7) * (1 + wideEye * 0.06),
            magazine: 5 + l('magazine') * 2,
            reloadTime: 1.45 * Math.pow(0.89, l('reload')),
            shotCooldown: 0.3 * Math.pow(0.955, l('reload')),
            comboStep: 0.1 + l('combo') * 0.02,
            comboCap: 2.5 + l('combo') * 0.5,

            growthMult: (1 + l('fertilizer') * 0.18) * (1 + metaLevel('overgrowth') * 0.1),
            sapMult:
                (1 + l('yield') * 0.22) *
                (1 + metaLevel('deeproots') * 0.12) *
                (1 + this.harvests * HARVEST_BONUS),
            harvestMult: 1 + this.harvests * HARVEST_BONUS,
            trimmerDelay: l('trimmer') > 0 ? 6 * Math.pow(0.72, l('trimmer') - 1) : Infinity,
            pots: Math.min(GAME.maxPots, GAME.startingPots + l('pot') + metaLevel('greenhouse')),
            thornsDps: l('thorns') * 3,
            sprinklerSlow: Math.min(0.6, l('sprinkler') * 0.07),
            sprinklerRadius: l('sprinkler') > 0 ? 190 + l('sprinkler') * 14 : 0,

            magnetRadius: 70 + l('magnet') * 90,
            moveSpeed: 340 + l('boots') * 32,
            jumpVelocity: 640 + l('boots') * 14,
            lampPower: (1 + l('lamp') * 0.14) * (1 + wideEye * 0.03),
            lampRepair: l('lamp') > 0,

            turretLevel: l('turret'),
            turretDamage: 5 + l('turret') * 4,
            turretCooldown: 2.4 * Math.pow(0.87, Math.max(0, l('turret') - 1)),
            turretRange: 520 + l('turret') * 22,

            startStage: metaLevel('hardened')
        }
    }

    /** Sap per second from a set of plants, used by the HUD and the ticker. */
    incomePerSecond(plants) {
        return plants.reduce(
            (sum, plant) => (plant.alive ? sum + PLANT_STAGE_INCOME[plant.stage] * this.stats.sapMult : sum),
            0
        )
    }
}
