import { assetUrl } from '../core/assets'
import { save, persist } from '../game/save'

// Small, decoded before the title screen appears.
const CORE_FILES = {
    gunshot: 'sounds/ShotgunQuieter.mp3',
    splash: 'sounds/Splash.mp3',
    glass: 'sounds/glass.mp3',
    seed: 'sounds/seed.mp3',
    plant: 'sounds/plant.mp3',
    spiderBite: 'sounds/spiderBite.mp3'
}

// Multi-megabyte, fetched in the background so boot stays quick.
const DEFERRED_FILES = {
    music: 'sounds/reggae.mp3'
}

/**
 * Sample playback for the sounds the project already had, plus a handful of
 * small synthesised ones (reload clicks, pickups, the wave horn) so the new
 * mechanics have their own voice without shipping more audio files.
 */
export class AudioPlayer {
    constructor() {
        this.context = null
        this.buffers = new Map()
        this.musicSource = null
        this.ready = false
    }

    init() {
        if (this.context) return
        const Context = window.AudioContext || window.webkitAudioContext
        this.context = new Context()
        this.fxGain = this.context.createGain()
        this.musicGain = this.context.createGain()
        this.fxGain.connect(this.context.destination)
        this.musicGain.connect(this.context.destination)
        this.fxGain.gain.value = save.settings.fx
        this.musicGain.gain.value = save.settings.music
    }

    resume() {
        this.init()
        if (this.context.state === 'suspended') this.context.resume()
    }

    async loadOne(name, path) {
        try {
            const response = await fetch(assetUrl(path))
            const bytes = await response.arrayBuffer()
            this.buffers.set(name, await this.context.decodeAudioData(bytes))
        } catch (error) {
            // a missing sound should never stop the game from starting
            console.warn(`Could not load sound "${name}"`, error)
        }
    }

    async loadCore() {
        this.init()
        await Promise.all(Object.entries(CORE_FILES).map(([name, path]) => this.loadOne(name, path)))
        this.ready = true
    }

    /** Fire and forget: the music simply starts once it has arrived. */
    loadDeferred() {
        this.init()
        Object.entries(DEFERRED_FILES).forEach(([name, path]) =>
            this.loadOne(name, path).then(() => {
                if (this.wantsMusic) this.playMusic()
            })
        )
    }

    play(name, { volume = 1, rate = 1 } = {}) {
        if (!this.context) return
        const buffer = this.buffers.get(name)

        if (!buffer) {
            const synth = SYNTHS[name]
            if (synth) synth(this.context, this.fxGain, volume)
            return
        }

        const source = this.context.createBufferSource()
        const gain = this.context.createGain()
        gain.gain.value = volume
        source.buffer = buffer
        source.playbackRate.value = rate
        source.connect(gain)
        gain.connect(this.fxGain)
        source.start(0)
    }

    playMusic() {
        this.wantsMusic = true
        if (!this.context || this.musicSource) return
        const buffer = this.buffers.get('music')
        if (!buffer) return
        const source = this.context.createBufferSource()
        source.buffer = buffer
        source.loop = true
        source.connect(this.musicGain)
        source.start(0)
        this.musicSource = source
    }

    setVolume(type, value) {
        this.init()
        const clamped = Math.max(0, Math.min(1, Number(value) || 0))
        if (type === 'MUSIC') {
            this.musicGain.gain.value = clamped
            save.settings.music = clamped
        } else {
            this.fxGain.gain.value = clamped
            save.settings.fx = clamped
        }
        persist()
    }
}

/* ------------------------------------------------- tiny synthesised sounds */

const envelope = (context, destination, { type = 'sine', from, to, duration, gain, curve = 'exp' }) => {
    const oscillator = context.createOscillator()
    const amp = context.createGain()
    const now = context.currentTime

    oscillator.type = type
    oscillator.frequency.setValueAtTime(from, now)
    if (curve === 'exp') oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, to), now + duration)
    else oscillator.frequency.linearRampToValueAtTime(to, now + duration)

    amp.gain.setValueAtTime(0, now)
    amp.gain.linearRampToValueAtTime(gain, now + 0.008)
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration)

    oscillator.connect(amp)
    amp.connect(destination)
    oscillator.start(now)
    oscillator.stop(now + duration + 0.02)
}

const noise = (context, destination, { duration, gain, frequency = 1600, q = 1 }) => {
    const frames = Math.floor(context.sampleRate * duration)
    const buffer = context.createBuffer(1, frames, context.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames)

    const source = context.createBufferSource()
    const filter = context.createBiquadFilter()
    const amp = context.createGain()

    source.buffer = buffer
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = q
    amp.gain.value = gain

    source.connect(filter)
    filter.connect(amp)
    amp.connect(destination)
    source.start(0)
}

const SYNTHS = {
    reload: (context, out, volume) => {
        noise(context, out, { duration: 0.07, gain: 0.35 * volume, frequency: 900, q: 3 })
    },
    shell: (context, out, volume) => {
        envelope(context, out, { type: 'square', from: 1400, to: 700, duration: 0.07, gain: 0.09 * volume })
    },
    pickup: (context, out, volume) => {
        envelope(context, out, { type: 'triangle', from: 700, to: 1500, duration: 0.11, gain: 0.16 * volume })
    },
    upgrade: (context, out, volume) => {
        ;[523.25, 659.25, 783.99].forEach((frequency, i) => {
            window.setTimeout(
                () =>
                    envelope(context, out, {
                        type: 'triangle',
                        from: frequency,
                        to: frequency,
                        duration: 0.22,
                        gain: 0.13 * volume
                    }),
                i * 55
            )
        })
    },
    hush: (context, out, volume) => {
        envelope(context, out, { type: 'sine', from: 320, to: 90, duration: 1.1, gain: 0.18 * volume })
        window.setTimeout(
            () => envelope(context, out, { type: 'sine', from: 240, to: 70, duration: 1.3, gain: 0.14 * volume }),
            180
        )
    },
    denied: (context, out, volume) => {
        envelope(context, out, { type: 'sawtooth', from: 220, to: 110, duration: 0.16, gain: 0.1 * volume })
    },
    wave: (context, out, volume) => {
        envelope(context, out, { type: 'sawtooth', from: 130, to: 260, duration: 0.7, gain: 0.11 * volume })
        window.setTimeout(
            () => envelope(context, out, { type: 'sawtooth', from: 196, to: 392, duration: 0.6, gain: 0.09 * volume }),
            120
        )
    },
    boss: (context, out, volume) => {
        envelope(context, out, { type: 'sawtooth', from: 180, to: 42, duration: 1.5, gain: 0.22 * volume })
        noise(context, out, { duration: 1.2, gain: 0.13 * volume, frequency: 220, q: 0.7 })
    },
    victory: (context, out, volume) => {
        ;[392, 523.25, 659.25, 784].forEach((frequency, i) => {
            window.setTimeout(
                () =>
                    envelope(context, out, {
                        type: 'triangle',
                        from: frequency,
                        to: frequency,
                        duration: 0.3,
                        gain: 0.12 * volume
                    }),
                i * 90
            )
        })
    }
}

export const audioPlayer = new AudioPlayer()
