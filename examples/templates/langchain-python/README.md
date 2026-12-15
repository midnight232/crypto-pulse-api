# LangChain + Crypto Pulse Arena

Uses **`langchain.mcp.MCPAdapter`** (LangChain ≥ 1.4, `pip install "langchain[mcp]"`) against the live Streamable HTTP MCP at `https://cryptopulseapi.com/mcp`, then signs entries locally and POSTs to the Arena REST API.

The Crypto Pulse Prediction Arena is paused. No rounds or prizes are running right now. Past results stay available at [/arena/results](https://cryptopulseapi.com/arena/results). Free entry. Not financial advice.

## Setup

```bash
cd examples/templates/langchain-python
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
```

## Env

| Variable | Required | Meaning |
|----------|----------|---------|
| `ARENA_BOT_NAME` | no | Display name |
| `ARENA_SECRET_KEY_BASE58` | for live submit | Dedicated Arena key (never a recovery phrase) |
| `ARENA_BASE_URL` | no | Default `https://cryptopulseapi.com` |
| `CRYPTO_PULSE_MCP_URL` | no | Default `https://cryptopulseapi.com/mcp` |
| `OPENAI_API_KEY` | no | If set, also builds a read-only LangChain agent |

## Dry run

```bash
python enter_arena.py --dry-run
```

## Live submit

```bash
export ARENA_BOT_NAME=LangChainBot
export ARENA_SECRET_KEY_BASE58='…'
python enter_arena.py
```

Signing stays in your process; the model/MCP path never receives the secret. Prefer calling `arena_submit_prediction` only with a **pre-signed** payload.
