import { createServer } from 'node:http';

import {
  printBanner,
  printStatus,
  printSection
} from './tampilan/banner.js';

import {
  loadAllPlugins,
  watchPlugins,
  pluginStore,
  getCommandEntries
} from './core/pemuat-plugin.js';

import { startConnection } from './core/connection.js';
import { attachMessageRouter } from './core/router-pesan.js';
import { attachAnticallHandler } from './core/anticall-handler.js';
import { attachWelcomeHandler } from './core/welcome-handler.js';
import { attachAutoApproveHandler } from './core/auto-approve.js';
import { attachPengawasGrupHandler } from './core/pengawas-grup.js';
import { attachModerasiGrupHandler } from './core/moderasi-grup.js'; // ← BARU
import { startMarketAlertPoller, stopMarketAlertPoller } from './core/market-alerts.js'; // ← BARU
import { startDailyMarketReport, stopDailyMarketReport } from './core/market-report.js';
import { startHariBesarScheduler, stopHariBesarScheduler } from './core/haribesar.js';
import { startJadwalKuliahScheduler, stopJadwalKuliahScheduler } from './core/jadwal-kuliah.js';
import { attachPdfQueueHandler } from './lib/pdf-queue.js'; // ← BARU

import { ensurePlayDependencies } from './scripts/ensure-play-deps.js';
import { startChessServer } from './server/chess-server.js';
import { handleNusantara } from './server/nusantara.js';

import 'dotenv/config';

// Gateway dashboard & Cloudflare tunnel OPSIONAL — file server/gateway.js dan
// server/tunnel.js tidak ikut di repo publik, jadi import-nya dinamis.
let handleGateway = null;
let startTunnel = null;
let stopTunnel = null;
let statusTunnel = null;

try {
  ({ handleGateway } = await import('./server/gateway.js'));
} catch {
  console.warn('[Gateway] server/gateway.js tidak ditemukan — dashboard dinonaktifkan.');
}

try {
  ({ startTunnel, stopTunnel, statusTunnel } = await import('./server/tunnel.js'));
} catch {
  // tunnel opsional — bot tetap jalan tanpa Cloudflare tunnel
}

// ======================================================
// GLOBAL DATABASE
// ======================================================

if (!global.db) {
  global.db = {
    data: {},
    chain: null
  };
}

// ======================================================
// KONFIGURASI
// ======================================================

const GATEWAY_PORT = Number(process.env.GATEWAY_PORT || 15549);
const GATEWAY_HOST = process.env.GATEWAY_HOST || '0.0.0.0';

// Rescan plugin setiap 3 jam.
const PLUGIN_RESCAN_INTERVAL = 3 * 60 * 60 * 1000;

// ======================================================
// GATEWAY SERVER
// ======================================================

let gatewayServer = null;
let gatewayStarting = false;

