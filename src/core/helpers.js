export const clamp = (value, min, max) => (value < min ? min : value > max ? max : value)

export const randomIntFromRange = (min, max) => Math.floor(Math.random() * (max - min + 1) + min)

export const randomFromRange = (min, max) => Math.random() * (max - min) + min

const UNITS = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi']

/** 1234 -> "1.23K". Keeps small numbers readable and big ones short. */
export const formatNumber = value => {
    const number = Number(value) || 0
    const sign = number < 0 ? '-' : ''
    let n = Math.abs(number)

    if (n < 1000) {
        return sign + (n < 10 && n % 1 !== 0 ? n.toFixed(1) : Math.floor(n).toString())
    }

    let unit = 0
    while (n >= 1000 && unit < UNITS.length - 1) {
        n /= 1000
        unit++
    }

    return `${sign}${n < 10 ? n.toFixed(2) : n < 100 ? n.toFixed(1) : Math.floor(n)}${UNITS[unit]}`
}
