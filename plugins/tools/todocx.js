import { runConvert } from '../../lib/converter.js'

const handler = async (m, { conn, rawConn }) => runConvert(m, conn, rawConn, 'todocx')
handler.command = /^(?:todocx|toword)$/i

export default handler
