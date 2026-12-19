import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';
import { evaluateEnvVariable } from '../../server/services/envConfigRegistry.ts';
import type { ConfigValidationState } from '../lib/envConfigUtils.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export interface PostgresConfigurationStatus {
  configured: boolean;
  status: ConfigValidationState;
  missingVars: string[];
  placeholderVars: string[];
  invalidVars: string[];
  reason: string;
}

export function getPostgresConfigurationStatus(
  env: NodeJS.ProcessEnv = process.env
): PostgresConfigurationStatus {
  const sqlHost = evaluateEnvVariable('SQL_HOST', 'sql_host', { env, isSecret: false });
  const sqlUser = evaluateEnvVariable('SQL_USER', 'non_empty_identifier', { env, isSecret: false });
  const sqlDb = evaluateEnvVariable('SQL_DB_NAME', 'non_empty_identifier', { env, isSecret: false });
  const sqlPass = evaluateEnvVariable('SQL_PASSWORD', 'secret_token', { env, minLength: 1 });

  const required = [sqlHost, sqlUser, sqlDb];
  const allVars = [...required, sqlPass];
  const placeholderVars = allVars.filter((v) => v.status === 'PLACEHOLDER_VALUE').map((v) => v.name);
  const invalidVars = allVars.filter((v) => v.status === 'INVALID_CONFIGURATION').map((v) => v.name);
  const missingVars = required.filter((v) => v.status === 'CONFIGURATION_REQUIRED').map((v) => v.name);

  if (invalidVars.length > 0) {
    return {
      configured: false,
      status: 'INVALID_CONFIGURATION',
      missingVars,
      placeholderVars,
      invalidVars,
      reason: `Invalid PostgreSQL configuration in: ${invalidVars.join(', ')}`,
    };
  }
  if (placeholderVars.length > 0) {
    return {
      configured: false,
      status: 'PLACEHOLDER_VALUE',
      missingVars,
      placeholderVars,
      invalidVars,
      reason: `Placeholder value detected in: ${placeholderVars.join(', ')}`,
    };
  }
  if (missingVars.length > 0) {
    return {
      configured: false,
      status: 'CONFIGURATION_REQUIRED',
      missingVars,
      placeholderVars,
      invalidVars,
      reason: `Missing PostgreSQL credentials: ${missingVars.join(', ')}`,
    };
  }

  return {
    configured: true,
    status: 'CONFIGURED',
    missingVars: [],
    placeholderVars: [],
    invalidVars: [],
    reason: 'PostgreSQL / Cloud SQL credentials configured.',
  };
}

export const isPostgresConfigured = (): boolean => {
  return getPostgresConfigurationStatus().configured;
};

export const createPool = () => {
  if (!global._postgresPool) {
    const cfgStatus = getPostgresConfigurationStatus();
    global._postgresPool = new Pool({
      host: cfgStatus.configured ? process.env.SQL_HOST : '127.0.0.1',
      user: cfgStatus.configured ? process.env.SQL_USER : undefined,
      password: cfgStatus.configured ? process.env.SQL_PASSWORD : undefined,
      database: cfgStatus.configured ? process.env.SQL_DB_NAME : undefined,
      max: 10,
      connectionTimeoutMillis: 2000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });

let lastProbeAt = 0;
let lastProbeOk = false;
const PROBE_CACHE_MS = 30_000;

export async function isPostgresReachable(): Promise<boolean> {
  if (!isPostgresConfigured()) {
    return false;
  }
  const now = Date.now();
  if (now - lastProbeAt < PROBE_CACHE_MS) {
    return lastProbeOk;
  }
  try {
    await Promise.race([
      pool.query('SELECT 1'),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('PG_PROBE_TIMEOUT')), 1500)
      ),
    ]);
    lastProbeAt = Date.now();
    lastProbeOk = true;
    return true;
  } catch {
    lastProbeAt = Date.now();
    lastProbeOk = false;
    return false;
  }
}
