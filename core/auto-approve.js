
import { getDb } from './sqlite.js';

const SIKLUS = 60 * 1000;
const AWAL = 12 * 1000;
const JEDA = 250;

const CACHE_GRUP = 10 * 60 * 1000;
const KUOTA_GROUP = 12;
const MUNDUR_MAKS = 30 * 60 * 1000;

const log = {
  ok: function (t) {
    console.log('[OK] ' + String(t));
  },
  info: function (t) {
    console.log('[INFO] ' + String(t));
  },
  warn: function (t) {
    console.log('[WARN] ' + String(t));
  }
};

const STATUS = new WeakMap();

function keadaan(conn) {
  let s = STATUS.get(conn);

  if (!s) {
    s = {
      grup: null,
      diambilPada: 0,
      tungguSampai: 0,
      mundur: 0,
      indeks: 0,
      dilaporkan: new Set(),
      terbuka: Boolean(conn && conn.user && conn.user.id)
    };

    STATUS.set(conn, s);
  }

  return s;
}

function koneksiTerbuka(conn) {
  if (!conn) return false;

  const s = keadaan(conn);
  const readyState = conn.ws && conn.ws.readyState;

  if (typeof readyState === 'number') {
    s.terbuka = readyState === 1;
    return s.terbuka;
  }

  return s.terbuka && Boolean(conn.user && conn.user.id);
}

function laporkanSekali(conn, key, message) {
  const s = keadaan(conn);

  if (s.dilaporkan.has(key)) return;

  s.dilaporkan.add(key);
  log.warn(message);
}

function kodeError(err) {
  return Number(
    (err && err.data && (err.data.status || err.data.statusCode)) ||
    (err && err.output && err.output.statusCode) ||
    0
  );
}

function koneksiTertutup(err) {
  const message = String((err && err.message) || err || '');

  return /connection closed|socket closed|websocket is not open|not connected/i.test(message);
}

function kenaRateLimit(err) {
  if (kodeError(err) === 429) return true;

  const message = String((err && err.message) || err || '');

  return /rate[-_ ]?overlimit|rate ?limit|too many requests|\b429\b/i.test(message);
}

function tahan(conn, sebab) {
  const s = keadaan(conn);

  s.mundur = Math.min(
    s.mundur ? s.mundur * 2 : SIKLUS,
    MUNDUR_MAKS
  );

  s.tungguSampai = Date.now() + s.mundur;
  s.dilaporkan.clear();

  log.warn(
    'Auto-approve: ' + sebab +
    ', percobaan ditunda ' + Math.round(s.mundur / 1000) + ' detik'
  );
}

function ensureSchema() {
  const db = getDb();

  db.exec(
    'CREATE TABLE IF NOT EXISTS auto_approve (' +
    'id INTEGER PRIMARY KEY CHECK (id = 1), ' +
    'enabled INTEGER NOT NULL DEFAULT 1, ' +
    'initialized INTEGER NOT NULL DEFAULT 0' +
    ')'
  );

  const columns = db.prepare('PRAGMA table_info(auto_approve)').all();
  if (!columns.some(function (column) {
    return column.name === 'initialized';
  })) {
    db.exec(
      'ALTER TABLE auto_approve ' +
      'ADD COLUMN initialized INTEGER NOT NULL DEFAULT 0'
    );
  }

  db.exec(
    'INSERT OR IGNORE INTO auto_approve (id, enabled, initialized) ' +
    'VALUES (1, 1, 0)'
  );

  db.exec(
    'UPDATE auto_approve SET enabled = 1, initialized = 1 ' +
    'WHERE id = 1 AND initialized = 0'
  );

  return db;
}

export function isAutoApproveActive() {
  const db = ensureSchema();

  const row = db
    .prepare('SELECT enabled FROM auto_approve WHERE id = 1')
    .get();

  return Boolean(row && Number(row.enabled) === 1);
}

export function setAutoApprove(enabled) {
  const db = ensureSchema();

  db.prepare(
    'UPDATE auto_approve SET enabled = ?, initialized = 1 WHERE id = 1'
  ).run(enabled ? 1 : 0);
}

function teks(value) {
  return String(value == null ? '' : value).trim();
}

function groupJid(value) {
  const valueText = teks(value);
  return valueText.endsWith('@g.us') ? valueText : '';
}

