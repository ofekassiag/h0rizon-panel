import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { MatcherBuilder } from './MatcherBuilder';
import {
  clean,
  describeMatcher,
  kindsAt,
  type Matcher,
  neverTrue,
  retype,
  treeProblem,
} from './oauthMatcher';

function Harness({ start, out, sources }: { start: Matcher; out: { m: Matcher }; sources?: string[] }) {
  const [m, setM] = useState(start);
  out.m = m;
  return (
    <MatcherBuilder
      value={m}
      sources={sources}
      onChange={(n) => {
        out.m = n;
        setM(n);
      }}
    />
  );
}
const pick = async (combo: string, option: string) => {
  screen.getByRole('combobox', { name: combo }).focus();
  await userEvent.keyboard('{Enter}');
  await userEvent.click(await screen.findByRole('option', { name: option }));
};
const eq = (path: string, equals: string) => ({ type: 'field_equals' as const, path, equals, source: null });

describe('oauth matcher model', () => {
  it('moves a group’s checks to the new group and wraps a single check', () => {
    const a = eq('$.a', '1');
    expect(retype({ type: 'and', matchers: [a] }, 'or')).toEqual({ type: 'or', matchers: [a] });
    expect(retype(a, 'and')).toEqual({ type: 'and', matchers: [a] });
    expect(retype({ type: 'and', matchers: [a] }, 'not')).toEqual({ type: 'not', matcher: a });
    expect(retype({ type: 'not', matcher: a }, 'field_exists')).toEqual({
      type: 'field_exists',
      path: '',
      source: null,
    });
  });
  it('only wraps a group in Not while it stays three levels deep', () => {
    const g: Matcher = { type: 'and', matchers: [eq('$.a', '1'), eq('$.b', '2')] };
    expect(retype(g, 'not', 1)).toEqual({ type: 'not', matcher: g });
    expect(retype(g, 'not', 2)).toBe(g);
    expect(kindsAt(2).map((k) => k.value)).toContain('and');
    expect(kindsAt(3).map((k) => k.value)).not.toContain('and');
  });
  it('keeps the field, source and value between field checks', () => {
    expect(
      retype({ type: 'field_equals', path: '$.g', equals: 'x', source: 'guild' }, 'field_ends_with'),
    ).toEqual({ type: 'field_ends_with', path: '$.g', ends_with: 'x', source: 'guild' });
    expect(retype({ type: 'field_exists', path: '$.g', source: null }, 'field_contains')).toEqual({
      type: 'field_contains',
      path: '$.g',
      contains: '',
      source: null,
    });
  });
  it('refuses what Calagopus refuses: groups past three levels, empty scopes, bad paths, long values', () => {
    const deep: Matcher = {
      type: 'and',
      matchers: [{ type: 'or', matchers: [{ type: 'not', matcher: { type: 'and', matchers: [] } }] }],
    };
    expect(treeProblem(deep)).toBe('Groups nest at most three deep.');
    expect(
      treeProblem({
        type: 'and',
        matchers: [{ type: 'or', matchers: [{ type: 'not', matcher: eq('$.a', '') }] }],
      }),
    ).toBeNull();
    expect(treeProblem({ type: 'scopes', scopes: [] })).toBeNull(); // Calagopus allows it: always matches
    expect(neverTrue({ type: 'scopes', scopes: [] })).toMatch(/always matches/);
    expect(treeProblem({ type: 'scopes', scopes: ['é'.repeat(128)] })).toMatch(/255 bytes/);
    expect(treeProblem(eq('$.a', 'é'.repeat(127)))).toBeNull();
    expect(treeProblem(eq('$.a', 'é'.repeat(128)))).toMatch(/255 bytes/);
    expect(treeProblem(eq('', 'x'))).toBe('Say which field.');
    expect(treeProblem(eq('groups', 'x'))).toMatch(/start with \$/);
    expect(treeProblem(eq('$.a', 'x'.repeat(256)))).toMatch(/255/);
    expect(treeProblem({ type: 'field_exists', path: '$.a', source: 's'.repeat(65) })).toMatch(/64/);
  });
  it('describes negated empty groups and scopes plainly', () => {
    expect(describeMatcher({ type: 'not', matcher: { type: 'and', matchers: [] } })).toBe('Nobody');
    expect(describeMatcher({ type: 'not', matcher: { type: 'or', matchers: [] } })).toBe('Everyone');
    expect(describeMatcher({ type: 'not', matcher: { type: 'scopes', scopes: [] } })).toBe('Nobody');
    expect(retype({ type: 'not', matcher: { type: 'none' } }, 'and')).toEqual({ type: 'and', matchers: [] });
  });
  it('points out rules that never match and cleans the tree for sending', () => {
    expect(neverTrue({ type: 'or', matchers: [] })).toMatch(/never matches/);
    expect(neverTrue({ type: 'not', matcher: { type: 'none' } })).toMatch(/never matches/);
    expect(neverTrue({ type: 'and', matchers: [] })).toBeNull();
    expect(clean({ type: 'not', matcher: { type: 'field_exists', path: ' $.a ', source: ' ' } })).toEqual({
      type: 'not',
      matcher: { type: 'field_exists', path: '$.a', source: null },
    });
  });
});

