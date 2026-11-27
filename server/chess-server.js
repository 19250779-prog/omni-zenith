import http from 'node:http'
import crypto from 'node:crypto'
import pg from 'pg'
import 'dotenv/config'
import { handleNusantara } from './nusantara.js'

const { Pool } = pg

// gateway.js opsional — dashboard tidak ikut di repo publik
let handleGateway = null
try {
  const gatewayModule = await import('./gateway.js')
  const kandidat = [
    gatewayModule.handleGateway,
    gatewayModule.default?.handleGateway,
    typeof gatewayModule.default === 'function' ? gatewayModule.default : null,
  ]
  handleGateway = kandidat.find(f => typeof f === 'function') || null
} catch {
  // lanjut tanpa dashboard gateway
}

let chessSiap = false

const PORT = Number(
  process.env.CHESS_PORT ||
  process.env.PORT ||
  15549
)

const connectionString =
  process.env.CHESS_DATABASE_URL ||
  process.env.DATABASE_URL ||
  ''

const pool = new Pool({
  connectionString,
  ssl: { rejectUnauthorized: false }
})

function sendJson(res, status, data) {
  const body = JSON.stringify(data)

  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  })

  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = ''

    req.on('data', chunk => {
      body += chunk

      if (body.length > 1024 * 1024) {
        reject(new Error('Request terlalu besar'))
        req.destroy()
      }
    })

    req.on('end', () => {
      if (!body) {
        resolve({})
        return
      }

      try {
        resolve(JSON.parse(body))
      } catch {
        reject(new Error('JSON tidak valid'))
      }
    })

    req.on('error', reject)
  })
}

function now() {
  return Date.now()
}

function cleanPlayer(value) {
  return String(value || '').trim().slice(0, 100)
}

function cleanRoom(value) {
  return String(value || '').trim().toUpperCase().slice(0, 20)
}

function newToken() {
  return crypto.randomBytes(20).toString('hex')
}

function makeRoomCode() {
  return crypto.randomBytes(3).toString('hex').toUpperCase()
}

function initialBoard() {
  const back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r']

  const b = Array.from({ length: 8 }, () => Array(8).fill(null))

  for (let c = 0; c < 8; c++) {
    b[0][c] = { color: 'b', type: back[c] }
    b[1][c] = { color: 'b', type: 'p' }
    b[6][c] = { color: 'w', type: 'p' }
    b[7][c] = { color: 'w', type: back[c] }
  }

  return b
}

function defaultCastle() {
  return {
    w: { k: true, q: true },
    b: { k: true, q: true }
  }
}

function defaultCaptured() {
  return { w: [], b: [] }
}

function jsonb(value) {
  if (typeof value === 'string') return value
  return JSON.stringify(value)
}

async function ensureTables() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS chess_games (
      id BIGSERIAL PRIMARY KEY,
      room_code VARCHAR(20) NOT NULL UNIQUE,
      white_player VARCHAR(100),
      black_player VARCHAR(100),
      white_token VARCHAR(64),
      black_token VARCHAR(64),
      status VARCHAR(20) NOT NULL DEFAULT 'waiting',
      turn CHAR(1) NOT NULL DEFAULT 'w',
      board JSONB NOT NULL,
      castle JSONB NOT NULL,
      en_passant JSONB,
      halfmove INT NOT NULL DEFAULT 0,
      captured JSONB NOT NULL,
      move_count INT NOT NULL DEFAULT 0,
      winner VARCHAR(10),
      version BIGINT NOT NULL DEFAULT 0,
      created_at BIGINT NOT NULL,
      updated_at BIGINT NOT NULL
    )
  `)

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_chess_games_status
    ON chess_games(status)
  `)
}

function toGamePayload(row) {
  return {
    ok: true,
    id: String(row.id),
    roomCode: row.room_code,
    board: row.board,
    turn: row.turn,
    castle: row.castle,
    enPassant: row.en_passant,
    halfmove: row.halfmove,
    captured: row.captured,
    moveCount: row.move_count,
    status: row.status,
    winner: row.winner,
    version: Number(row.version)
  }
}

async function getGameById(id) {
  const { rows } = await pool.query(
    'SELECT * FROM chess_games WHERE id = $1 LIMIT 1',
    [id]
  )

  return rows[0] || null
}

