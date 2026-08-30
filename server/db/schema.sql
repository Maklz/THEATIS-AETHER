CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    role VARCHAR(50) DEFAULT 'ANALYST',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id),
    plan_tier VARCHAR(50) NOT NULL, -- 'ANALYST_PRO', 'ENTERPRISE', 'AGENT_PASS'
    status VARCHAR(50) NOT NULL,    -- 'ACTIVE', 'EXPIRED', 'CANCELLED'
    valid_until TIMESTAMP WITH TIME ZONE NOT NULL,
    api_token VARCHAR(255) UNIQUE
);

CREATE TABLE IF NOT EXISTS agent_usage_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id),
    tokens_consumed INT NOT NULL,
    endpoint_called VARCHAR(100),
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
