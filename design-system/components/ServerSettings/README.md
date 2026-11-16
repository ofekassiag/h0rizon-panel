The server's Settings page (NavBar **Settings**): every server-level choice on one scrolling page, indexed by a sticky vertical Tabs list. Everything that would otherwise be a separate page (startup, jar, config, reinstall) lives here in plain words.

**Built from:** AppShell → `.fm2` page → `.fm2-h` header (meta with software, node and ID; outline Export settings) → `.sst` grid: a sticky `.tvert` index (Server: General, Software, Startup, Configuration · Resources: Java & memory, Network · Behaviour: Automation, Access · Danger zone in `bad`) and `.sst-c`, a column of `.acard` sections built from `.frow` rows (label + muted line on the left, the control on the right), like AdminSettings:
- **General:** name, server icon (Replace / Remove), message of the day in `mono` with a live `.sst-motd` preview of the colours.
- **Software:** `.sst-sw` (current software, build, where it was detected, an amber "Build 233 is out" chip and an accent Update), the **Server jar** Select (jars found in the folder), Minecraft version Select, Keep builds up to date. **Change software…** opens SoftwarePicker, then the Change software Dialog.
- **Startup:** the command as an editable `.sst-cmd` block with variables highlighted in `accent`, the resolved command under it, and `.sst-vars` (variable, value field, what it does; plan-controlled ones read only). Reset to default.
- **Configuration** (the config editor): filter pills for server.properties, bukkit.yml, spigot.yml, paper-global.yml, and the common keys of the chosen file as real controls (Segmented difficulty, number fields with units, Switches). Open in editor jumps to FileManagerAdvanced at that file.
- **Java & image:** Java version, the Docker image (from the egg's images; admins can lock it), memory from the plan with Upgrade, JVM flags preset, extra arguments.
- **Databases** (Calagopus classic databases): each with engine chip, host, user and size; the open one shows the password behind Show (needs the read-password permission), the JDBC string, Connections from, Rotate password, Lock and Delete; Browse tables opens a read-only table viewer. Create database opens its Dialog (see ServerDialogs). Locked databases can't be deleted.
- **Network & firewall:** ports with the primary chip, purpose and copy; Add port; firewall rules (Allow / Block, source → ports, a note) that run top to bottom; Add rule.
- **Mounts:** read-only list of folders an admin shared into the server.
- **Automation:** restart after a crash, start with the node, kill if stuck stopping after N seconds, stop when empty for N minutes.
- **Storage & trash:** how long deleted files stay, emptying early when the disk is full (or Use default), the SFTP address.
- **Users:** sub-users with their preset (Viewer, Moderator, Developer, Co-owner), last active and pending invites; Invite; Edit permissions opens the PermissionMatrix.
- **General** also has the server's time zone.
- **Danger zone** (`bad` ring): Reinstall…, Move to another node…, Delete… — each opens its Dialog (see ServerDialogs).
- `.savebar` slides up with the count of unsaved fields; one white Save.

**Consumer provides:** server identity, detected software and builds, jars in the folder, the startup template and variables (with which are editable), parsed config keys per file, Java versions, plan limits, ports, automation flags, and the handlers.

- The index highlights the section in view; clicking scrolls to it. On phones the index becomes a Select at the top.
- Changes that need a restart say so in the save bar after saving ("Restart to apply").
- Everything Calagopus offers per server has a home here: startup and Docker image, databases, network and firewall, mounts, auto-start and auto-kill, trash, SFTP, sub-users, reinstall.