async function getGameByRoomCode(roomCode) {
  const { rows } = await pool.query(
    'SELECT * FROM chess_games WHERE room_code = $1 LIMIT 1',
    [roomCode]
  )

  return rows[0] || null
}

function colorFromToken(row, token) {
  if (!token) return null
  if (row.white_token && token === row.white_token) return 'w'
  if (row.black_token && token === row.black_token) return 'b'
  return null
}

async function createGame(player) {
  let roomCode = null

  for (let i = 0; i < 10; i++) {
    const candidate = makeRoomCode()
    const existing = await getGameByRoomCode(candidate)

    if (!existing) {
      roomCode = candidate
      break
    }
  }

  if (!roomCode) {
    throw new Error('Gagal membuat room code')
  }

  const token = newToken()
  const timestamp = now()

  const { rows } = await pool.query(
    `
    INSERT INTO chess_games (
      room_code, white_player, white_token,
      status, turn,
      board, castle, en_passant, halfmove, captured, move_count,
      version, created_at, updated_at
    )
    VALUES ($1, $2, $3, 'waiting', 'w', $4, $5, NULL, 0, $6, 0, 0, $7, $8)
    RETURNING id
    `,
    [
      roomCode,
      player,
      token,
      jsonb(initialBoard()),
      jsonb(defaultCastle()),
      jsonb(defaultCaptured()),
      timestamp,
      timestamp
    ]
  )

  const row = await getGameById(rows[0].id)

  return {
    ...toGamePayload(row),
    token,
    color: 'w',
    room_code: row.room_code
  }
}

async function joinGame(roomCode, player) {
  const row = await getGameByRoomCode(roomCode)

  if (!row) {
    return { error: 'ROOM_NOT_FOUND' }
  }

  if (row.white_player === player) {
    return {
      ...toGamePayload(row),
      token: row.white_token,
      color: 'w',
      room_code: row.room_code
    }
  }

  if (row.black_player === player) {
    return {
      ...toGamePayload(row),
      token: row.black_token,
      color: 'b',
      room_code: row.room_code
    }
  }

  if (row.black_player) {
    return { error: 'ROOM_FULL' }
  }

  const token = newToken()

  const updateResult = await pool.query(
    `
    UPDATE chess_games
    SET black_player = $1, black_token = $2,
        status = 'playing', updated_at = $3
    WHERE id = $4 AND black_player IS NULL
    `,
    [player, token, now(), row.id]
  )

  if (updateResult.rowCount === 0) {
    const fresh = await getGameById(row.id)

    if (fresh?.black_player === player) {
      return {
        ...toGamePayload(fresh),
        token: fresh.black_token,
        color: 'b',
        room_code: fresh.room_code
      }
    }

    return { error: 'ROOM_FULL' }
  }

  const fresh = await getGameById(row.id)

  return {
    ...toGamePayload(fresh),
    token,
    color: 'b',
    room_code: fresh.room_code
  }
}