describe('MatcherBuilder', () => {
  it('builds a nested rule: Any of (field, All of (scopes, Not field)) with a source', async () => {
    const out = { m: { type: 'none' } as Matcher };
    render(<Harness out={out} start={{ type: 'none' }} sources={['guild']} />);
    await pick('When', 'Any of these');
    expect(screen.getByText(/never matches/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add a check' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Rule 1 field' }), '$.roles');
    await userEvent.type(screen.getByRole('textbox', { name: 'Rule 1 value' }), 'staff');
    await pick('Rule 1 read from', 'guild');
    await userEvent.click(screen.getByRole('button', { name: 'Add a check' }));
    await pick('Rule 2', 'All of these'); // the new check moves into the group as 2.1
    await pick('Rule 2.1', 'Scopes granted');
    await userEvent.type(screen.getByRole('textbox', { name: 'Rule 2.1 scopes' }), 'guilds identify');
    expect(screen.getByRole('textbox', { name: 'Rule 2.1 scopes' })).toHaveValue('guilds identify');
    await userEvent.click(screen.getByRole('button', { name: 'Add a check to rule 2' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Rule 2.2 field' }), '$.banned');
    await pick('Rule 2.2', 'Not this');
    await pick('Rule 2.2.1', 'Field is present');
    expect(treeProblem(out.m)).toBeNull();
    expect(out.m).toEqual({
      type: 'or',
      matchers: [
        { type: 'field_equals', path: '$.roles', equals: 'staff', source: 'guild' },
        {
          type: 'and',
          matchers: [
            { type: 'scopes', scopes: ['guilds', 'identify'] },
            { type: 'not', matcher: { type: 'field_exists', path: '$.banned', source: null } },
          ],
        },
      ],
    });
  });
  it('doesn’t offer “Not this” where wrapping would go past three levels', async () => {
    const two: Matcher = { type: 'and', matchers: [eq('$.a', '1'), eq('$.b', '2')] };
    render(
      <Harness
        out={{ m: { type: 'none' } }}
        start={{ type: 'and', matchers: [{ type: 'or', matchers: [two] }] }}
      />,
    );
    screen.getByRole('combobox', { name: 'Rule 1.1' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByRole('option', { name: 'Any of these' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Not this' })).toBeNull();
  });
  it('offers no groups at the third level and keeps each check’s text when one before it is removed', async () => {
    const out = { m: { type: 'none' } as Matcher };
    render(
      <Harness
        out={out}
        start={{
          type: 'and',
          matchers: [
            { type: 'scopes', scopes: ['a'] },
            { type: 'or', matchers: [{ type: 'not', matcher: eq('$.x', '1') }] },
          ],
        }}
      />,
    );
    screen.getByRole('combobox', { name: 'Rule 2.1.1' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(screen.queryByRole('option', { name: 'All of these' })).toBeNull();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Remove rule 1' }));
    expect(screen.getByRole('textbox', { name: 'Rule 1.1.1 field' })).toHaveValue('$.x');
    expect(out.m).toEqual({
      type: 'and',
      matchers: [{ type: 'or', matchers: [{ type: 'not', matcher: eq('$.x', '1') }] }],
    });
  });
});
