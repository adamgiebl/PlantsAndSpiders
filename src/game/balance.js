/**
 * Every tuning number in the game lives here.
 *
 * The design is a wave-defence incremental:
 *   - plants passively produce Sap, and grow bigger (more Sap) the longer they live
 *   - spiders descend each wave and chew the plants down
 *   - Sap buys run upgrades between waves
 *   - a finished season converts into Spores, the permanent meta currency
 */

export const GAME = {
    maxPots: 6,
    startingPots: 2,
    intermissionSeconds: 22,
    lastChanceSeconds: 12,
    bossEvery: 5,
    orbLifetime: 14,
    comboDecay: 3.4
}

/* ------------------------------------------------------------------ plants */

// Growth points needed to reach each stage. Stage 0 is a sprout, stage 5 a
// full bloom. A plant's remaining growth points double as its health pool.
export const PLANT_STAGES = [0, 16, 46, 100, 200, 380]
export const PLANT_MAX_STAGE = PLANT_STAGES.length - 1
export const PLANT_STAGE_INCOME = [0.5, 1.5, 3.6, 7.5, 14, 26]
export const PLANT_BASE_GROWTH = 1.4 // growth points per second
export const PLANT_SEED_COST = wave => Math.ceil(18 + wave * 6)

// Harvesting is the engine of the whole incremental curve. A plant in full
// bloom can be cut for a lump of Sap; it drops back to stage 2 and every
// harvest permanently raises the multiplier on everything the garden earns.
export const HARVEST_LUMP_SECONDS = 40
export const HARVEST_RESET_STAGE = 2
export const HARVEST_BONUS = 0.05

/* ----------------------------------------------------------------- spiders */

export const SPIDERS = {
    crawler: {
        name: 'Crawler',
        sprite: 'spiders/crawler.svg',
        cost: 1,
        hp: 7,
        speed: 62,
        size: 54,
        sap: 4,
        biteDps: 4.5,
        unlockWave: 1,
        weight: 10
    },
    scout: {
        name: 'Scout',
        sprite: 'spiders/scout.svg',
        cost: 1,
        hp: 4,
        speed: 128,
        size: 34,
        sap: 4,
        biteDps: 3,
        unlockWave: 3,
        weight: 7
    },
    bruiser: {
        name: 'Bruiser',
        sprite: 'spiders/bruiser.svg',
        cost: 3,
        hp: 34,
        speed: 38,
        size: 92,
        sap: 16,
        biteDps: 13,
        unlockWave: 5,
        weight: 5,
        armor: 1 // flat damage reduction per pellet
    },
    weaver: {
        name: 'Weaver',
        sprite: 'spiders/weaver.svg',
        cost: 2,
        hp: 12,
        speed: 76,
        size: 48,
        sap: 9,
        biteDps: 6,
        unlockWave: 7,
        weight: 6,
        silk: true // rappels down on a thread, swaying as it drops
    },
    spitter: {
        name: 'Spitter',
        sprite: 'spiders/spitter.svg',
        cost: 3,
        hp: 16,
        speed: 52,
        size: 60,
        sap: 14,
        biteDps: 4,
        unlockWave: 9,
        weight: 5,
        ranged: { range: 260, cooldown: 2.6, damage: 7, speed: 260 }
    },
    broodmother: {
        name: 'Broodmother',
        sprite: 'spiders/broodmother.svg',
        cost: 0,
        hp: 260,
        speed: 30,
        size: 168,
        sap: 140,
        biteDps: 26,
        unlockWave: 5,
        weight: 0,
        boss: true,
        armor: 2,
        broodInterval: 4.5,
        broodSize: 2
    }
}

export const SPIDER_ORDER = ['crawler', 'scout', 'bruiser', 'weaver', 'spitter']

