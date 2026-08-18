import './styles/style.scss'

import { game } from './game/Game'
import { screens } from './ui/screens'
import { audioPlayer } from './audio/AudioPlayer'

const loadingScreen = document.querySelector('#loading-screen')

const boot = async () => {
    // the browser will not let us make noise until the player has clicked once
    const unlock = () => audioPlayer.resume()
    window.addEventListener('pointerdown', unlock, { once: true })
    window.addEventListener('keydown', unlock, { once: true })

    // the small effects block boot; the music arrives on its own time
    await Promise.all([audioPlayer.loadCore(), game.load()])
    audioPlayer.loadDeferred()

    // handy from the console, and what the playtest harness drives
    window.__game = game

    loadingScreen.classList.add('hidden')
    screens.showTitle()
}

boot().catch(error => {
    console.error(error)
    loadingScreen.innerHTML = `<p class="loading-text loading-text--error">The garden refused to load.<br><small>${error.message}</small></p>`
})
