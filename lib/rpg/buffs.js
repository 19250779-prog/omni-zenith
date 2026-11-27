/**
 * ╔═════════════════════════════════════════════╗
 * ║                 OMNI ZENITH                  ║
 * ║       Beyond Knowledge, Beyond Limits.        ║
 * ╠═════════════════════════════════════════════╣
 * ║  Intelligent Automation Engine               ║
 * ║  WhatsApp AI • Plugins • Commands            ║
 * ╚═════════════════════════════════════════════╝
 *
 * @name       Omni Zenith
 * @version    2.0.0
 * @runtime    Node.js
 * @platform   WhatsApp
 * @modules    AI, Plugins, Commands & Automation
 * @license    See LICENSE file
 */

function getActiveBuffs(user) {
  if (!user.rpg) user.rpg = {}
  if (!user.rpg.buffs || typeof user.rpg.buffs !== 'object') user.rpg.buffs = {}
  const now = Date.now()
  for (const [key, buff] of Object.entries(user.rpg.buffs)) {
    if (!buff || Number(buff.expiresAt) <= now) delete user.rpg.buffs[key]
  }
  return user.rpg.buffs
}

function getBuffValue(user, key) {
  const buff = getActiveBuffs(user)[key]
  return buff ? Number(buff.value) || 0 : 0
}

function setTimedBuff(user, key, value, durationMs) {
  const buffs = getActiveBuffs(user)
  buffs[key] = { value: Number(value) || 0, expiresAt: Date.now() + Math.max(1, Number(durationMs) || 1) }
  return buffs[key]
}

export { getActiveBuffs, getBuffValue, setTimedBuff }

export default { getActiveBuffs, getBuffValue, setTimedBuff }
