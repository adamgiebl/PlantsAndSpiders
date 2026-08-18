import { formatNumber } from '../core/helpers'
import { GAME } from '../game/balance'

const $ = selector => document.querySelector(selector)

/** Writes the live readouts, but only when a value actually changed. */
class Hud {
    constructor() {
        this.cache = {}
    }

    bind(game) {
        this.game = game
        this.root = $('#hud')
        this.sap = $('#sap-value')
        this.sapRate = $('#sap-rate')
        this.waveLabel = $('#wave-label')
        this.waveFill = $('#wave-fill')
        this.waveStatus = $('#wave-status')
        this.combo = $('#combo')
        this.comboValue = $('#combo-value')
        this.ammo = $('#ammo')
        this.lastChance = $('#last-chance')
        this.lastChanceTimer = $('#last-chance-timer')
        this.garden = $('#garden-status')
    }

    show() {
        this.root.classList.remove('hidden')
    }

    hide() {
        this.root.classList.add('hidden')
    }

    set(node, key, value) {
        if (this.cache[key] === value) return
        this.cache[key] = value
        node.textContent = value
    }

    update(game) {
        const run = game.run

        this.set(this.sap, 'sap', formatNumber(Math.floor(run.sap)))
        const harvestTag = run.harvests > 0 ? ` · x${run.stats.harvestMult.toFixed(2)}` : ''
        this.set(this.sapRate, 'rate', `+${formatNumber(run.incomePerSecond(game.plants))}/s${harvestTag}`)

        this.set(this.waveLabel, 'wave', run.wave === 0 ? 'Get ready' : `Wave ${run.wave}`)

        if (game.phase === 'wave') {
            const total = Math.max(1, game.waveTotal)
            const left = game.spidersRemaining
            const progress = 1 - left / total
            this.setWidth(progress)
            this.set(this.waveStatus, 'status', `${left} left`)
        } else if (game.phase === 'intermission') {
            this.setWidth(1 - game.intermission / GAME.intermissionSeconds)
            this.set(this.waveStatus, 'status', `next in ${Math.ceil(game.intermission)}s`)
        } else {
            this.setWidth(0)
            this.set(this.waveStatus, 'status', '')
        }

        const blooms = game.plants.filter(plant => plant.harvestable).length
        const alive = game.plants.filter(plant => plant.alive).length
        this.set(
            this.garden,
            'garden',
            `${alive}/${game.plants.length} pots${blooms ? ` · ${blooms} ready to harvest` : ''}`
        )

        if (run.combo > 1) {
            this.combo.classList.remove('hidden')
            const value = `x${run.comboMultiplier.toFixed(1)}`
            if (this.cache.combo !== value) {
                this.cache.combo = value
                this.comboValue.textContent = value
                this.comboValue.classList.remove('combo__value--pulse')
                void this.comboValue.offsetWidth
                this.comboValue.classList.add('combo__value--pulse')
            }
            this.combo.style.setProperty('--combo-heat', Math.min(1, run.combo / 25).toFixed(2))
        } else {
            this.combo.classList.add('hidden')
            this.cache.combo = null
        }

        this.renderAmmo(game)

        if (game.lastChance > 0) {
            this.lastChance.classList.remove('hidden')
            this.set(this.lastChanceTimer, 'lc', String(Math.ceil(game.lastChance)))
        } else {
            this.lastChance.classList.add('hidden')
        }
    }

    setWidth(progress) {
        const value = `${Math.max(0, Math.min(1, progress)) * 100}%`
        if (this.cache.waveFill === value) return
        this.cache.waveFill = value
        this.waveFill.style.width = value
    }

    renderAmmo(game) {
        const total = game.run.stats.magazine
        const loaded = game.character.reloading > 0 ? 0 : game.character.ammo
        const key = `${loaded}/${total}`
        if (this.cache.ammo === key) return
        this.cache.ammo = key

        if (this.ammo.children.length !== total) {
            this.ammo.innerHTML = Array.from({ length: total }, () => '<i class="shell"></i>').join('')
        }
        ;[...this.ammo.children].forEach((shell, i) => {
            shell.classList.toggle('shell--spent', i >= loaded)
        })
    }
}

export const hud = new Hud()
