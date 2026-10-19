#!/usr/bin/env node
/**
 * Coinbase Exchange — Balance & Address Check Bot (single file)
 *
 * Requires Node.js 18+ (native fetch).
 * Credentials: API key, secret, and passphrase from Coinbase Exchange.
 *
 * Usage:
 *   node coinbase-bot.js balance
 *   node coinbase-bot.js address BTC
 *   node coinbase-bot.js address BTC --network ethereum
 *   node coinbase-bot.js check
 *   node coinbase-bot.js addressbook
 *   node coinbase-bot.js verify <address>
 *   node coinbase-bot.js watch [seconds]
 */

'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const BASE_URL = process.env.COINBASE_API_URL || 'https://api.exchange.coinbase.com';
const ENV_PATH = path.join(__dirname, '.env');

// ---------------------------------------------------------------------------
// .env loader (no external deps)
// ---------------------------------------------------------------------------
function loadEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnv(ENV_PATH);

const API_KEY = process.env.COINBASE_API_KEY || '0dbbeef6-26ea-4c15-a6d3-065f362a4c5c';
const API_SECRET = process.env.COINBASE_API_SECRET || '9a923660-bccb-42bb-9995-63872797f29a';
const API_PASSPHRASE = process.env.COINBASE_API_PASSPHRASE || '';

// ---------------------------------------------------------------------------
// Auth + HTTP
// ---------------------------------------------------------------------------
function signRequest(timestamp, method, requestPath, body = '') {
  const message = `${timestamp}${method.toUpperCase()}${requestPath}${body}`;
  const key = Buffer.from(API_SECRET, 'base64');
  return crypto.createHmac('sha256', key).update(message).digest('base64');
}

async function request(method, requestPath, bodyObj = null) {
  if (!API_KEY || !API_SECRET || !API_PASSPHRASE) {
    throw new Error(
      'Missing credentials. Set COINBASE_API_KEY, COINBASE_API_SECRET, and COINBASE_API_PASSPHRASE in .env'
    );
  }

  const body = bodyObj ? JSON.stringify(bodyObj) : '';
  const timestamp = (Date.now() / 1000).toString();
  const signature = signRequest(timestamp, method, requestPath, body);

  const headers = {
    'CB-ACCESS-KEY': API_KEY,
    'CB-ACCESS-SIGN': signature,
    'CB-ACCESS-TIMESTAMP': timestamp,
    'CB-ACCESS-PASSPHRASE': API_PASSPHRASE,
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'User-Agent': 'coinbase-balance-address-bot/1.0',
  };

  const res = await fetch(`${BASE_URL}${requestPath}`, {
    method: method.toUpperCase(),
    headers,
    body: body || undefined,
  });

  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const msg =
      (data && data.message) ||
      (typeof data === 'string' ? data : JSON.stringify(data)) ||
      res.statusText;
    throw new Error(`HTTP ${res.status}: ${msg}`);
  }

  return data;
}

// ---------------------------------------------------------------------------
// API helpers
// ---------------------------------------------------------------------------
async function getAccounts() {
  return request('GET', '/accounts');
}

async function getCoinbaseAccounts() {
  return request('GET', '/coinbase-accounts');
}

async function getAddressBook() {
  return request('GET', '/address-book');
}

async function generateDepositAddress(accountId, network) {
  const body = {};
  if (network) body.network = network;
  return request('POST', `/coinbase-accounts/${accountId}/addresses`, body);
}

// ---------------------------------------------------------------------------
// Display helpers
// ---------------------------------------------------------------------------
function fmt(n, decimals = 8) {
  const num = Number(n);
  if (!Number.isFinite(num)) return String(n);
  if (Math.abs(num) >= 1) return num.toLocaleString('en-US', { maximumFractionDigits: decimals });
  return num.toFixed(decimals).replace(/\.?0+$/, '') || '0';
}

