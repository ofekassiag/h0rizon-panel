import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseFileOp } from '@/features/servers/socket';
import { OperationsPanel } from './OperationsPanel';

afterEach(() => vi.unstubAllGlobals());

describe('file operations', () => {
  it('parses Wings progress payloads (JSON string in text mode)', () => {
    expect(
      parseFileOp(
        JSON.stringify({
          type: 'decompress',
          path: '/world.zip',
          destination_path: '/',
          bytes_processed: 50,
          bytes_total: 200,
          files_processed: 3,
          start_time: '2026-11-10T00:00:00Z',
        }),
      ),
    ).toEqual({ type: 'decompress', label: 'Extracting /world.zip', done: 50, total: 200, files: 3 });
    expect(
      parseFileOp({ type: 'pull', destination_path: '/plugins/x.jar', bytes_processed: 1, bytes_total: 0 }),
    ).toMatchObject({ label: 'Downloading /plugins/x.jar' });
    expect(parseFileOp('not json')).toBeNull();
  });

  it('renders nothing without a server socket', () => {
    const { container } = render(<OperationsPanel serverId="s1" canCancel />);
    expect(container).toBeEmptyDOMElement();
  });
});
