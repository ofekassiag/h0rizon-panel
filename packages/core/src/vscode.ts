import { platform } from './platform';
/**
 * Link into Calagopus's official VS Code extension (`calagopus.calagopus`), exactly as the stock panel builds
 * it (lib/files/files.ts `vscodeConnectUrl` @ release-1.2.9). The extension signs in against `origin` itself;
 * nothing secret is in the link. Opens the server's files (and console), optionally one file.
 */
export function vscodeUrl(serverUuid: string, file?: string, origin = platform().apiBase()): string {
  return (
    `vscode://calagopus.calagopus/open?origin=${encodeURIComponent(origin)}&server=${serverUuid}&console=1` +
    (file ? `&file=${encodeURIComponent(file)}` : '')
  );
}
