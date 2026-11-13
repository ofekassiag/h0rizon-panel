import { formDialog, promptDialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import type { CategoryId } from '@/lib/marketCatalog';
import { getCollection, listCollections, saveCollection } from '@/lib/marketPresets';
import { toast, toastError } from '@/stores/toast';

/** "Add to collection" on item pages (§13 #12): pick one of your collections, or make a new one. */
export function AddToCollection({
  provider,
  id,
  category,
}: {
  provider: string;
  id: string;
  category: CategoryId;
}) {
  const add = async () => {
    try {
      const mine = await listCollections('mine');
      if (mine === null) return void toastError('Collections need the marketplace update (extension v0.9).');
      const NEW = '__new__';
      const r = await formDialog({
        title: 'Add to collection',
        choice: {
          label: 'Collection',
          value: mine[0]?.id ?? NEW,
          options: [
            ...mine.map((c) => ({ value: c.id, label: c.name })),
            { value: NEW, label: 'New collection…' },
          ],
        },
        input: { label: 'Note (optional)', value: '' },
        confirmLabel: 'Add',
      });
      if (!r) return;
      const item = { provider, project_id: id, category, note: r.value.trim() || null };
      if (r.choice === NEW) {
        const name = await promptDialog({
          title: 'New collection',
          input: {
            label: 'Name',
            value: '',
            validate: (v) => (v.trim().length >= 2 ? null : 'At least 2 characters'),
          },
          confirmLabel: 'Create',
        });
        if (!name) return;
        await saveCollection(null, { name: name.trim(), description: '', public: false, items: [item] });
      } else {
        const c = await getCollection(r.choice);
        if (!c) throw new Error('That collection is gone.');
        const items = (c.items ?? []).map((i) => ({
          provider: i.provider,
          project_id: i.project_id,
          category: i.category,
          note: i.note,
        }));
        if (items.some((i) => i.provider === provider && i.project_id === id))
          return void toast('Already in that collection.');
        await saveCollection(c.id, {
          name: c.name,
          description: c.description,
          public: c.public,
          items: [...items, item],
        });
      }
      toast('Added.');
    } catch (e) {
      toastError((e as Error).message);
    }
  };
  return (
    <button type="button" className="pbtn ol" onClick={() => void add()}>
      <Icon name="plus" size={14} /> Add to collection
    </button>
  );
}
