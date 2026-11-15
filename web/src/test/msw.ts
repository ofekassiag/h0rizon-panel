// MSW server for unit tests. Handlers use the real Calagopus paths from /openapi.json; tests add their own with
// server.use(...). Unhandled requests fail the test, so every API call a page makes is pinned.
import { setupServer } from 'msw/node';

export const server = setupServer();
