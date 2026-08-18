import { META_UPGRADES } from './balance'

const KEY = 'plantsandspiders.save.v2'

const emptySave = () => ({
    spores: 0,
    meta: Object.fromEntries(META_UPGRADES.map(u => [u.id, 0])),
    bestWave: 0,
    bestScore: 0,
    seasons: 0,
    totalSpiders: 0,
    settings: { music: 0.45, fx: 0.6 },
    seenTutorial: false
})

const read = () => {
    try {
        const raw = window.localStorage.getItem(KEY)
        if (!raw) return emptySave()
        const parsed = JSON.parse(raw)
        const base = emptySave()
        return {
            ...base,
            ...parsed,
            meta: { ...base.meta, ...(parsed.meta || {}) },
            settings: { ...base.settings, ...(parsed.settings || {}) }
        }
    } catch (error) {
        console.warn('Could not read the save file, starting fresh.', error)
        return emptySave()
    }
}

export const save = read()

export const persist = () => {
    try {
        window.localStorage.setItem(KEY, JSON.stringify(save))
    } catch (error) {
        // private browsing / storage full — the game still plays, it just forgets
        console.warn('Could not write the save file.', error)
    }
}

export const metaLevel = id => save.meta[id] || 0

export const wipeSave = () => {
    Object.assign(save, emptySave())
    persist()
}