async function syncGame(id, body) {
  const row = await getGameById(id)

  if (!row) {
    return {
      status: 404,
      data: { ok: false, error: 'ROOM_NOT_FOUND' }
    }
  }

  const playerColor = colorFromToken(row, body.token)

  if (!playerColor) {
    return {
      status: 403,
      data: { ok: false, error: 'INVALID_TOKEN' }
    }
  }

  if (body.resign === true) {
    if (row.status === 'finished') {
      return { status: 200, data: toGamePayload(row) }
    }

    const winnerColor = playerColor === 'w' ? 'b' : 'w'
    const nextVersion = Number(row.version) + 1

    await pool.query(
      `
      UPDATE chess_games
      SET status = 'finished', winner = $1,
          version = $2, updated_at = $3
      WHERE id = $4 AND version = $5
      `,
      [winnerColor, nextVersion, now(), id, row.version]
    )

    const fresh = await getGameById(id)

    return { status: 200, data: toGamePayload(fresh) }
  }

  if (row.status === 'finished') {
    return {
      status: 409,
      data: { ok: false, error: 'GAME_FINISHED' }
    }
  }

  if (row.status !== 'playing') {
    return {
      status: 409,
      data: { ok: false, error: 'WAITING_FOR_PLAYER' }
    }
  }

  if (row.turn !== playerColor) {
    return {
      status: 409,
      data: { ok: false, error: 'NOT_YOUR_TURN' }
    }
  }

  const clientVersion = Number(body.version)

  if (
    Number.isFinite(clientVersion) &&
    clientVersion !== Number(row.version)
  ) {
    return {
      status: 409,
      data: { ok: false, error: 'STALE_VERSION' }
    }
  }

  const nextTurn = playerColor === 'w' ? 'b' : 'w'
  const nextVersion = Number(row.version) + 1
  const finished = body.status === 'finished'

  const winner =
    finished && (body.winner === 'w' || body.winner === 'b')
      ? body.winner
      : null

  const updateResult = await pool.query(
    `
    UPDATE chess_games
    SET
      turn = $1,
      board = $2,
      castle = $3,
      en_passant = $4,
      halfmove = $5,
      captured = $6,
      move_count = $7,
      status = $8,
      winner = $9,
      version = $10,
      updated_at = $11
    WHERE id = $12 AND version = $13
    `,
    [
      nextTurn,
      jsonb(body.board ?? row.board),
      jsonb(body.castle ?? row.castle),
      body.enPassant != null ? jsonb(body.enPassant) : null,
      Number(body.halfmove || 0),
      jsonb(body.captured ?? row.captured),
      Number(body.moveCount || 0),
      finished ? 'finished' : 'playing',
      winner,
      nextVersion,
      now(),
      id,
      row.version
    ]
  )

  if (updateResult.rowCount === 0) {
    return {
      status: 409,
      data: { ok: false, error: 'STALE_VERSION' }
    }
  }

  const fresh = await getGameById(id)

  return { status: 200, data: toGamePayload(fresh) }
}

async function handle(req, res) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    })

    res.end()
    return
  }

  const url = new URL(
    req.url,
    `http://${req.headers.host || 'localhost'}`
  )

  try {
    const jalurNusantara =
      url.pathname.startsWith('/kategori/') ||
      url.pathname.startsWith('/api/nusantara/')

    if (
      req.method === 'GET' &&
      (
        url.pathname === '/gateway' ||
        url.pathname === '/api/gateway' ||
        url.pathname === '/' ||
        url.pathname === '/google-drive/callback' ||
        jalurNusantara
      )
    ) {
      // Track Data Indonesia tetap jalan walau gateway.js tidak ada
      if (jalurNusantara) {
        return await handleNusantara(req, res, url)
      }

      if (typeof handleGateway !== 'function') {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        return res.end('Not Found')
      }

      const gatewayUrl = new URL(url.href)

      if (gatewayUrl.pathname === '/') {
        gatewayUrl.pathname = '/gateway'
      }

      return await handleGateway(req, res, gatewayUrl)
    }

    if (req.method === 'GET' && url.pathname === '/health') {
      return sendJson(res, 200, {
        ok: true,
        service: 'Omni Zenith',
        database: chessSiap,
        gateway: '/gateway',
        port: PORT
      })
    }

    if (!chessSiap) {
      return sendJson(res, 503, {
        ok: false,
        error: 'CHESS_DATABASE_NOT_CONFIGURED',
        hint:
          'Isi CHESS_DATABASE_URL / DATABASE_URL di .env, lalu restart bot. Gateway dapat berjalan tanpa database catur.'
      })
    }

    if (
      req.method === 'POST' &&
      url.pathname === '/api/chess/create'
    ) {
      const body = await readBody(req)

      const player = cleanPlayer(
        body.player || body.playerId || body.jid
      )

      if (!player) {
        return sendJson(res, 400, {
          ok: false,
          error: 'PLAYER_REQUIRED'
        })
      }

      const created = await createGame(player)

      return sendJson(res, 200, created)
    }

    if (
      req.method === 'POST' &&
      url.pathname === '/api/chess/join'
    ) {
      const body = await readBody(req)

      const roomCode = cleanRoom(
        body.room || body.roomCode || body.code
      )

      const player = cleanPlayer(
        body.player || body.playerId || body.jid
      )

      if (!roomCode || !player) {
        return sendJson(res, 400, {
          ok: false,
          error: 'ROOM_AND_PLAYER_REQUIRED'
        })
      }

      const joined = await joinGame(roomCode, player)

      if (joined.error === 'ROOM_NOT_FOUND') {
        return sendJson(res, 404, {
          ok: false,
          error: 'ROOM_NOT_FOUND'
        })
      }

      if (joined.error === 'ROOM_FULL') {
        return sendJson(res, 409, {
          ok: false,
          error: 'ROOM_FULL'
        })
      }

      return sendJson(res, 200, joined)
    }

    if (url.pathname.startsWith('/api/chess/')) {
      const id = decodeURIComponent(
        url.pathname.slice('/api/chess/'.length)
      ).trim()

      if (!id || !/^[0-9]+$/.test(id)) {
        return sendJson(res, 400, {
          ok: false,
          error: 'INVALID_GAME_ID'
        })
      }

      if (req.method === 'GET') {
        const token = url.searchParams.get('token') || ''
        const row = await getGameById(id)

        if (!row) {
          return sendJson(res, 404, {
            ok: false,
            error: 'ROOM_NOT_FOUND'
          })
        }

        if (!colorFromToken(row, token)) {
          return sendJson(res, 403, {
            ok: false,
            error: 'INVALID_TOKEN'
          })
        }

        return sendJson(res, 200, toGamePayload(row))
      }

      if (req.method === 'POST') {
        const body = await readBody(req)
        const result = await syncGame(id, body)

        return sendJson(res, result.status, result.data)
      }

      return sendJson(res, 405, {
        ok: false,
        error: 'METHOD_NOT_ALLOWED'
      })
    }

    return sendJson(res, 404, {
      ok: false,
      error: 'NOT_FOUND'
    })
  } catch (error) {
    console.error('[CHESS SERVER ERROR]', error)

    if (!res.headersSent) {
      return sendJson(res, 500, {
        ok: false,
        error: 'INTERNAL_SERVER_ERROR',
        message:
          process.env.NODE_ENV === 'development'
            ? error.message
            : 'Internal server error'
      })
    }

    res.end()
  }
}

