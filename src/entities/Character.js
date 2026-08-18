import { viewport } from '../core/canvas'
import { input } from '../core/input'
import { loadImage, loadManifest, loadAnimations, makeGlowSprite } from '../core/assets'
import { audioPlayer } from '../audio/AudioPlayer'
import { fx } from '../fx/fx'
import { clamp } from '../core/helpers'

const GRAVITY = 2000
const LANTERN = makeGlowSprite(128, [255, 244, 214])
const MAX_TILT = 0.95 // ~55 degrees; beyond that the sprite reads as a fallen-over head

export class Character {
    constructor(manifest, run) {
        this.manifest = manifest
        this.run = run

        this.lowerBody = {
            ...manifest.lowerBody,
            running: manifest.animations.get('running'),
            jumping: manifest.animations.get('jumping')
        }
        this.upperBody = { ...manifest.upperBody }

        this.width = this.lowerBody.width
        this.height = this.lowerBody.height

        this.x = viewport.width / 2 - this.width / 2
        this.y = viewport.groundY - this.height
        this.velocityY = 0
        this.onGround = true
        this.stride = 0
        this.angle = 0
        this.tilt = 0
        this.flip = false

        this.ammo = run.stats.magazine
        this.reloading = 0
        this.shotTimer = 0
        this.recoil = 0
        this.flashTimer = 0
        this.pivot = { x: 0, y: 0 }
        this.muzzle = { x: 0, y: 0 }
    }

    get centerX() {
        return this.x + this.width / 2
    }

    get centerY() {
        return this.y + this.height / 2
    }

    refill() {
        this.ammo = this.run.stats.magazine
        this.reloading = 0
    }

    startReload() {
        if (this.reloading > 0 || this.ammo >= this.run.stats.magazine) return
        this.reloading = this.run.stats.reloadTime
        audioPlayer.play('reload', { volume: 0.7 })
    }

    update(dt, { canAct = true, aim } = {}) {
        const stats = this.run.stats

        // ------------------------------------------------------------ movement
        let move = 0
        if (canAct) {
            if (input.left) move -= 1
            if (input.right) move += 1
        }

        if (move !== 0) {
            this.x += move * stats.moveSpeed * dt
            this.stride += stats.moveSpeed * dt
        } else {
            this.stride = 0
        }
        this.x = clamp(this.x, -20, viewport.width - this.width + 20)

        if (canAct && input.jump && this.onGround) {
            this.velocityY = -stats.jumpVelocity
            this.onGround = false
            fx.burst(this.centerX, this.y + this.height, 6, {
                colors: ['#5a4632', '#3d2f22'],
                speed: [40, 130],
                size: [2, 4],
                life: [0.2, 0.4],
                gravity: 1400
            })
        }

        this.velocityY += GRAVITY * dt
        this.y += this.velocityY * dt
        if (this.y + this.height >= viewport.groundY) {
            this.y = viewport.groundY - this.height
            this.velocityY = 0
            this.onGround = true
        }

        // ---------------------------------------------------------------- aim
        this.pivot.x = this.x + this.width / 2
        this.pivot.y = this.y + 30

        const dx = (aim ? aim.x : input.pointer.x) - this.pivot.x
        const dy = (aim ? aim.y : input.pointer.y) - this.pivot.y
        this.angle = Math.atan2(dy, dx)
        this.flip = Math.cos(this.angle) < 0

        // The torso is a single sprite, so letting it spin all the way to
        // vertical puts the head on its side. Clamp the drawn tilt and let
        // the hitscan keep the real angle.
        const facing = this.flip
            ? this.angle > 0
                ? Math.PI - this.angle
                : -Math.PI - this.angle
            : this.angle
        this.tilt = clamp(facing, -MAX_TILT, MAX_TILT)

        const { x: reach, y: lift } = this.upperBody.muzzle
        const cos = Math.cos(this.tilt)
        const sin = Math.sin(this.tilt)
        const localX = cos * reach - sin * lift
        const localY = sin * reach + cos * lift
        this.muzzle.x = this.pivot.x + (this.flip ? -localX : localX)
        this.muzzle.y = this.pivot.y + localY

        // ------------------------------------------------------------- weapon
        this.shotTimer = Math.max(0, this.shotTimer - dt)
        this.recoil = Math.max(0, this.recoil - dt * 5)
        this.flashTimer = Math.max(0, this.flashTimer - dt)

        if (this.reloading > 0) {
            this.reloading -= dt
            if (this.reloading <= 0) {
                this.reloading = 0
                this.ammo = stats.magazine
                audioPlayer.play('shell', { volume: 0.55 })
            }
        }
    }

