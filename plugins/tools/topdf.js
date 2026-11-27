import { runConvert } from '../../lib/converter.js'

const handler = async (m, { conn, rawConn }) => runConvert(m, conn, rawConn, 'topdf')
handler.command = /^topdf$/i

export default handler
