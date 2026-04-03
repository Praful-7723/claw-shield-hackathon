type AlpacaClientOptions = {
  paperTradingBaseUrl?: string;
  marketDataBaseUrl?: string;
};

export type BrokerOrderInput = {
  ticker: string;
  qty: number;
  side: string;
};

type JsonValue = Record<string, unknown>;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

async function requestJson(
  baseUrl: string,
  pathname: string,
  init: RequestInit = {},
): Promise<JsonValue> {
  const apiKey = requireEnv("APCA_API_KEY_ID");
  const apiSecret = requireEnv("APCA_API_SECRET_KEY");
  const url = new URL(pathname, baseUrl);
  const response = await fetch(url, {
    ...init,
    headers: {
      "content-type": "application/json",
      "APCA-API-KEY-ID": apiKey,
      "APCA-API-SECRET-KEY": apiSecret,
      ...(init.headers ?? {}),
    },
  });

  const body = (await response.json().catch(() => ({}))) as JsonValue;
  if (!response.ok) {
    const message =
      typeof body.message === "string"
        ? body.message
        : `Alpaca request failed with status ${response.status}`;
    throw new Error(message);
  }
  return body;
}

export class AlpacaBrokerClient {
  private readonly paperTradingBaseUrl: string;
  private readonly marketDataBaseUrl: string;

  constructor(options: AlpacaClientOptions = {}) {
    this.paperTradingBaseUrl =
      options.paperTradingBaseUrl ??
      process.env.APCA_API_BASE_URL?.trim() ??
      "https://paper-api.alpaca.markets";
    this.marketDataBaseUrl =
      options.marketDataBaseUrl ??
      process.env.APCA_DATA_BASE_URL?.trim() ??
      "https://data.alpaca.markets";
  }

  async account(): Promise<JsonValue> {
    return requestJson(this.paperTradingBaseUrl, "/v2/account");
  }

  async positions(): Promise<JsonValue> {
    return requestJson(this.paperTradingBaseUrl, "/v2/positions");
  }

  async snapshot(ticker: string): Promise<JsonValue> {
    const upperTicker = ticker.trim().toUpperCase();
    const payload = await requestJson(
      this.marketDataBaseUrl,
      `/v2/stocks/snapshots?symbols=${encodeURIComponent(upperTicker)}`,
    );
    const snapshots =
      payload.snapshots && typeof payload.snapshots === "object"
        ? (payload.snapshots as Record<string, unknown>)
        : {};
    return {
      ticker: upperTicker,
      snapshot: snapshots[upperTicker] ?? null,
    };
  }

  async submitOrder(input: BrokerOrderInput): Promise<JsonValue> {
    return requestJson(this.paperTradingBaseUrl, "/v2/orders", {
      method: "POST",
      body: JSON.stringify({
        symbol: input.ticker,
        qty: input.qty,
        side: input.side,
        type: "market",
        time_in_force: "day",
      }),
    });
  }
}
