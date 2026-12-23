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

CREATE TABLE IF NOT EXISTS payphone_test_orders_v2 (
 id TEXT PRIMARY KEY CHECK (id LIKE 'TEST-%'),
 request_key TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 environment TEXT NOT NULL DEFAULT 'TEST' CHECK (environment = 'TEST'),
 delivery_mode TEXT NOT NULL CHECK (delivery_mode IN ('retiro','envio')),
 lines_json TEXT NOT NULL,
 delivery_city TEXT NOT NULL DEFAULT 'turi',
 merchandise_cents INTEGER NOT NULL CHECK (merchandise_cents > 0),
 shipping_cents INTEGER NOT NULL DEFAULT 0 CHECK (shipping_cents >= 0),
 services_cents INTEGER NOT NULL DEFAULT 0 CHECK (services_cents >= 0),
 quote_approved INTEGER NOT NULL DEFAULT 0 CHECK (quote_approved IN (0,1)),
 total_cents INTEGER NOT NULL CHECK (total_cents > 0 AND total_cents <= 1000000),
 base_cents INTEGER NOT NULL CHECK (base_cents >= 0),
 tax_cents INTEGER NOT NULL CHECK (tax_cents >= 0),
 status TEXT NOT NULL DEFAULT 'REGISTRADO' CHECK (status IN ('REGISTRADO','PAGO_SOLICITADO','PAGO_NO_INICIADO','PAGO_CONFIRMADO','PAGO_CANCELADO')),
 payment_reference TEXT UNIQUE,
 provider_transaction_id INTEGER,
 interrupted_at TEXT,
 CHECK (total_cents = base_cents + tax_cents),
 CHECK (total_cents = merchandise_cents + shipping_cents + services_cents),
 CHECK ((delivery_mode='retiro' AND shipping_cents=0 AND services_cents=0 AND quote_approved=0) OR (delivery_mode='envio' AND quote_approved=1))
);
CREATE INDEX IF NOT EXISTS idx_payphone_test_orders_v2_created ON payphone_test_orders_v2(created_at DESC);
INSERT INTO payphone_test_orders_v2 (id,request_key,created_at,updated_at,environment,delivery_mode,lines_json,delivery_city,merchandise_cents,shipping_cents,services_cents,quote_approved,total_cents,base_cents,tax_cents,status,payment_reference,provider_transaction_id,interrupted_at) SELECT id,request_key,created_at,updated_at,environment,delivery_mode,lines_json,'turi',total_cents,0,0,0,total_cents,base_cents,tax_cents,status,payment_reference,provider_transaction_id,interrupted_at FROM payphone_test_orders WHERE environment='TEST' ON CONFLICT(id) DO NOTHING;