/** Builds the spawn list for a wave: what shows up, and how tough it is. */
export const buildWave = wave => {
    const isBoss = wave % GAME.bossEvery === 0
    const budget = Math.round(7 + wave * 3.1 + Math.pow(wave, 1.5) * 0.55)
    const hpMult = 1 + 0.19 * (wave - 1) + 0.014 * Math.pow(wave - 1, 2)
    const speedMult = Math.min(1.85, 1 + 0.021 * (wave - 1))
    const sapMult = 1 + 0.11 * (wave - 1)

    const available = SPIDER_ORDER.filter(id => wave >= SPIDERS[id].unlockWave)
    const spawns = []

    let remaining = budget
    let guard = 400
    while (remaining > 0 && guard-- > 0) {
        const affordable = available.filter(id => SPIDERS[id].cost <= remaining)
        if (!affordable.length) break

        const totalWeight = affordable.reduce((sum, id) => sum + SPIDERS[id].weight, 0)
        let roll = Math.random() * totalWeight
        const chosen = affordable.find(id => (roll -= SPIDERS[id].weight) <= 0) || affordable[0]

        spawns.push(chosen)
        remaining -= SPIDERS[chosen].cost
    }

    // shuffle so the tough ones aren't all bunched at the end
    for (let i = spawns.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[spawns[i], spawns[j]] = [spawns[j], spawns[i]]
    }

    if (isBoss) {
        const bosses = Math.min(3, 1 + Math.floor(wave / 20))
        for (let i = 0; i < bosses; i++) spawns.splice(Math.floor(spawns.length * 0.35) + i, 0, 'broodmother')
    }

    return {
        wave,
        isBoss,
        spawns,
        hpMult,
        speedMult,
        sapMult,
        // spread the spawns out so the wave arrives as a stream, not a wall
        spawnInterval: Math.max(0.28, 1.5 - wave * 0.03)
    }
}

/* ---------------------------------------------------------- run  upgrades */

const cost = (base, growth) => level => Math.ceil(base * Math.pow(growth, level))

export const UPGRADES = [
    {
        id: 'damage',
        name: 'Buckshot',
        icon: 'damage',
        category: 'gun',
        max: 40,
        cost: cost(24, 1.42),
        blurb: '+2 damage per shell',
        detail: lvl => `${4 + lvl * 2} damage`
    },
    {
        id: 'spread',
        name: 'Wide Choke',
        icon: 'spread',
        category: 'gun',
        max: 20,
        cost: cost(34, 1.44),
        blurb: 'Wider blast — hits more spiders at once',
        detail: lvl => `${Math.round(48 + lvl * 7)}px blast`
    },
    {
        id: 'magazine',
        name: 'Bandolier',
        icon: 'magazine',
        category: 'gun',
        max: 20,
        cost: cost(40, 1.5),
        blurb: '+2 shells before reloading',
        detail: lvl => `${5 + lvl * 2} shells`
    },
    {
        id: 'reload',
        name: 'Quick Hands',
        icon: 'reload',
        category: 'gun',
        max: 15,
        cost: cost(45, 1.5),
        blurb: 'Faster reloads and faster follow-up shots',
        detail: lvl => `${(1.45 * Math.pow(0.89, lvl)).toFixed(2)}s reload`
    },
    {
        id: 'combo',
        name: 'Rhythm',
        icon: 'combo',
        category: 'gun',
        max: 15,
        cost: cost(55, 1.5),
        blurb: 'Bigger combo bonus, higher ceiling',
        detail: lvl => `up to x${(2.5 + lvl * 0.5).toFixed(1)}`
    },
    {
        id: 'fertilizer',
        name: 'Fertilizer',
        icon: 'fertilizer',
        category: 'garden',
        max: 30,
        cost: cost(42, 1.44),
        blurb: '+18% growth speed',
        detail: lvl => `x${(1 + lvl * 0.18).toFixed(2)} growth`
    },
    {
        id: 'trimmer',
        name: 'Trimmers',
        icon: 'trimmer',
        category: 'garden',
        max: 8,
        cost: cost(320, 1.55),
        blurb: 'Cuts a plant the moment it reaches full bloom',
        detail: lvl => (lvl === 0 ? 'harvest by hand (E)' : `auto after ${(6 * Math.pow(0.72, lvl - 1)).toFixed(1)}s`)
    },
    {
        id: 'yield',
        name: 'Rich Soil',
        icon: 'yield',
        category: 'garden',
        max: 40,
        cost: cost(38, 1.44),
        blurb: '+22% Sap from everything',
        detail: lvl => `x${(1 + lvl * 0.22).toFixed(2)} Sap`
    },
    {
        id: 'pot',
        name: 'New Pot',
        icon: 'pot',
        category: 'garden',
        max: 4,
        cost: cost(140, 2.35),
        blurb: 'One more pot to grow in',
        detail: lvl => `${GAME.startingPots + lvl} pots`
    },
    {
        id: 'thorns',
        name: 'Thorns',
        icon: 'thorns',
        category: 'garden',
        max: 20,
        cost: cost(85, 1.55),
        blurb: 'Plants hurt whatever is chewing on them',
        detail: lvl => `${(lvl * 3).toFixed(0)} dmg/s`
    },
    {
        id: 'sprinkler',
        name: 'Sprinkler',
        icon: 'sprinkler',
        category: 'garden',
        max: 12,
        cost: cost(110, 1.6),
        blurb: 'Soaks the beds — spiders near your pots crawl slower',
        detail: lvl => `-${Math.round(Math.min(0.6, lvl * 0.07) * 100)}% speed`
    },
    {
        id: 'magnet',
        name: 'Pollen Magnet',
        icon: 'magnet',
        category: 'kit',
        max: 15,
        cost: cost(60, 1.5),
        blurb: 'Sap drifts towards you from further away',
        detail: lvl => `${Math.round(70 + lvl * 90)}px reach`
    },
    {
        id: 'boots',
        name: "Gardener's Boots",
        icon: 'boots',
        category: 'kit',
        max: 12,
        cost: cost(35, 1.45),
        blurb: 'Run faster, jump higher',
        detail: lvl => `${Math.round(340 + lvl * 32)} speed`
    },
    {
        id: 'lamp',
        name: 'Floodlights',
        icon: 'lamp',
        category: 'kit',
        max: 12,
        cost: cost(70, 1.5),
        blurb: 'Brighter lamps, and broken ones flicker back on',
        detail: lvl => `x${(1 + lvl * 0.14).toFixed(2)} light`
    },
    {
        id: 'turret',
        name: 'Scarecrow',
        icon: 'turret',
        category: 'kit',
        max: 20,
        cost: cost(260, 1.62),
        blurb: 'A straw friend that shoots on its own',
        detail: lvl => (lvl === 0 ? 'not built' : `${(5 + lvl * 4).toFixed(0)} dmg / ${(2.4 * Math.pow(0.87, lvl - 1)).toFixed(2)}s`)
    }
]

