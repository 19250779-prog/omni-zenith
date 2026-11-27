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

import { settings } from '../config/settings.js'

export const CREATOR_NAME = settings.ownerName || 'Awang OfficiaL'
export const PROJECT_NAME = 'Omni Zenith'
export const PROJECT_YEAR = settings.footerYear || '2026'

export function creatorWatermark() {
  return `© ${PROJECT_YEAR} ${CREATOR_NAME}`
}

export default {
  CREATOR_NAME,
  PROJECT_NAME,
  PROJECT_YEAR,
  creatorWatermark,
}
