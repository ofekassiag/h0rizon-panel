// Minimal Calagopus-shaped fixtures (field names from the live /openapi.json, 1.2.9).
export const settings = {
  app: { name: 'H0rizon', registration_enabled: true, password_login_enabled: true },
  captcha_provider: { type: 'none' },
  webauthn: { enabled: false, allow_discoverable: true },
};

export const user = {
  uuid: 'u-1',
  username: 'steve',
  email: 'steve@example.com',
  name_first: 'Steve',
  name_last: null,
  admin: false,
  require_two_factor: false,
  two_factor_satisfied: true,
  require_email_verification: false,
  email_verified: true,
  role: null,
};

export function server(o: Partial<Record<string, unknown>> = {}) {
  return {
    uuid: 'a4ed0a21-0000-0000-0000-000000000000',
    uuid_short: 'a4ed0a21',
    name: 'survival-smp',
    status: null,
    is_owner: true,
    is_suspended: false,
    is_transferring: false,
    permissions: ['*'],
    node_uuid: 'n-1',
    node_name: 'node1',
    egg: { name: 'Paper' },
    allocation: { ip: '1.2.3.4', ip_alias: 'play.example.com', port: 25565 },
    limits: { cpu: 200, memory: 4096, swap: 0, disk: 10240 },
    ...o,
  };
}

export const resources = (state: string) => ({
  resources: {
    state,
    cpu_absolute: 37.5,
    memory_bytes: 1024 ** 3,
    memory_limit_bytes: 4 * 1024 ** 3,
    disk_bytes: 2 * 1024 ** 3,
    trash_bytes: 0,
    network: { rx_bytes: 0, rx_packets: 0, tx_bytes: 0, tx_packets: 0 },
    uptime: 1000,
  },
});