    /** Returns the shot origin when a shell is actually spent, otherwise null. */
    tryFire() {
        if (this.shotTimer > 0 || this.reloading > 0) return null

        if (this.ammo <= 0) {
            this.startReload()
            return null
        }

        this.ammo -= 1
        this.shotTimer = this.run.stats.shotCooldown
        this.recoil = 1
        this.flashTimer = 0.07

        audioPlayer.play('gunshot')
        fx.kick(7)
        fx.glow(this.muzzle.x, this.muzzle.y, 260, { life: 0.1 })
        fx.burst(this.muzzle.x, this.muzzle.y, 8, {
            colors: ['#ffd75e', '#ffefb0', '#ff9c3c'],
            speed: [120, 420],
            size: [2, 5],
            life: [0.1, 0.26],
            gravity: 180,
            spread: 0.8,
            angle: this.flip ? Math.PI - this.tilt : this.tilt
        })

        if (this.ammo === 0) this.startReload()
        return { x: this.muzzle.x, y: this.muzzle.y }
    }

    draw(ctx) {
        this.drawLegs(ctx)
        this.drawTorso(ctx)
    }

    drawLegs(ctx) {
        const anim = this.onGround ? this.lowerBody.running : this.lowerBody.jumping
        const frames = [...anim.keys()]
        const name = this.onGround
            ? frames[Math.floor(this.stride / 34) % frames.length]
            : frames[0]
        const frame = anim.get(name)
        if (!frame) return

        ctx.drawImage(
            this.lowerBody.spriteSheet,
            frame.x,
            this.flip ? frame.y + frame.height : frame.y,
            frame.width,
            frame.height,
            this.x,
            this.y,
            this.width,
            this.height
        )
    }

    drawTorso(ctx) {
        const { width, height, pivot } = this.upperBody
        const kick = this.recoil * 9

        ctx.save()
        ctx.translate(this.pivot.x, this.pivot.y)
        if (this.flip) ctx.scale(-1, 1)
        ctx.rotate(this.tilt)
        ctx.drawImage(this.upperBody.image, -pivot.x - kick, -pivot.y, width, height)
        ctx.restore()
    }

    /**
     * A soft pool of light the gardener always carries. Without it, shooting
     * out the lamp above your head would leave you completely invisible.
     */
    drawLantern(maskCtx) {
        const radius = 190
        maskCtx.save()
        maskCtx.globalAlpha = 0.55
        maskCtx.drawImage(
            LANTERN,
            this.centerX - radius,
            this.centerY - radius * 0.85,
            radius * 2,
            radius * 1.7
        )
        maskCtx.restore()
    }

    /** The muzzle flash erases darkness, so the whole garden registers the bang. */
    drawFlash(maskCtx) {
        if (this.flashTimer <= 0) return
        const { width, height, muzzle } = this.upperBody

        maskCtx.save()
        maskCtx.globalAlpha = 0.22
        maskCtx.fillStyle = '#000'
        maskCtx.fillRect(0, 0, viewport.width, viewport.height)
        maskCtx.restore()

        maskCtx.save()
        maskCtx.translate(this.pivot.x, this.pivot.y)
        if (this.flip) maskCtx.scale(-1, 1)
        maskCtx.rotate(this.tilt)
        maskCtx.globalAlpha = 0.9
        maskCtx.drawImage(
            this.manifest.flashImage,
            muzzle.x - 40,
            muzzle.y - height * 0.28,
            width * 0.85,
            height * 0.55
        )
        maskCtx.restore()
    }
}

export const loadCharacter = async run => {
    const manifest = await loadManifest('character')
    manifest.lowerBody.spriteSheet = await loadImage(manifest.lowerBody.spriteSheetURL)
    manifest.upperBody.image = await loadImage(manifest.upperBody.imageURL)
    manifest.flashImage = await loadImage(manifest.flashImageURL)
    manifest.animations = loadAnimations(manifest.animationsToBeLoaded)
    return new Character(manifest, run)
}
