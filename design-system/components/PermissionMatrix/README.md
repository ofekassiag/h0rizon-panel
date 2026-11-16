The permission matrix for roles (Admin › Roles › a role › Admin permissions / Server permissions): groups of permissions with a group select-all and a search.

**Built from:** `.acard` → `.acard-h` (title, "24 of 61 allowed", SearchPill, Expand all) → `.pm-g` groups: `.pm-gh` header (chevron, group Checkbox `on` / `mix` / off, name, "3 of 5") → `.pm-r` rows (Checkbox, mono key, what it allows) → `.savebar` on change.

**Consumer provides:** the permission catalog from Calagopus (admin and server sets), the role's grants, and save.

- Searching filters rows and opens matching groups; the count says how many match.
- A group Checkbox is mixed when some of its permissions are on; clicking it turns all on.
- Dangerous permissions (`*.delete`, `users.impersonate`) carry a `bad` icon in the description, never color alone.
