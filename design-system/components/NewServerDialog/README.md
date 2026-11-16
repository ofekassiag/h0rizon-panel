Making a new server. It is **the same wizard as InstanceWizard**, with server words: the same Dialog, the same type filter, the same software step with Releases / Snapshots on every software, the same Your pick column and the same Review. Only step 2 differs: a server needs a name and a place to run, not a folder.

**Built from:** Dialog `.rdlg-xl` (`acc` plus tile, title "New server", meta with the plan and "1 of 2 servers used") → `.iw` body → footer with the step count, an Enter hint, Cancel / Back and the white Continue / **Create server**. Step 1 is the shared software step (see InstanceWizard for every type, including Proxy's Connect servers, which here lists the user's other servers).

**Steps:** 1 Software → 2 Name and place → 3 Review.
- **Name and place:** Server name (3–64 characters, error under the field); **Location** as radio cards (`.nw-loc`) with the ping and a status dot plus words ("closest to you", "Full · try later", which is disabled); **From your plan** (`.sum`: memory, disk, CPU, backups); "Start it when the install finishes".
- **Review:** `.nw-rv` rows with Edit, the address the server will get in `mono`, and an info Alert when this uses the last server on the plan.

**Consumer provides:** the plan and quota, locations with ping and capacity, the software catalogue (shared with InstanceWizard and SoftwarePicker), name validation and the create handler. When the quota is used up, Continue on step 1 is disabled and the footer says why, with Upgrade.

- Create shows "Creating…" and stays disabled; one retry with the same idempotency key on a network failure.
- After Create, the server opens on SetupProgress until its first install finishes.
