import { runConvert } from '../../lib/converter.js'

const handler = async (m, { conn, rawConn }) => runConvert(m, conn, rawConn, 'tojpg')
handler.command = /^tojpg$/i

export default handler