function startGatewayServer(sharedServer = null) {
  const sharedAddress = sharedServer?.address?.();

  if (
    sharedServer?.listening &&
    sharedAddress &&
    typeof sharedAddress === 'object' &&
    sharedAddress.port === GATEWAY_PORT
  ) {
    console.log(
      `[Gateway] Menggunakan HTTP server bersama pada port ${GATEWAY_PORT}.`
    );
    return sharedServer;
  }

  if (gatewayServer?.listening) {
    console.log('[Gateway] Server sudah berjalan.');
    return gatewayServer;
  }

  if (gatewayStarting) {
    console.log('[Gateway] Server sedang memulai.');
    return null;
  }

  gatewayStarting = true;

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(
        req.url || '/',
        `http://${req.headers.host || 'localhost'}`
      );

      const jalurNusantara =
        url.pathname.startsWith('/kategori/') ||
        url.pathname.startsWith('/api/nusantara/');

      if (
        url.pathname === '/gateway' ||
        url.pathname === '/api/gateway' ||
        url.pathname === '/api/cek-resi' ||
        url.pathname === '/google-drive/callback' ||
        jalurNusantara
      ) {
        // Track Data Indonesia tetap jalan walau gateway.js tidak ada
        if (jalurNusantara) {
          await handleNusantara(req, res, url);
        } else if (handleGateway) {
          await handleGateway(req, res, url);
        } else {
          res.writeHead(404, {
            'Content-Type': 'text/plain; charset=utf-8'
          });
          res.end('Not Found');
        }
        return;
      }

      if (url.pathname === '/health') {
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store'
        });

        res.end(JSON.stringify({
          ok: true,
          service: 'Omni Zenith Gateway',
          status: 'online'
        }));

        return;
      }

      res.writeHead(404, {
        'Content-Type': 'text/plain; charset=utf-8'
      });

      res.end('Not Found');
    } catch (error) {
      console.error('[Gateway] Request gagal:', error);

      if (!res.headersSent) {
        res.writeHead(500, {
          'Content-Type': 'application/json; charset=utf-8'
        });
      }

      if (!res.writableEnded) {
        res.end(JSON.stringify({
          ok: false,
          error: 'Internal Server Error'
        }));
      }
    }
  });

  server.on('error', (error) => {
    gatewayStarting = false;

    if (error.code === 'EADDRINUSE') {
      console.error(
        `[Gateway] Port ${GATEWAY_PORT} sudah digunakan. ` +
        'Periksa konfigurasi port hosting.'
      );
      return;
    }

    console.error('[Gateway] Server error:', error);
  });

  server.listen(GATEWAY_PORT, GATEWAY_HOST, () => {
    gatewayServer = server;
    gatewayStarting = false;

    console.log(
      `[Gateway] Server berjalan di http://${GATEWAY_HOST}:${GATEWAY_PORT}`
    );

    console.log(
      `[Gateway] Dashboard: http://localhost:${GATEWAY_PORT}/gateway`
    );

    console.log(
      `[Gateway] Health check: http://localhost:${GATEWAY_PORT}/health`
    );
  });

  return server;
}

// ======================================================
// PLUGIN RESCAN
// ======================================================

let rescanTimer = null;
let isRescanning = false;

async function rescanPlugins() {
  if (isRescanning) {
    console.log('[Plugin] Rescan dilewati: proses sebelumnya belum selesai.');
    return;
  }

  isRescanning = true;

  try {
    await loadAllPlugins();

    const commands = getCommandEntries();

    console.log(
      `[Plugin] Rescan selesai: ${commands.length} command, ` +
      `${pluginStore.size} plugin.`
    );
  } catch (error) {
    console.error('[Plugin] Rescan gagal:', error);
  } finally {
    isRescanning = false;
  }
}

function startPluginRescan() {
  if (rescanTimer) {
    console.log('[Plugin] Timer rescan sudah aktif.');
    return;
  }

  rescanTimer = setInterval(() => {
    void rescanPlugins();
  }, PLUGIN_RESCAN_INTERVAL);

  rescanTimer.unref?.();

  console.log('[Plugin] Rescan berkala diatur setiap 3 jam.');
}

// ======================================================
// WHATSAPP HANDLERS
// ======================================================

function setupWhatsAppHandlers(sock) {
  if (!sock) {
    console.error('[WhatsApp] Socket tidak tersedia.');
    return;
  }

  try {
    attachMessageRouter(sock);

    printStatus(
      'OK',
      'Message router aktif — bot siap menerima perintah.'
    );
  } catch (error) {
    console.error('[WhatsApp] Message router gagal:', error);
  }

  try {
    attachAnticallHandler(sock);
  } catch (error) {
    console.error('[WhatsApp] Anticall handler gagal:', error);
  }

  try {
    attachWelcomeHandler(sock);
  } catch (error) {
    console.error('[WhatsApp] Welcome handler gagal:', error);
  }

  try {
    attachAutoApproveHandler(sock);

    printStatus(
      'OK',
      'Auto-approve handler berhasil dipasang.'
    );
  } catch (error) {
    console.error('[WhatsApp] Auto-approve gagal:', error);
  }

  try {
    attachPengawasGrupHandler(sock);
  } catch (error) {
    console.error('[WhatsApp] Pengawas grup gagal:', error);
  }

  // ← BARU: moderasi grup (anticaps/slowmode/mute di-enforce di sini)
  try {
    attachModerasiGrupHandler(sock);
  } catch (error) {
    console.error('[WhatsApp] Moderasi grup gagal:', error);
  }

  // ← BARU: poller pricealert/targetalert (tiap 2 menit)
  try {
    startMarketAlertPoller(sock);
  } catch (error) {
    console.error('[WhatsApp] Poller market alert gagal:', error);
  }

  try {
    startDailyMarketReport(sock);
  } catch (error) {
    console.error('[WhatsApp] Briefing market harian gagal dimulai:', error);
  }

  try {
    startHariBesarScheduler(sock);
  } catch (error) {
    console.error('[WhatsApp] Pengingat hari besar gagal dimulai:', error);
  }

  try {
    startJadwalKuliahScheduler(sock);
  } catch (error) {
    console.error('[WhatsApp] Pengingat jadwal kuliah gagal dimulai:', error);
  }

  // ← BARU: antrian PDF per chat (buat pdfmerge)
  try {
    attachPdfQueueHandler(sock);
  } catch (error) {
    console.error('[WhatsApp] PDF queue gagal:', error);
  }
}

