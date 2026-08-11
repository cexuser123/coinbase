# Coinbase Balance & Address Check Bot

Single-file Node.js bot for **Coinbase Exchange** that checks account balances and crypto deposit addresses using your API key, secret, and passphrase.

Requires **Node.js 18+** (uses built-in `fetch`). No npm packages required.

## Features

- View exchange balances (total / available / hold)
- List Coinbase wallets used for deposits
- Generate / fetch a deposit address for a currency
- List the withdrawal address book
- Verify whether an address exists in the address book
- Optional balance watch loop

## Setup

1. Create an API key on [Coinbase Exchange → API](https://exchange.coinbase.com/profile/api)
   - Remember the **API Key**, **Secret**, and **Passphrase**
   - Permissions:
     - **View** — required for balances and address book
     - **Transfer** — required to generate deposit addresses

2. Copy the example env file and fill in your credentials:

```bash
copy .env.example .env
```

Edit `.env`:

```env
COINBASE_API_KEY=your_api_key
COINBASE_API_SECRET=your_api_secret
COINBASE_API_PASSPHRASE=your_passphrase
```

3. Run the bot (no install step):

```bash
node coinbase-bot.js help
```

## Commands

| Command | Description |
|--------|-------------|
| `balance [--all]` | Show exchange balances (non-zero by default; `--all` includes zeros) |
| `address <CURRENCY> [--network <net>]` | Generate / fetch deposit address |
| `check [--all]` | Balances + Coinbase wallets |
| `addressbook` | List saved withdrawal addresses |
| `verify <address>` | Check if an address is in the address book |
| `watch [seconds]` | Poll balances (default every 30 seconds) |

### Examples

```bash
# Balances
node coinbase-bot.js balance
node coinbase-bot.js balance --all

# Deposit address
node coinbase-bot.js address BTC
node coinbase-bot.js address ETH
node coinbase-bot.js address USDC --network ethereum

# Full check
node coinbase-bot.js check

# Address book
node coinbase-bot.js addressbook
node coinbase-bot.js verify 0xYourWalletAddress

# Watch every 60 seconds
node coinbase-bot.js watch 60
```

## Environment variables

| Variable | Required | Description |
|----------|----------|-------------|
| `COINBASE_API_KEY` | Yes | Exchange API key |
| `COINBASE_API_SECRET` | Yes | Base64-encoded API secret |
| `COINBASE_API_PASSPHRASE` | Yes | Passphrase you set when creating the key |
| `COINBASE_API_URL` | No | Defaults to `https://api.exchange.coinbase.com` |

Sandbox (if you have sandbox keys):

```env
COINBASE_API_URL=https://api-public.sandbox.exchange.coinbase.com
```

## Security

- Never commit `.env` or share your secret / passphrase
- Prefer a **View-only** key if you only need balances
- Restrict API key IP allowlists in Coinbase when possible
- This bot only reads balances / address book and generates deposit addresses — it does not place trades or withdraw funds by itself

## Files

```
coinbase/
├── coinbase-bot.js   # Single-file bot
├── .env.example      # Credential template
├── .env              # Your secrets (create locally, do not commit)
├── .gitignore
└── README.md
```

## Troubleshooting

| Error | Likely cause |
|-------|----------------|
| `Missing credentials` | `.env` not created or variables empty |
| `HTTP 401` | Wrong key / secret / passphrase, or clock skew |
| `HTTP 403` | API key missing View or Transfer permission |
| `No Coinbase wallet found for X` | That currency has no linked Coinbase wallet on the account |

If signatures fail often, sync your system clock — Coinbase rejects requests with a bad timestamp.