function printBalances(accounts, { showZero = false } = {}) {
  const rows = (accounts || [])
    .map((a) => ({
      currency: a.currency,
      balance: Number(a.balance || 0),
      available: Number(a.available || 0),
      hold: Number(a.hold || 0),
      id: a.id,
      trading_enabled: a.trading_enabled,
    }))
    .filter((a) => showZero || a.balance > 0)
    .sort((a, b) => a.currency.localeCompare(b.currency));

  console.log('\n=== Exchange Balances ===');
  console.log(`Time: ${new Date().toISOString()}`);
  console.log(`Accounts with balance: ${rows.length}\n`);

  if (!rows.length) {
    console.log('(no non-zero balances)');
    return rows;
  }

  const curW = Math.max(8, ...rows.map((r) => r.currency.length));
  console.log(
    `${'CURRENCY'.padEnd(curW)}  ${'BALANCE'.padStart(18)}  ${'AVAILABLE'.padStart(18)}  ${'HOLD'.padStart(18)}`
  );
  console.log('-'.repeat(curW + 60));
  for (const r of rows) {
    console.log(
      `${r.currency.padEnd(curW)}  ${fmt(r.balance).padStart(18)}  ${fmt(r.available).padStart(18)}  ${fmt(r.hold).padStart(18)}`
    );
  }
  return rows;
}

function printCoinbaseWallets(wallets, { showZero = false } = {}) {
  const rows = (wallets || [])
    .map((w) => ({
      name: w.name || w.currency,
      currency: w.currency,
      balance: Number(w.balance || 0),
      available: Number(w.available_on_consumer || w.available || 0),
      id: w.id,
      type: w.type,
      active: w.active,
    }))
    .filter((w) => showZero || w.balance > 0)
    .sort((a, b) => a.currency.localeCompare(b.currency));

  console.log('\n=== Coinbase Wallets (for deposits) ===');
  if (!rows.length) {
    console.log('(no non-zero wallet balances)');
    return rows;
  }

  const curW = Math.max(8, ...rows.map((r) => r.currency.length));
  console.log(
    `${'CURRENCY'.padEnd(curW)}  ${'BALANCE'.padStart(18)}  ${'NAME'.padEnd(24)}  ID`
  );
  console.log('-'.repeat(curW + 70));
  for (const r of rows) {
    console.log(
      `${r.currency.padEnd(curW)}  ${fmt(r.balance).padStart(18)}  ${String(r.name).slice(0, 24).padEnd(24)}  ${r.id}`
    );
  }
  return rows;
}

function printAddressResult(currency, result) {
  console.log(`\n=== Deposit Address: ${currency.toUpperCase()} ===`);
  if (!result) {
    console.log('No address returned.');
    return;
  }
  console.log(`Address     : ${result.address || '(none)'}`);
  if (result.destination_tag || result.address_info?.destination_tag) {
    console.log(
      `Dest. tag   : ${result.destination_tag || result.address_info.destination_tag}`
    );
  }
  if (result.network || result.address_info?.network) {
    console.log(`Network     : ${result.network || result.address_info.network}`);
  }
  if (result.exchange_deposit_address !== undefined) {
    console.log(`Exchange addr: ${result.exchange_deposit_address}`);
  }
  if (result.deposit_uri) console.log(`Deposit URI : ${result.deposit_uri}`);
  if (result.id) console.log(`Address ID  : ${result.id}`);
}

