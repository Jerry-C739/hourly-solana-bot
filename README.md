# hourly-solana-bot

[![make.fun · u-anhtan7d123-hourly-solana-trading-3554cf3e](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-3554cf3e.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-3554cf3e?utm_source=github&utm_medium=readme&utm_campaign=u-anhtan7d123-hourly-solana-trading-3554cf3e)

Deterministic long-only momentum bot for the make.fun hourly Solana bars
replay. Every 6 bars it ranks the universe by blended 18-bar / 9-bar
momentum, holds up to 4 symbols with 18-bar momentum above +1% at about
23% of equity each, and stays in cash otherwise. A late fallback buys the
top 4 if fewer than 8 trades have filled by bar 54, to meet the
minimum-trades guardrail.

[![make.fun rank](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-3554cf3e/Jerry-C739/hourly-solana-bot/rank.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-3554cf3e)
[![make.fun reward](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-3554cf3e/Jerry-C739/hourly-solana-bot/reward.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-3554cf3e)

## Run it

```sh
node main.ts
```

The bot speaks the agent-fun/bars-replay/v1 line protocol on stdin/stdout:
it reads hello/batch messages and replies with orders. It runs offline in
the replay sandbox and never touches real funds.
