# Runbook: OCI networking (port pools and the cloud firewall)

**Who:** the owner, in the OCI console and the panel. **When:** after extension 1.7 is deployed. **Time:** ~15 min.
**Design:** [docs/design/port-allocator-oci.md](../design/port-allocator-oci.md). Page: Admin › Infrastructure › Networking.

What it does: new servers get a random free port from a **pool** (default 20000–30000), and the panel keeps that
range open for TCP and UDP in one OCI **network security group** (NSG). A port outside every pool can be opened as an
**exception**. Normal server creation never calls OCI; only pool changes, exceptions and the 10-minute sync do.

The host firewall needs nothing: Docker-published ports go through FORWARD/DNAT and never reach ufw's INPUT rules
[Verified 2026-11-28: `ufw status numbered`, `iptables -S INPUT`]. The OCI NSG (or the subnet's Security List) is
the only gate.

## Safety rules (built in, don't work around them)
- The panel only removes rules whose description is exactly `h0rizon:<uuid>` **and** whose uuid is in its own
  table `h0_firewall_rules`. Every other rule (yours, other tools') is counted as "other rules" and never touched.
- Security Lists are never read or changed. Only the one NSG you name.
- Ports below 1024 (except the mail ports 25, 465, 587, 993, which an exception opens for TCP only) and 22, 80, 443, 2022, 5432, 6379, 8000, 8080 are never opened or pooled.
- Switching the firewall off stops all OCI calls and leaves existing rules in place.
- The panel keeps to 100 of the NSG's 120 rules (2 per pool, 2 per exception; a mail-port exception uses 1, but is counted as 2).

## 1. Create the NSG and attach it (console)
1. Networking › Virtual cloud networks › the panel's VCN › **Network security groups** › Create.
   Name `h0rizon-game`, compartment: the one the VCN is in. Add **no rules** (the panel adds them).
2. Compute › Instances › the panel VM › Attached VNICs › the primary VNIC › Edit › Network security groups ›
   add `h0rizon-game` › Save. (A VNIC may have up to 5 NSGs; this adds one, it changes no existing rule.)
3. Copy the NSG's **OCID** (`ocid1.networksecuritygroup.oc1.il-jerusalem-1.…`).

Rollback: remove the NSG from the VNIC (Edit › remove), then delete the NSG.

## 2. Let the VM manage that NSG (console)
1. Identity & Security › Domains › Default › **Dynamic groups** › Create `h0rizon-panel`, rule:
   `instance.id = '<the panel VM's OCID>'` (Compute › Instances › the VM › OCID).
2. Identity & Security › **Policies** › Create `h0rizon-panel-networking`, in the compartment from step 1:
   ```
   Allow dynamic-group h0rizon-panel to manage network-security-groups in compartment <compartment>
   Allow dynamic-group h0rizon-panel to read vnics in compartment <compartment>
   ```
   (In the root compartment write `in tenancy` instead of `in compartment <compartment>`.)
   Policies can take a minute or two to apply.

Rollback: delete the policy, then the dynamic group.

No key or password is created: the panel signs in as the VM (Instance Principals). The panel must reach the instance
metadata service at `169.254.169.254` from its container; **Test** (step 3) shows whether it can.

### Panel outside OCI (optional): API key instead
Create an API key for an OCI user with the same two policy lines, then add to the panel's environment (through the
deploy scripts, never by hand-editing compose): `H0_OCI_TENANCY`, `H0_OCI_USER`, `H0_OCI_FINGERPRINT`,
`H0_OCI_KEY_FILE` (a path inside the container to the PEM key). Pick "API key in the panel's environment" in step 3.
The key never goes into the database or the browser.

## 3. Test (panel, read-only)
Admin › Infrastructure › Networking › Overview › Cloud firewall:
1. Paste the NSG OCID. Leave Region empty (read from the VM) and Who may connect `0.0.0.0/0`.
2. Press **Test**. It signs in, reads the NSG and lists its rules; it changes nothing. Expect three green steps
   (Sign in, Network security group `h0rizon-game is available`, Read rules `0 ingress rules, 0 tagged by H0rizon`).
   - Sign in fails "instance metadata service didn't answer": the container can't reach `169.254.169.254`.
   - "OCI refused the instance's identity": the dynamic group's rule doesn't match the VM.
   - NSG step 404/403: wrong OCID, or the policy hasn't applied yet / names the wrong compartment.

## 4. Switch it on and make the first pool (needs your approval: this changes your OCI account)
1. Switch **Manage the OCI firewall** on, Save.
2. Pools › **New pool**: node, name, the node's IP (prefilled), ports 20000–30000 › Create. This makes up to 10001
   allocations on the node (existing ones, like Halevi's 25565, stay as they are) and asks for two NSG rules.
3. Within a few seconds the sync runs. Firewall rules shows both as **Open** once OCI lists them; Activity shows
   "Opened TCP 20000–30000, UDP 20000–30000". In the OCI console the NSG has two ingress rules described
   `h0rizon:<uuid>`.
4. Check from outside: create a test server (not Halevi), start it, and connect to `<address>:<port>`. "Ready" is
   the server running and answering, never only the rule existing.

## Rollback
- Switch a pool off: its two rules are removed on the next sync; servers keep their ports.
- Delete a pool: its unused allocations are removed (servers keep theirs) and its rules close.
- Stop everything: switch the firewall off (rules stay), then delete the `h0rizon:` rules in the console if wanted.
- Roll back the extension: `deploy/rollback-panel.sh`. The migration's `down.sql` drops only the panel's tables and
  settings; rules already in OCI stay until removed in the console.

## Changing who may connect
Changing the CIDR adds the new rules first, then removes the old ones, so there is no gap.
