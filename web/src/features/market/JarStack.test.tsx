// Creative JarStack hover deck: fans out stacked loader icons and portals an interactive
// compatibility deck grouped by ecosystem with target-server highlighting and click-to-filter.
import type { Listing } from '@h0/core/marketCatalog';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { JarStack, jarCategoryOf } from './JarStack';

const veinMiner: Listing = {
  provider: 'modrinth',
  project_id: 'vm',
  slug: 'veinminer',
  title: 'VeinMiner',
  description: 'Mine the whole vein',
  author: 'Miraculixx',
  downloads: 109_000_000,
  categories: ['forge', 'paper', 'purpur', 'folia', 'spigot', 'bukkit', 'fabric', 'quilt', 'neoforge'],
};

describe('JarStack hover compatibility deck', () => {
  it('opens a portaled grouped deck on focus/hover, highlights the active server, and filters on click', async () => {
    const onPick = vi.fn();
    render(<JarStack l={veinMiner} first="paper" onPickLoader={onPick} />);

    const trigger = screen.getByRole('button', { name: /Runs on Paper/ });
    expect(trigger).toHaveTextContent('+5');

    await userEvent.click(trigger);
    const deck = await screen.findByRole('tooltip');
    expect(within(deck).getByText('9 loaders')).toBeInTheDocument();
    expect(within(deck).getByText('Fits Paper')).toBeInTheDocument();
    expect(within(deck).getByText('Plugins')).toBeInTheDocument();
    expect(within(deck).getByText('Mods')).toBeInTheDocument();
    expect(within(deck).getByText('Yours')).toBeInTheDocument();

    const foliaBtn = within(deck).getByRole('button', { name: 'Folia' });
    await userEvent.hover(foliaBtn);
    expect(within(deck).getByText(/Splits the world across CPU cores/)).toBeInTheDocument();

    await userEvent.click(foliaBtn);
    expect(onPick).toHaveBeenCalledWith('folia');
  });

  it('shows Any server when no loader tags exist', () => {
    render(<JarStack l={{ ...veinMiner, categories: [] }} />);
    expect(screen.getByText('Any server')).toBeInTheDocument();
  });

  it('hints cross-section switch when hovering a mod loader inside plugins', async () => {
    const onPick = vi.fn();
    render(<JarStack l={veinMiner} first="paper" currentCategory="plugin" onPickLoader={onPick} />);
    await userEvent.click(screen.getByRole('button', { name: /Runs on Paper/ }));
    const deck = await screen.findByRole('tooltip');
    const forgeBtn = within(deck).getByRole('button', { name: 'Forge' });
    await userEvent.hover(forgeBtn);
    expect(deck.querySelector('.mf-jpop-go')).toHaveTextContent('Mods');
    expect(jarCategoryOf('forge')).toBe('mod');
    expect(jarCategoryOf('paper')).toBe('plugin');
    expect(jarCategoryOf('vanilla')).toBe('datapack');
  });
});