export const UPGRADE_CATEGORIES = [
    { id: 'gun', name: 'Shotgun' },
    { id: 'garden', name: 'Garden' },
    { id: 'kit', name: 'Kit' }
]

/* --------------------------------------------------------- meta  upgrades */

export const META_UPGRADES = [
    {
        id: 'heirloom',
        name: 'Heirloom Seeds',
        icon: 'sap',
        max: 12,
        cost: lvl => Math.ceil(3 * Math.pow(1.65, lvl)),
        blurb: 'Start every season with extra Sap',
        detail: lvl => `+${120 * lvl} starting Sap`
    },
    {
        id: 'deeproots',
        name: 'Deep Roots',
        icon: 'fertilizer',
        max: 15,
        cost: lvl => Math.ceil(4 * Math.pow(1.6, lvl)),
        blurb: 'Permanently richer harvests',
        detail: lvl => `+${lvl * 12}% Sap`
    },
    {
        id: 'overgrowth',
        name: 'Overgrowth',
        icon: 'sprinkler',
        max: 12,
        cost: lvl => Math.ceil(4 * Math.pow(1.62, lvl)),
        blurb: 'Plants grow faster from the very first wave',
        detail: lvl => `+${lvl * 10}% growth`
    },
    {
        id: 'hardened',
        name: 'Hardened Sprouts',
        icon: 'thorns',
        max: 4,
        cost: lvl => Math.ceil(8 * Math.pow(2.1, lvl)),
        blurb: 'New plants come up already grown',
        detail: lvl => `start at stage ${lvl}`
    },
    {
        id: 'gunsmith',
        name: 'Gunsmith',
        icon: 'damage',
        max: 15,
        cost: lvl => Math.ceil(5 * Math.pow(1.6, lvl)),
        blurb: 'Your shotgun starts meaner',
        detail: lvl => `+${lvl * 2} damage`
    },
    {
        id: 'greenhouse',
        name: 'Greenhouse',
        icon: 'pot',
        max: 3,
        cost: lvl => Math.ceil(14 * Math.pow(2.3, lvl)),
        blurb: 'Begin each season with another pot',
        detail: lvl => `${GAME.startingPots + lvl} pots at start`
    },
    {
        id: 'wideeye',
        name: 'Night Eyes',
        icon: 'spread',
        max: 10,
        cost: lvl => Math.ceil(4 * Math.pow(1.6, lvl)),
        blurb: 'A wider blast and a brighter garden',
        detail: lvl => `+${lvl * 6}% blast`
    },
    {
        id: 'scavenger',
        name: 'Composter',
        icon: 'spore',
        max: 15,
        cost: lvl => Math.ceil(6 * Math.pow(1.55, lvl)),
        blurb: 'Squeeze more Spores out of every season',
        detail: lvl => `+${lvl * 15}% Spores`
    }
]

/** Season score -> Spores. Square-rooted so long runs still feel worth it. */
export const sporesFromScore = (score, scavengerLevel = 0) =>
    Math.floor(Math.sqrt(Math.max(0, score) / 55) * (1 + 0.15 * scavengerLevel))

export const seasonScore = ({ sapEarned, wave, spidersKilled }) =>
    Math.floor(sapEarned + wave * 420 + spidersKilled * 12)
