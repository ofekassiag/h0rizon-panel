import { EditorView } from '@codemirror/view';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DialogHost } from '@/components/ui/Dialog';
import { derivedKey } from './api';
import { hashText, readDraft, writeDraft } from './drafts';
import FileEditor from './FileEditor';

// jsdom lacks layout APIs CodeMirror probes
if (!document.createRange().getClientRects) {
  Range.prototype.getClientRects = () =>
    ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
}

const TEXT = 'motd=Hello\nmax-players=20\n';

function mockFetch(disk: () => string = () => TEXT) {
  const writes: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request) => {
      const u = new URL(input.url);
      if (u.pathname.endsWith('/files/contents')) return new Response(disk(), { status: 200 });
      if (u.pathname.endsWith('/files/write')) {
        writes.push(await input.text());
        return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response('{}', { status: 404 });
    }),
  );
  return writes;
}

function setup(qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  const router = createMemoryRouter(
    [
      { path: '/servers/:id/files', element: <p>file list</p> },
      {
        path: '/servers/:id/edit',
        element: (
          <>
            <FileEditor serverId="srv" path="/server.properties" canWrite />
            <DialogHost />
          </>
        ),
      },
    ],
    { initialEntries: ['/servers/srv/edit'] },
  );
  render(
    <QueryClientProvider client={qc}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, qc };
}

const editorView = async () => {
  const el = await waitFor(() => {
    const e = document.querySelector('.cm-editor');
    if (!e) throw new Error('no editor yet');
    return e as HTMLElement;
  });
  const v = EditorView.findFromDOM(el);
  if (!v) throw new Error('no view');
  return v;
};

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('FileEditor', () => {
  it('keeps edits across re-renders (no destroy/re-create loop) and saves them', async () => {
    const writes = mockFetch();
    setup();
    const v = await editorView();
    expect(v.state.doc.toString()).toBe(TEXT);
    act(() => v.dispatch({ changes: { from: 5, to: 10, insert: 'World' } }));
    expect(await screen.findByText('Unsaved changes')).toBeInTheDocument();
    // the cursor-position state update re-renders the component; the same view must survive
    await new Promise((r) => setTimeout(r, 50));
    expect(document.querySelectorAll('.cm-editor')).toHaveLength(1);
    expect(EditorView.findFromDOM(document.querySelector('.cm-editor') as HTMLElement)).toBe(v);
    expect(v.state.doc.toString()).toBe('motd=World\nmax-players=20\n');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(writes).toEqual(['motd=World\nmax-players=20\n']));
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();
  });

  it('lets you leave: asks before discarding, then navigates', async () => {
    mockFetch();
    const { router } = setup();
    const v = await editorView();
    act(() => v.dispatch({ changes: { from: 0, insert: '#x\n' } }));
    await screen.findByText('Unsaved changes');
    await userEvent.click(screen.getByRole('button', { name: 'Back to files' }));
    const dlg = await screen.findByRole('dialog');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/servers/srv/files'));
  });

  it('leaves immediately when there are no changes', async () => {
    mockFetch();
    const { router } = setup();
    await editorView();
    await userEvent.click(screen.getByRole('button', { name: 'Back to files' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/servers/srv/files'));
  });

  it('is not confused by parsed data other pages cached for the same file', async () => {
    mockFetch();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // what the Players page caches for server.properties (an object, not text)
    qc.setQueryData(derivedKey('srv', 'properties-record', '/server.properties'), { 'white-list': 'false' });
    setup(qc);
    const v = await editorView();
    expect(v.state.doc.toString()).toBe(TEXT);
  });

  it('asks before overwriting a file that changed on the server meanwhile', async () => {
    let onDisk = TEXT;
    const writes = mockFetch(() => onDisk);
    setup();
    const v = await editorView();
    act(() => v.dispatch({ changes: { from: 5, to: 10, insert: 'World' } }));
    onDisk = 'motd=Changed by a plugin\n';
    await userEvent.click(screen.getByRole('button', { name: /Save/ }));
    const dlg = await screen.findByRole('dialog');
    expect(dlg).toHaveTextContent('Changed on the server');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Cancel' }));
    expect(writes).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: /Save/ }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Overwrite' }),
    );
    await waitFor(() => expect(writes).toHaveLength(1));
  });

  it('opens at the requested line', async () => {
    mockFetch();
    const router = createMemoryRouter(
      [{ path: '/e', element: <FileEditor serverId="srv" path="/server.properties" canWrite line={2} /> }],
      { initialEntries: ['/e'] },
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    const v = await editorView();
    expect(v.state.doc.lineAt(v.state.selection.main.head).number).toBe(2);
  });

  it('keeps unsaved edits as a draft and offers to restore them', async () => {
    mockFetch();
    const first = setup();
    const v = await editorView();
    act(() => v.dispatch({ changes: { from: 5, to: 10, insert: 'Draft' } }));
    await waitFor(() =>
      expect(readDraft('srv', '/server.properties')?.content).toBe('motd=Draft\nmax-players=20\n'),
    );
    first.qc.clear();
    document.body.innerHTML = '';
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Restore' }));
    const v2 = await editorView();
    expect(v2.state.doc.toString()).toBe('motd=Draft\nmax-players=20\n');
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
  });

  it('warns when the file changed on the server since the draft, and drops it after saving', async () => {
    writeDraft('srv', '/server.properties', 'motd=Mine\n', hashText('old text'));
    mockFetch();
    setup();
    expect(await screen.findByText(/changed on the server since then/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(readDraft('srv', '/server.properties')).toBeNull());
  });

  it('leaves no draft behind when the user discards on leaving', async () => {
    mockFetch();
    const { router } = setup();
    const v = await editorView();
    act(() => v.dispatch({ changes: { from: 5, to: 10, insert: 'Gone' } }));
    await act(() => router.navigate('/servers/srv/files'));
    await userEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/servers/srv/files'));
    await new Promise((r) => setTimeout(r, 700));
    expect(readDraft('srv', '/server.properties')).toBeNull();
  });
});
