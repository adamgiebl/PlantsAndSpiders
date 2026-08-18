import { META_UPGRADES } from '../game/balance'
import { save, persist, wipeSave } from '../game/save'
import { formatNumber } from '../core/helpers'
import { assetUrl } from '../core/assets'
import { audioPlayer } from '../audio/AudioPlayer'
import { hud } from './hud'

const $ = selector => document.querySelector(selector)
const $$ = selector => [...document.querySelectorAll(selector)]

/** Owns every full-screen panel and the flow between them. */
class Screens {
    bind(game) {
        this.game = game

        this.title = $('#title-screen')
        this.tutorial = $('#tutorial-screen')
        this.greenhouse = $('#greenhouse-screen')
        this.seasonOver = $('#season-screen')
        this.settings = $('#settings-modal')

        $('#play-button').addEventListener('click', () => {
            if (save.seenTutorial) this.beginSeason()
            else this.showTutorial()
        })
        $('#tutorial-continue').addEventListener('click', () => {
            save.seenTutorial = true
            persist()
            this.beginSeason()
        })
        $('#tutorial-back').addEventListener('click', () => this.showTitle())
        $('#how-to-button').addEventListener('click', () => this.showTutorial())

        $$('.js-greenhouse').forEach(button =>
            button.addEventListener('click', () => this.showGreenhouse())
        )
        $('#greenhouse-back').addEventListener('click', () => this.showTitle())
        $('#season-replay').addEventListener('click', () => this.beginSeason())
        $('#season-menu').addEventListener('click', () => this.showTitle())

        $$('.js-settings').forEach(button => button.addEventListener('click', () => this.openSettings()))
        $('#settings-close').addEventListener('click', () => this.closeSettings())

        const music = $('#music-slider')
        const fxSlider = $('#fx-slider')
        music.value = save.settings.music
        fxSlider.value = save.settings.fx
        music.addEventListener('input', event => audioPlayer.setVolume('MUSIC', event.target.value))
        fxSlider.addEventListener('input', event => audioPlayer.setVolume('FX', event.target.value))
        fxSlider.addEventListener('change', () => audioPlayer.play('gunshot', { volume: 0.6 }))

        $('#wipe-save').addEventListener('click', () => {
            if (!window.confirm('Erase all Spores and permanent upgrades?')) return
            wipeSave()
            this.renderGreenhouse()
            this.renderTitleStats()
        })

        this.buildGreenhouse()
        this.renderTitleStats()
    }

    hideAll() {
        ;[this.title, this.tutorial, this.greenhouse, this.seasonOver].forEach(node =>
            node.classList.add('hidden')
        )
    }

    showTitle() {
        this.hideAll()
        this.renderTitleStats()
        this.title.classList.remove('hidden')
        hud.hide()
        if (this.game.running) this.game.setPaused(true)
    }

    showTutorial() {
        this.hideAll()
        this.tutorial.classList.remove('hidden')
    }

    showGreenhouse() {
        this.hideAll()
        this.renderGreenhouse()
        this.greenhouse.classList.remove('hidden')
    }

    beginSeason() {
        this.hideAll()
        hud.show()
        audioPlayer.resume()
        audioPlayer.playMusic()
        this.game.setPaused(false)
        this.game.startSeason()
    }

    showSeasonOver({ score, spores }) {
        const run = this.game.run
        const accuracy = run.shotsFired ? Math.round((run.shotsHit / run.shotsFired) * 100) : 0

        $('#season-wave').textContent = run.wave
        $('#season-score').textContent = formatNumber(score)
        $('#season-spores').textContent = `+${formatNumber(spores)}`
        $('#season-sap').textContent = formatNumber(Math.floor(run.sapEarned))
        $('#season-kills').textContent = formatNumber(run.spidersKilled)
        $('#season-accuracy').textContent = `${accuracy}%`
        $('#season-combo').textContent = `x${(1 + run.bestCombo * run.stats.comboStep).toFixed(1)}`
        $('#season-best').textContent = `Best: wave ${save.bestWave} · ${formatNumber(save.bestScore)}`

        this.seasonOver.classList.remove('hidden')
        hud.hide()
    }

    openSettings() {
        this.settings.classList.remove('hidden')
        if (this.game.running) this.game.setPaused(true)
    }

    closeSettings() {
        this.settings.classList.add('hidden')
        const onScreen = [this.title, this.tutorial, this.greenhouse, this.seasonOver].some(
            node => !node.classList.contains('hidden')
        )
        if (this.game.running && !onScreen) this.game.setPaused(false)
    }

    /* ------------------------------------------------------------ greenhouse */

    buildGreenhouse() {
        const grid = $('#greenhouse-grid')
        grid.innerHTML = META_UPGRADES.map(
            upgrade => `
            <button class="card card--meta" data-meta="${upgrade.id}">
                <img class="card__icon" src="${assetUrl(`icons/${upgrade.icon}.svg`)}" alt="" />
                <span class="card__body">
                    <span class="card__name">${upgrade.name}</span>
                    <span class="card__blurb">${upgrade.blurb}</span>
                    <span class="card__detail"></span>
                </span>
                <span class="card__meta">
                    <span class="card__level"></span>
                    <span class="card__cost"></span>
                </span>
            </button>`
        ).join('')

        grid.querySelectorAll('[data-meta]').forEach(card => {
            card.addEventListener('click', () => this.buyMeta(card.dataset.meta, card))
        })
    }

    buyMeta(id, card) {
        const upgrade = META_UPGRADES.find(item => item.id === id)
        const level = save.meta[id] || 0
        const cost = upgrade.cost(level)

        if (level >= upgrade.max || save.spores < cost) {
            audioPlayer.play('denied', { volume: 0.6 })
            return
        }

        save.spores -= cost
        save.meta[id] = level + 1
        persist()
        audioPlayer.play('upgrade', { volume: 0.8 })
        card.classList.remove('card--bought')
        void card.offsetWidth
        card.classList.add('card--bought')
        this.renderGreenhouse()
    }

    renderGreenhouse() {
        $('#greenhouse-spores').textContent = formatNumber(save.spores)

        META_UPGRADES.forEach(upgrade => {
            const card = $(`[data-meta="${upgrade.id}"]`)
            const level = save.meta[upgrade.id] || 0
            const maxed = level >= upgrade.max
            const cost = upgrade.cost(level)

            card.classList.toggle('card--maxed', maxed)
            card.classList.toggle('card--affordable', !maxed && save.spores >= cost)
            card.classList.toggle('card--locked', !maxed && save.spores < cost)
            card.querySelector('.card__level').textContent = maxed ? 'MAX' : `Lv ${level}/${upgrade.max}`
            card.querySelector('.card__detail').textContent = upgrade.detail(level)
            card.querySelector('.card__cost').textContent = maxed ? '—' : formatNumber(cost)
        })
    }

    renderTitleStats() {
        $('#title-spores').textContent = formatNumber(save.spores)
        $('#title-best').textContent = save.bestWave ? `wave ${save.bestWave}` : '—'
        $('#title-seasons').textContent = formatNumber(save.seasons)
    }
}

export const screens = new Screens()
