export type ServiceStatus =
  | 'healthy'
  | 'degraded'
  | 'unhealthy'
  | 'unreachable'
  | 'unchecked';

export interface ServiceHealth {
  service:    string;
  status:     ServiceStatus;
  latency_ms: number | null;
  error?:     string;
}

export interface DirectCheckHealth {
  status:     ServiceStatus;
  latency_ms: number | null;
  error?:     string;
}

export interface AggregatedHealth {
  timestamp:  string;        // ISO 8601
  poll_cycle: number;        // monotonically increasing per process lifetime
  services: {
    gateway: ServiceHealth;
    client:  ServiceHealth;
    server:  ServiceHealth;
  };
  direct_checks: {
    postgres: DirectCheckHealth;
    storage:  DirectCheckHealth;
  };
}