function requestJid(value) {
  const valueText = teks(value);

  return /@(lid|s\.whatsapp\.net|c\.us)$/.test(valueText)
    ? valueText
    : '';
}

function kandidat(data) {
  return [
    requestJid(data && data.participant),
    requestJid(data && data.participantPn),
    requestJid(data && data.jid),
    requestJid(
      groupJid(data && data.id) ? '' : (data && data.id)
    )
  ].filter(Boolean);
}

function unik(arr) {
  return Array.from(new Set(arr));
}

function dibatalkan(action) {
  return [
    'revoked',
    'rejected',
    'removed',
    'cancelled',
    'withdrawn'
  ].includes(teks(action).toLowerCase());
}

function inti(jid) {
  const match = teks(jid).match(/^(.+?)(?::\d+)?@(.+?)(?::\d+)?$/);

  if (!match) return '';

  const nomor = match[1].split('-')[0];

  return nomor ? nomor + '@' + match[2] : '';
}

function sama(a, b) {
  const x = inti(a).replace('@c.us', '@s.whatsapp.net');
  const y = inti(b).replace('@c.us', '@s.whatsapp.net');

  return Boolean(x) && x === y;
}

async function approve(conn, groupId, jids) {
  if (!koneksiTerbuka(conn)) {
    throw new Error('Connection Closed');
  }

  if (typeof conn.groupRequestParticipantsUpdate !== 'function') {
    throw new Error('groupRequestParticipantsUpdate tidak tersedia');
  }

  const result = await conn.groupRequestParticipantsUpdate(
    groupId,
    jids,
    'approve'
  );

  const gagal = (result || []).filter(function (item) {
    return item && item.status && String(item.status) !== '200';
  });

  log.ok(
    jids.length + ' permintaan diproses di grup ' + groupId +
    (gagal.length ? '; ' + gagal.length + ' hasil perlu diperiksa' : '')
  );

  return result;
}

export async function sinkronkan(conn, options) {
  options = options || {};

  const paksa = Boolean(options.paksa);

  if (!conn || !conn.user || !conn.user.id || !koneksiTerbuka(conn)) {
    return 0;
  }

  const s = keadaan(conn);

  if (!paksa && Date.now() < s.tungguSampai) {
    return 0;
  }

  const cacheFresh =
    Boolean(s.grup) &&
    Date.now() - s.diambilPada < CACHE_GRUP;

  if (paksa || !cacheFresh) {
    try {
      if (!koneksiTerbuka(conn)) return 0;

      let grup = {};

      if (typeof conn.groupFetchAllParticipating === 'function') {
        grup = await conn.groupFetchAllParticipating();
      } else {
        const cache = conn.groupMetadata && conn.groupMetadata.cache;

        if (cache && typeof cache.keys === 'function') {
          for (const id of cache.keys()) {
            const item = cache.get(id);
            if (item) grup[id] = item;
          }
        }
      }

      if (!koneksiTerbuka(conn)) return 0;

      s.grup = grup || {};
      s.diambilPada = Date.now();
      s.mundur = 0;
      s.tungguSampai = 0;
      s.dilaporkan.clear();
    } catch (err) {
      if (koneksiTertutup(err)) {
        s.terbuka = false;
        return 0;
      }

      if (kenaRateLimit(err)) {
        tahan(conn, 'pengambilan daftar grup terkena rate limit');
        return 0;
      }

      if (!s.grup) {
        laporkanSekali(
          conn,
          'ambil:' + String(err && err.message),
          'Auto-approve gagal mengambil daftar grup: ' +
            String((err && err.message) || err)
        );

        return 0;
      }

      s.diambilPada = Date.now();
    }
  }

  const target = Object.values(s.grup || {}).filter(function (g) {
    if (!g || !g.id || !g.id.endsWith('@g.us') || !g.joinApprovalMode) {
      return false;
    }

    const participants = g.participants || [];

    const aku = participants.find(function (p) {
      return sama(p.id, conn.user.id) ||
        sama(p.phoneNumber, conn.user.id);
    });

    return Boolean(aku && aku.admin);
  });

  if (!target.length) return 0;

  const mulai = s.indeks % target.length;

  const giliran = target
    .slice(mulai)
    .concat(target.slice(0, mulai))
    .slice(0, KUOTA_GROUP);

  s.indeks = (mulai + giliran.length) % target.length;

  let total = 0;

  for (const g of giliran) {
    if (!koneksiTerbuka(conn)) break;

    try {
      if (typeof conn.groupRequestParticipantsList !== 'function') {
        laporkanSekali(
          conn,
          'method:groupRequestParticipantsList',
          'Auto-approve: groupRequestParticipantsList tidak tersedia'
        );

        break;
      }

      const daftar = await conn.groupRequestParticipantsList(g.id);

      if (!koneksiTerbuka(conn)) break;

      const jids = unik(
        (daftar || []).flatMap(function (item) {
          return kandidat(item);
        })
      );

      if (jids.length) {
        await approve(conn, g.id, jids);
        total += jids.length;
      }
    } catch (err) {
      if (koneksiTertutup(err)) {
        s.terbuka = false;
        break;
      }

      const kode = kodeError(err);

      if ([403, 405, 409].includes(kode)) {
        await new Promise(function (resolve) {
          setTimeout(resolve, JEDA);
        });

        continue;
      }

      if (kenaRateLimit(err)) {
        tahan(conn, 'daftar permintaan grup terkena rate limit');
        break;
      }

      laporkanSekali(
        conn,
        'grup:' + g.id + ':' + String(err && err.message),
        'Auto-approve: grup ' + g.id + ' gagal dicek: ' +
          String((err && err.message) || err)
      );
    }

    await new Promise(function (resolve) {
      setTimeout(resolve, JEDA);
    });
  }

  return total;
}