async function siapkanChess() {
  if (!connectionString) {
    throw new Error(
      'CHESS_DATABASE_URL / DATABASE_URL belum diisi di .env'
    )
  }

  console.log('[CHESS] Checking Neon Postgres...')

  await pool.query('SELECT 1')

  console.log('[CHESS] Neon Postgres connected')

  console.log('[CHESS] Creating/checking tables...')

  await ensureTables()

  chessSiap = true

  console.log('[CHESS] Tables ready')
}

export async function startChessServer() {
  try {
    await siapkanChess()
  } catch (error) {
    console.log('')
    console.log(
      '[CHESS] Database catur belum siap, game online tidak bisa dipakai.'
    )
    console.log(`[CHESS] Alasan: ${error?.message || error}`)
    console.log(
      '[GATEWAY] Server HTTP tetap dapat berjalan tanpa database catur.'
    )
    console.log('')
  }

  const server = http.createServer(handle)

  await new Promise((resolve, reject) => {
    server.once('error', reject)

    server.listen(PORT, '0.0.0.0', () => {
      server.removeListener('error', reject)
      resolve()
    })
  })

  server.on('error', error => {
    console.error('[SERVER] HTTP error:', error?.message || error)
  })

  console.log('')
  console.log('======================================')
  console.log('          Omni Zenith HTTP SERVER')
  console.log('======================================')
  console.log(`Port      : ${PORT}`)
  console.log(
    `Catur     : ${chessSiap ? 'ONLINE (Neon Postgres)' : 'OFF (database belum disetel)'}`
  )
  console.log(`Gateway   : ${typeof handleGateway === 'function' ? 'HANDLER TERDETEKSI' : 'HANDLER BELUM DIEKSPOR'}`)
  console.log('UI        : /')
  console.log('Gateway   : /gateway')
  console.log('Gateway   : /api/gateway')
  console.log('======================================')
  console.log('')

  const shutdown = async signal => {
    console.log(`[SERVER] Menerima ${signal}, mematikan server...`)

    server.close(async () => {
      try {
        await pool.end()
      } catch (error) {
        console.error('[SERVER] Gagal menutup database:', error?.message || error)
      }

      process.exit(0)
    })
  }

  process.once('SIGTERM', () => shutdown('SIGTERM'))
  process.once('SIGINT', () => shutdown('SIGINT'))

  return server
}