CREATE TABLE IF NOT EXISTS payphone_test_orders (
 id TEXT PRIMARY KEY CHECK (id LIKE 'TEST-%'),
 request_key TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 environment TEXT NOT NULL DEFAULT 'TEST' CHECK (environment = 'TEST'),
 delivery_mode TEXT NOT NULL CHECK (delivery_mode = 'retiro'),
 lines_json TEXT NOT NULL,
 total_cents INTEGER NOT NULL CHECK (total_cents > 0 AND total_cents <= 1000000),
 base_cents INTEGER NOT NULL CHECK (base_cents >= 0),
 tax_cents INTEGER NOT NULL CHECK (tax_cents >= 0),
 status TEXT NOT NULL DEFAULT 'REGISTRADO' CHECK (status IN ('REGISTRADO','PAGO_SOLICITADO','PAGO_NO_INICIADO','PAGO_CONFIRMADO','PAGO_CANCELADO')),
 payment_reference TEXT UNIQUE,
 provider_transaction_id INTEGER,
 interrupted_at TEXT,
 CHECK (total_cents = base_cents + tax_cents)
);
CREATE INDEX IF NOT EXISTS idx_payphone_test_orders_created ON payphone_test_orders(created_at DESC);