let penyapu = {
  conn: null,
  berkala: null,
  awal: null
};

function setupPenyapu(conn) {
  if (penyapu.conn === conn) return;

  if (penyapu.berkala) clearInterval(penyapu.berkala);
  if (penyapu.awal) clearTimeout(penyapu.awal);

  function jalankan() {
    if (!isAutoApproveActive()) return;
    if (!koneksiTerbuka(conn)) return;

    Promise.resolve(sinkronkan(conn)).catch(function (err) {
      if (koneksiTertutup(err)) {
        keadaan(conn).terbuka = false;
        return;
      }

      laporkanSekali(
        conn,
        'sapuan:' + String(err && err.message),
        'Auto-approve sapuan gagal: ' +
          String((err && err.message) || err)
      );
    });
  }

  penyapu = {
    conn: conn,
    berkala: setInterval(jalankan, SIKLUS),
    awal: setTimeout(jalankan, AWAL)
  };

  if (penyapu.berkala.unref) penyapu.berkala.unref();
  if (penyapu.awal.unref) penyapu.awal.unref();
}

export function attachAutoApproveHandler(conn) {
  if (!conn || !conn.ev || typeof conn.ev.on !== 'function') {
    log.warn('Auto-approve: event emitter tidak tersedia');
    return conn;
  }

  const s = keadaan(conn);

  s.terbuka = Boolean(conn.user && conn.user.id);

  setupPenyapu(conn);

  if (conn.__autoApproveTerpasang) {
    return conn;
  }

  conn.__autoApproveTerpasang = true;

  conn.ev.on('connection.update', function (update) {
    update = update || {};

    if (update.connection === 'open') {
      s.terbuka = true;
      s.dilaporkan.clear();
    } else if (update.connection === 'close') {
      s.terbuka = false;
    }
  });

  conn.ev.on('group.join-request', async function (data) {
    try {
      if (!isAutoApproveActive()) return;
      if (!koneksiTerbuka(conn)) return;

      data = data || {};

      const groupId = groupJid(
        data.id || data.jid || data.chatId
      );

      if (!groupId || dibatalkan(data.action)) return;

      const jids = unik(kandidat(data));

      if (!jids.length) {
        log.warn(
          'Auto-approve: request di grup ' + groupId +
          ' tidak memiliki JID peserta yang dikenali'
        );

        return;
      }

      await approve(conn, groupId, jids);
    } catch (err) {
      if (koneksiTertutup(err)) {
        s.terbuka = false;
        return;
      }

      log.warn(
        'Auto-approve dari event gagal: ' +
          String((err && err.message) || err)
      );
    }
  });

  log.info('Handler auto-approve aktif; sapuan berkala 60 detik');

  return conn;
}

export default {
  isAutoApproveActive: isAutoApproveActive,
  setAutoApprove: setAutoApprove,
  attachAutoApproveHandler: attachAutoApproveHandler,
  sinkronkan: sinkronkan
};