function printAddressBook(entries) {
  console.log('\n=== Address Book ===');
  const list = entries || [];
  if (!list.length) {
    console.log('(empty)');
    return;
  }
  for (const e of list) {
    console.log(
      `- [${e.currency || '?'}] ${e.address}${e.label ? `  (${e.label})` : ''}${
        e.network ? `  network=${e.network}` : ''
      }`
    );
  }
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------
async function cmdBalance(args) {
  const showZero = args.includes('--all') || args.includes('-a');
  const accounts = await getAccounts();
  printBalances(accounts, { showZero });
}

async function cmdAddress(args) {
  const currency = (args.find((a) => !a.startsWith('-')) || '').toUpperCase();
  if (!currency) {
    throw new Error('Usage: node coinbase-bot.js address <CURRENCY> [--network <network>]');
  }

  const netIdx = args.findIndex((a) => a === '--network' || a === '-n');
  const network = netIdx >= 0 ? args[netIdx + 1] : undefined;

  const wallets = await getCoinbaseAccounts();
  const match = (wallets || []).find(
    (w) => String(w.currency).toUpperCase() === currency
  );

  if (!match) {
    const available = [...new Set((wallets || []).map((w) => w.currency))].sort().join(', ');
    throw new Error(
      `No Coinbase wallet found for ${currency}. Available currencies: ${available || '(none)'}`
    );
  }

  console.log(`Using wallet: ${match.name || match.currency} (${match.id})`);
  const result = await generateDepositAddress(match.id, network);
  printAddressResult(currency, result);
}

async function cmdCheck(args) {
  const showZero = args.includes('--all') || args.includes('-a');
  const [accounts, wallets] = await Promise.all([getAccounts(), getCoinbaseAccounts()]);
  printBalances(accounts, { showZero });
  printCoinbaseWallets(wallets, { showZero });
}

async function cmdAddressBook() {
  const book = await getAddressBook();
  // Response may be { addresses: [...] } or a raw array depending on API version
  const entries = Array.isArray(book) ? book : book?.addresses || book?.data || [];
  printAddressBook(entries);
}

async function cmdVerify(args) {
  const address = args.find((a) => !a.startsWith('-'));
  if (!address) {
    throw new Error('Usage: node coinbase-bot.js verify <address>');
  }

  const book = await getAddressBook();
  const entries = Array.isArray(book) ? book : book?.addresses || book?.data || [];
  const hits = entries.filter(
    (e) => String(e.address).toLowerCase() === address.toLowerCase()
  );

  console.log(`\n=== Verify Address ===`);
  console.log(`Query : ${address}`);
  if (!hits.length) {
    console.log('Result: NOT FOUND in address book');
    return;
  }
  console.log(`Result: FOUND (${hits.length} match${hits.length > 1 ? 'es' : ''})`);
  for (const e of hits) {
    console.log(
      `  currency=${e.currency || '?'}  label=${e.label || '-'}  network=${e.network || '-'}`
    );
  }
}

async function cmdWatch(args) {
  const seconds = Math.max(5, Number(args[0]) || 30);
  console.log(`Watching balances every ${seconds}s (Ctrl+C to stop)...`);
  const tick = async () => {
    try {
      const accounts = await getAccounts();
      printBalances(accounts);
    } catch (err) {
      console.error(`[${new Date().toISOString()}] Error: ${err.message}`);
    }
  };
  await tick();
  setInterval(tick, seconds * 1000);
}

function printHelp() {
  console.log(`
Coinbase Exchange — Balance & Address Check Bot

Setup:
  1. Copy .env.example to .env
  2. Fill in COINBASE_API_KEY, COINBASE_API_SECRET, COINBASE_API_PASSPHRASE
  3. Use a key with at least "View" permission (Transfer needed to generate deposit addresses)

Commands:
  balance [--all]              Show exchange balances (non-zero by default)
  address <CURRENCY> [-n NET]  Generate / fetch deposit address (e.g. BTC, ETH)
  check [--all]                Show exchange balances + Coinbase wallets
  addressbook                  List saved withdrawal address book
  verify <address>             Check if an address is in the address book
  watch [seconds]              Poll balances (default 30s)

Examples:
  node coinbase-bot.js balance
  node coinbase-bot.js balance --all
  node coinbase-bot.js address BTC
  node coinbase-bot.js address USDC --network ethereum
  node coinbase-bot.js check
  node coinbase-bot.js verify 0xYourAddress
  node coinbase-bot.js watch 60
`);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  if (!cmd || cmd === 'help' || cmd === '-h' || cmd === '--help') {
    printHelp();
    return;
  }

  switch (cmd) {
    case 'balance':
    case 'balances':
      await cmdBalance(args);
      break;
    case 'address':
    case 'addr':
    case 'deposit':
      await cmdAddress(args);
      break;
    case 'check':
      await cmdCheck(args);
      break;
    case 'addressbook':
    case 'book':
      await cmdAddressBook();
      break;
    case 'verify':
      await cmdVerify(args);
      break;
    case 'watch':
      await cmdWatch(args);
      break;
    default:
      console.error(`Unknown command: ${cmd}`);
      printHelp();
      process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(`\nError: ${err.message}`);
  process.exitCode = 1;
});