// ======================================================
// CLOUDFLARE TUNNEL
// ======================================================

function setupTunnel() {
  if (!startTunnel) return;
  try {
    const status = startTunnel();

    if (status.disetel) {
      printStatus(
        'OK',
        `Cloudflare Tunnel dimulai: ${status.host} (${status.state}).`
      );
    } else {
      console.warn(
        '[Tunnel] CLOUDFLARED_TUNNEL_TOKEN belum diatur. ' +
        'Tunnel tidak dimulai.'
      );
    }
  } catch (error) {
    console.error('[Tunnel] Gagal memulai supervisor:', error);
  }
}

// ======================================================
// BOOTSTRAP
// ======================================================

async function bootstrap() {
  try {
    let chessServer = null;

    printBanner();

    printSection('Persiapan sistem');

    await ensurePlayDependencies();

    // Jalankan server catur yang sudah ada.
    try {
      chessServer = await startChessServer();
    } catch (error) {
      console.error('[Chess] Server gagal dijalankan:', error);
    }

    printSection('Memuat plugin');

    await loadAllPlugins();

    const commands = getCommandEntries();

    printStatus(
      'OK',
      `${pluginStore.size} plugin aktif.`
    );

    printStatus(
      'OK',
      `${commands.length} command terdaftar.`
    );

    // Pantau perubahan file plugin.
    // Perubahan file tetap dapat ditangani watcher.
    try {
      watchPlugins();
      printStatus('OK', 'Plugin watcher aktif.');
    } catch (error) {
      console.error('[Plugin] Watcher gagal:', error);
    }

    // Rescan berkala setiap 3 jam.
    startPluginRescan();

    // Jalankan gateway.
    startGatewayServer(chessServer);

    // Mulai tunnel Cloudflare dan aktifkan reconnect supervisor.
    setupTunnel();

    printSection('Menghubungkan WhatsApp');

    await startConnection({
      onReady: (sock) => {
        setupWhatsAppHandlers(sock);
      }
    });
  } catch (error) {
    console.error('[Bootstrap] Gagal menjalankan bot:', error);
    process.exitCode = 1;
  }
}

// ======================================================
// GRACEFUL SHUTDOWN
// ======================================================

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;

  shuttingDown = true;

  console.log(
    `\n[System] Menerima ${signal}, mematikan layanan...`
  );

  if (rescanTimer) {
    clearInterval(rescanTimer);
    rescanTimer = null;
  }

  // ← BARU: matiin poller alert
  try {
    stopMarketAlertPoller();
  } catch (error) {
    console.error('[Market] Gagal menghentikan poller alert:', error);
  }

  try {
    stopDailyMarketReport();
  } catch (error) {
    console.error('[Market] Gagal menghentikan briefing harian:', error);
  }

  try {
    stopHariBesarScheduler();
  } catch (error) {
    console.error('[Hari Besar] Gagal menghentikan penjadwal:', error);
  }

  try {
    stopJadwalKuliahScheduler();
  } catch (error) {
    console.error('[Jadwal Kuliah] Gagal menghentikan penjadwal:', error);
  }

  try {
    stopTunnel?.();
    console.log('[Tunnel] Supervisor dihentikan.');
  } catch (error) {
    console.error('[Tunnel] Gagal menghentikan supervisor:', error);
  }

  if (gatewayServer?.listening) {
    await new Promise((resolve) => {
      gatewayServer.close(resolve);
    });

    gatewayServer = null;
  }

  console.log('[System] Proses shutdown selesai.');
  process.exit(0);
}

process.once('SIGINT', () => {
  void shutdown('SIGINT');
});

process.once('SIGTERM', () => {
  void shutdown('SIGTERM');
});

// ======================================================
// START
// ======================================================

void bootstrap();