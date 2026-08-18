import { UPGRADES, UPGRADE_CATEGORIES } from '../game/balance'
import { formatNumber } from '../core/helpers'
import { assetUrl } from '../core/assets'

const $ = selector => document.querySelector(selector)

/**
 * The between-waves panel. It sits at the bottom of the screen rather than
 * covering it, so the garden keeps growing in full view while you shop.
 */
class Shop {
    constructor() {
        this.open_ = false
        this.cards = new Map()
        // how far the world has to pan up so the pots clear the panel
        this.panHeight = 0
    }

    bind(game) {
        this.game = game
        this.root = $('#shop')
        this.grid = $('#shop-grid')
        this.balance = $('#shop-balance')
        this.timer = $('#shop-timer')
        this.startButton = $('#shop-start')
        this.potsRow = $('#shop-pots')
        this.build()

        this.startButton.addEventListener('click', () => this.game.startWaveEarly())
        window.setInterval(() => this.tick(), 120)
    }

    build() {
        this.grid.innerHTML = UPGRADE_CATEGORIES.map(
            category => `
            <section class="shop__column" data-category="${category.id}">
                <h3 class="shop__column-title">${category.name}</h3>
                <div class="shop__cards">
                    ${UPGRADES.filter(upgrade => upgrade.category === category.id)
                        .map(upgrade => cardMarkup(upgrade))
                        .join('')}
                </div>
            </section>`
        ).join('')

        UPGRADES.forEach(upgrade => {
            const card = this.grid.querySelector(`[data-upgrade="${upgrade.id}"]`)
            this.cards.set(upgrade.id, card)
            card.addEventListener('click', () => {
                if (this.game.buyUpgrade(upgrade.id)) {
                    card.classList.remove('card--bought')
                    void card.offsetWidth
                    card.classList.add('card--bought')
                }
            })
        })
    }

    open() {
        this.open_ = true
        this.root.classList.remove('hidden')
        document.body.classList.add('shop-open')
        this.refresh()
        this.measure()
    }

    close() {
        this.open_ = false
        this.root.classList.add('hidden')
        document.body.classList.remove('shop-open')
        this.panHeight = 0
        document.body.style.removeProperty('--shop-height')
    }

    measure() {
        if (!this.open_) return
        const height = Math.round(this.root.getBoundingClientRect().height)
        this.panHeight = height
        document.body.style.setProperty('--shop-height', `${height}px`)
    }

    /** Cheap poll so prices grey out as sap is collected mid-intermission. */
    tick() {
        if (!this.open_ || !this.game) return
        this.refresh()
        this.measure()
    }

    refresh() {
        const game = this.game
        if (!game || !this.open_) return
        const run = game.run

        this.balance.textContent = formatNumber(Math.floor(run.sap))
        this.timer.textContent =
            game.phase === 'intermission' ? `${Math.ceil(Math.max(0, game.intermission))}s` : ''
        this.startButton.textContent = `Start wave ${run.wave + 1}`
        this.startButton.disabled = game.phase !== 'intermission'

        UPGRADES.forEach(upgrade => {
            const card = this.cards.get(upgrade.id)
            const level = run.level(upgrade.id)
            const maxed = level >= upgrade.max
            const cost = upgrade.cost(level)
            const affordable = !maxed && run.sap >= cost

            card.classList.toggle('card--maxed', maxed)
            card.classList.toggle('card--affordable', affordable)
            card.classList.toggle('card--locked', !affordable && !maxed)
            card.querySelector('.card__level').textContent = maxed ? 'MAX' : `Lv ${level}`
            card.querySelector('.card__detail').textContent = upgrade.detail(level)
            card.querySelector('.card__cost').textContent = maxed ? '—' : formatNumber(cost)
        })

        this.renderPots()
    }

    renderPots() {
        const game = this.game
        const cost = game.seedCost()
        const empty = game.plants.filter(plant => !plant.alive)
        const blooms = game.plants.filter(plant => plant.harvestable)

        const buttons = []
        if (blooms.length) {
            const total = blooms.reduce((sum, plant) => sum + plant.harvestValue(game.run), 0)
            buttons.push(
                `<button class="seed-button seed-button--harvest" data-harvest="all">Harvest ${
                    blooms.length
                } bloom${blooms.length > 1 ? 's' : ''} · +${formatNumber(total)}</button>`
            )
        }
        empty.forEach(plant =>
            buttons.push(
                `<button class="seed-button" data-pot="${plant.id}" ${
                    game.run.sap >= cost ? '' : 'disabled'
                }>Sow pot ${plant.id + 1} · ${formatNumber(cost)}</button>`
            )
        )

        const note = empty.length
            ? 'Empty pots:'
            : blooms.length
              ? 'Ready to cut:'
              : `Every pot is planted · harvest bonus x${game.run.stats.harvestMult.toFixed(2)}`

        const markup = `<span class="shop__pots-note">${note}</span>${buttons.join('')}`
        if (this.potsMarkup === markup) return
        this.potsMarkup = markup
        this.potsRow.innerHTML = markup

        this.potsRow.querySelectorAll('[data-pot]').forEach(button => {
            button.addEventListener('click', () => {
                const plant = game.plants.find(p => p.id === Number(button.dataset.pot))
                game.sowPot(plant)
                this.potsMarkup = null
            })
        })
        const harvestAll = this.potsRow.querySelector('[data-harvest]')
        if (harvestAll) {
            harvestAll.addEventListener('click', () => {
                game.harvestAll()
                this.potsMarkup = null
            })
        }
    }
}

const cardMarkup = upgrade => `
    <button class="card" data-upgrade="${upgrade.id}" title="${upgrade.blurb}">
        <img class="card__icon" src="${assetUrl(`icons/${upgrade.icon}.svg`)}" alt="" />
        <span class="card__body">
            <span class="card__name">${upgrade.name}</span>
            <span class="card__detail"></span>
        </span>
        <span class="card__meta">
            <span class="card__level"></span>
            <span class="card__cost"></span>
        </span>
    </button>`

export const shop = new Shop()
