import { canvas } from './canvas'

/**
 * One place that knows about the keyboard and the mouse. Systems read the
 * current state during their update tick instead of reacting to raw events,
 * which keeps everything in step with the fixed-delta game loop.
 */
class Input {
    constructor() {
        this.keys = new Set()
        this.pointer = { x: 0, y: 0, inside: false }
        this.firing = false
        this.pressHandlers = new Map()
        this.enabled = true
    }

    listen() {
        window.addEventListener('keydown', event => {
            if (event.repeat) return
            if (HANDLED_KEYS.has(event.code)) event.preventDefault()
            this.keys.add(event.code)
            const handler = this.pressHandlers.get(event.code)
            if (handler) handler()
        })

        window.addEventListener('keyup', event => this.keys.delete(event.code))
        window.addEventListener('blur', () => {
            this.keys.clear()
            this.firing = false
        })

        const updatePointer = event => {
            const rect = canvas.getBoundingClientRect()
            this.pointer.x = ((event.clientX - rect.left) / rect.width) * canvas.width
            this.pointer.y = ((event.clientY - rect.top) / rect.height) * canvas.height
            this.pointer.inside = true
        }

        window.addEventListener('mousemove', updatePointer)
        canvas.addEventListener('mouseleave', () => (this.pointer.inside = false))

        canvas.addEventListener('mousedown', event => {
            if (event.button !== 0) return
            updatePointer(event)
            this.firing = true
        })
        window.addEventListener('mouseup', () => (this.firing = false))
        canvas.addEventListener('contextmenu', event => event.preventDefault())
    }

    /** Registers a one-shot handler for a key press (fires once per keydown). */
    onPress(code, handler) {
        this.pressHandlers.set(code, handler)
    }

    isDown(...codes) {
        return codes.some(code => this.keys.has(code))
    }

    get left() {
        return this.isDown('KeyA', 'ArrowLeft')
    }

    get right() {
        return this.isDown('KeyD', 'ArrowRight')
    }

    get jump() {
        return this.isDown('Space', 'KeyW', 'ArrowUp')
    }
}

const HANDLED_KEYS = new Set([
    'Space',
    'KeyA',
    'KeyD',
    'KeyW',
    'KeyR',
    'KeyE',
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp'
])

export const input = new Input()
