# Project: Custom Calagopus Panel — Technical Research & Implementation Plan

## Your role

Act as a senior full-stack software architect, Rust engineer, React/TypeScript engineer, and infrastructure engineer.

Your task is to thoroughly investigate the existing **Calagopus** project and produce a comprehensive, technically accurate implementation plan for a custom game-server management panel built on top of Calagopus.

You are NOT being asked to implement the panel yet.

Your first deliverable must be a detailed `plan.md` containing the architecture, technical specifications, integration strategy, implementation phases, risks, and acceptance criteria.

Do not begin implementation until the plan has been reviewed and approved.

---

# 1. Project vision

I want to create a modern, polished, custom game-server management panel that uses Calagopus as its underlying infrastructure.

The objective is to create our own frontend experience and extend Calagopus where necessary, while retaining its existing capabilities and infrastructure.

This should not become a second, independent game-server management system.

**Core principle: Build on top of Calagopus, not alongside it.**

The custom panel should eventually provide a complete server-hosting management experience comparable in functionality and usability to established hosting providers such as Shockbyte and BisectHosting.

The panel should support:
- Managing multiple game-server instances.
- Creating and configuring servers.
- Managing server lifecycle and power operations.
- Live console access.
- File management and editing.
- Player management.
- Server configuration.
- Software and version management.
- Backups, databases, schedules, and users.
- Resource monitoring.
- A first-time setup experience.
- Future marketplace and additional integrations.

The result should feel like one cohesive product, not a collection of unrelated interfaces.

---

# 2. Mandatory first step: Investigate Calagopus

Before proposing an architecture, inspect the actual Calagopus source code, documentation, and available extension mechanisms.

Official website:
https://calagopus.com/

You must inspect the repository and identify the exact version and commit being used.

Do not rely solely on marketing documentation, assumptions, or general knowledge of similar panels.

Investigate:

### Core architecture
- Frontend framework and application structure.
- Backend language and framework.
- API architecture.
- Authentication and authorization.
- Database schema and data ownership.
- Background jobs and asynchronous tasks.
- WebSocket or other real-time communication.
- How server instances are represented.
- How game-server processes are created and managed.
- How the main application communicates with Wings.
- How server files and Docker volumes are managed.

### Extension capabilities

Determine how Calagopus is intended to be extended.

Investigate:
- Frontend extension mechanisms.
- Backend extension mechanisms.
- Rust extension support.
- Extension lifecycle and loading.
- Extension permissions and security.
- Available extension APIs.
- Whether extensions can introduce new routes, UI pages, services, database tables, and background operations.
- Whether extensions can modify existing workflows.
- Limitations of the extension system.

**Important:** Do not assume a particular extension capability exists until you have verified it in the source code or documentation.

### Existing APIs

Build a complete inventory of the APIs relevant to our project.

For each API, document:
- Endpoint or interface.
- HTTP method, where applicable.
- Authentication requirements.
- Required permissions.
- Request structure.
- Response structure.
- Error behavior.
- Whether it is officially supported.
- Whether it is suitable for our intended use.

Identify functionality that requires new backend functionality rather than assuming that an endpoint exists.

### Wings and infrastructure

Investigate:
- How Calagopus Wings operates.
- How server containers are created.
- How containers are started and stopped.
- How files are accessed.
- How console output and input work.
- How resource statistics are collected.
- How server installations are provisioned.
- How Docker volumes and filesystem permissions work.
- How multiple server instances are isolated.

Document the exact lifecycle of a server from creation to operation.

---

# 3. Architectural principles

The architecture must follow these principles:

1. Calagopus remains the underlying server-management platform.
2. Reuse existing Calagopus functionality wherever possible.
3. Prefer official extension mechanisms over modifying core source code.
4. Avoid maintaining a fork unless there is a compelling technical reason.
5. Do not duplicate existing business logic.
6. Do not create a separate backend simply because it is convenient.
7. Use Rust for backend functionality where appropriate and compatible with Calagopus.
8. Use React and TypeScript for the custom frontend.
9. Keep the system modular and maintainable.
10. Preserve existing servers, users, data, and infrastructure.
11. Maintain compatibility with future Calagopus updates wherever possible.
12. Never expose privileged backend credentials to the browser.

If an extension cannot implement a required feature, explain the limitation and propose the smallest safe architectural adjustment.

Do not force the extension architecture to support something it was not designed to support.

---

# 4. Technology preferences

These are my preferred technologies, not permission to ignore Calagopus's existing architecture.

## Frontend

- React
- TypeScript
- Vite, if compatible with the existing frontend integration
- Tailwind CSS
- Zustand
- TanStack Query
- Biome
- Vitest
- React Testing Library

## Backend

- Rust
- Calagopus's existing backend framework and architecture.
- Existing Calagopus extension interfaces wherever possible.
- Existing database and infrastructure services.

Do not introduce another backend framework without justification.

## General requirements

- Strong typing.
- Modular architecture.
- Reusable components.
- Clear separation of concerns.
- Strict API contracts.
- Consistent error handling.
- Automated testing.
- Maintainable documentation.

For every proposed technology, explain why it is needed and whether it is already used by Calagopus.

---

# 5. Existing design references

I will provide two HTML files:

1. `Panel Design System.html`
2. `Minecraft server panel.html`

Treat these files as the primary visual and UI references.

Study both files carefully.

Extract and document:

### Design system
- Color palette.
- Design tokens.
- Typography.
- Spacing.
- Border radii.
- Shadows.
- Component styles.
- Iconography.
- Responsive behavior.
- Interactive states.
- Layout conventions.

### UI structure

Identify:
- Main navigation.
- Dashboard layout.
- Server overview.
- Server navigation.
- Console.
- File manager.
- Settings.
- Server configuration.
- Instance management.

The final product should preserve the design direction and interaction patterns of these references.

Do not blindly reproduce prototype code or assume its simulated data and interactions are production-ready.

### Design requirements

- Dark, OLED-friendly interface.
- Responsive layouts for desktop, tablet, and mobile.
- Consistent design tokens.
- Reusable component system.
- No unnecessary hardcoded styling values when a design token exists.
- Consistent loading, empty, error, and success states.

---

# 6. Main application structure

Design the panel as a cohesive application with global navigation and server-specific navigation.

The following is the intended feature scope. Investigate how each feature should be implemented through Calagopus.

## Global dashboard

- Overview of all instances.
- Instance status.
- Resource usage.
- Recent activity.
- Quick actions.
- Instance creation.
- Navigation to individual instances.

## Instance manager

A dedicated interface for managing multiple game-server instances.

Users should be able to:
- Create an instance.
- View all instances.
- Start, stop, and restart instances.
- Edit instance settings.
- Delete instances.
- Access individual instance dashboards.
- View status and resource usage.

Investigate how Calagopus represents servers internally and determine whether our concept of an instance should map directly to an existing Calagopus object or require additional metadata.

Do not introduce a duplicate server abstraction without a clear reason.

## Server-specific navigation

Plan the following sections:

- Overview
- Activity
- Console
- Files
- Backups
- Databases
- Schedules
- Users
- Network
- Startup
- Settings
- Players
- Properties

For every section, document its purpose, UI requirements, backend integration, permissions, and implementation approach.

---

# 7. Instance creation system

The instance creation system is one of the most important parts of the project.

It should provide a structured, multi-step workflow.

## Supported server types

Initially, the interface should support:

### Vanilla
- Vanilla
- Paper
- Spigot

### Modded
- Forge
- Fabric
- Sponge

### Proxy
- Velocity
- BungeeCord

These are initial examples, not an exhaustive list.

The available software should ultimately be determined by Calagopus's actual capabilities and supported installation mechanisms.

Do not invent version compatibility.

## Creation workflow

The intended flow:

1. Select server type.
2. Select server software.
3. Select software version.
4. Configure gameplay settings, where applicable.
5. Review configuration.
6. Create the instance.
7. Display installation and provisioning progress.
8. Complete creation and optionally start the server.

For proxy servers, skip gameplay configuration where it is irrelevant.

## Requirements

- Version lists must be dynamically sourced where possible.
- Compatibility must be validated.
- Installation progress must be real, not simulated.
- The user must receive useful error messages.
- Creation must be recoverable after interruptions.
- Duplicate creation requests must not create duplicate servers.
- Server configuration must be persisted.
- The workflow must respect Calagopus permissions.

Document the complete provisioning process and identify exactly which operations are already supported by Calagopus.

---

# 8. First-time setup wizard

This is a particularly important existing product decision.

When the panel is first accessed and no instance has been configured, the user should see a full-screen setup wizard.

The wizard should prevent access to the normal management experience until the initial setup has successfully completed.

### Intended behavior

Before initial setup is complete, users must not be able to access protected management functionality, including:

- Server power controls.
- Console.
- File manager.
- Terminal or command execution.
- Server management.
- Instance management functions that require setup completion.

The restriction must be enforced by the backend, not merely by hiding UI elements.

### Wizard workflow

1. Choose server type.
2. Choose software.
3. Choose version.
4. Configure gameplay settings, if applicable.
5. Review configuration.
6. Create the initial instance.
7. Wait for actual provisioning to finish.
8. Confirm successful completion.
9. Unlock the normal panel.

The wizard should reuse the normal instance creation logic wherever possible.

There should not be two separate provisioning implementations.

### Additional requirements

- Persist wizard progress.
- Support recovery after refresh or interruption.
- Validate every step.
- Display actual provisioning status.
- Do not unlock the panel if creation fails.
- Prevent unauthorized access to protected endpoints.
- Handle partially created instances safely.
- Provide a clear failure and recovery experience.

The initial setup wizard should be a first-class part of the application architecture.

---

# 9. Filesystem and instance directory architecture

Previously, we discussed using a directory structure similar to:

`/instances/<instance-slug>`

And a stable active directory:

`/home/container/active`

The proposed idea is to have the active directory point to the selected instance directory through a symbolic link.

This would allow existing server workflows and tools to access a consistent directory.

However, **do not assume this is compatible with Calagopus**.

Investigate:

- Calagopus's actual filesystem layout.
- Docker bind mounts and volumes.
- Container working directories.
- Ownership and permissions.
- How Wings accesses server files.
- How server installations are structured.
- Whether symbolic links work safely across the relevant host/container boundaries.
- Whether a symbolic link could introduce security or isolation problems.

Determine whether this approach is appropriate.

If it is, document:
- Directory structure.
- Symlink creation.
- Switching behavior.
- Atomicity.
- Permissions.
- Recovery.
- Backup implications.
- Security implications.

If it is not, propose a better alternative that preserves the intended user experience.

Never implement a filesystem abstraction that conflicts with Calagopus's existing design.

---

# 10. Individual panel features

For each feature, specify the complete implementation.

## Console

- Live console output.
- Command input.
- Real-time connection.
- Connection status.
- Reconnection behavior.
- Command permissions.
- Console history where supported.

## File manager

- Directory navigation.
- File upload and download.
- Create, rename, move, and delete.
- File editing.
- Folder creation.
- Permissions and access restrictions.
- Large-file handling.
- Error handling.

## Player management

- Online players.
- Player count.
- Whitelist.
- Operators.
- Bans.
- Player actions where supported.

## Server properties

- Structured configuration editor.
- Validation.
- Save and apply behavior.
- Reload or restart requirements.
- Backup before changes where appropriate.

## Backups

- Create backup.
- Restore backup.
- Delete backup.
- Backup status.
- Storage information.
- Scheduling.

## Databases

- Database creation and deletion.
- Credentials.
- Connection information.
- Permissions.
- Integration with the existing infrastructure.

## Schedules

- Create schedules.
- Configure execution times.
- Add actions.
- Enable and disable schedules.
- Display execution history.

## Users and permissions

- User management.
- Role management.
- Permission scopes.
- Server-level access.
- Auditability.

## Network

- Port allocation.
- Network configuration.
- Allocation management.
- Validation.

## Startup

- Startup command.
- Environment variables.
- Startup configuration.
- Validation and security.

## Marketplace

Plan a future marketplace integration.

It should eventually support installing compatible:
- Plugins.
- Mods.
- Modpacks.
- Server software.

Use a provider abstraction so multiple sources can be supported in the future.

Do not assume a particular marketplace API is available. Research licensing, availability, rate limits, authentication, and compatibility requirements.

---

# 11. Security requirements

Treat security as a fundamental architectural requirement.

Investigate and document:

- Authentication.
- Authorization.
- Role-based permissions.
- API access.
- Session management.
- CSRF protection.
- XSS protection.
- SQL injection prevention.
- Command injection prevention.
- Path traversal prevention.
- File upload validation.
- WebSocket authentication.
- Secrets management.
- Rate limiting.
- Audit logging.
- Container isolation.
- Cross-instance access restrictions.

Never expose:
- Database credentials.
- Administrative API keys.
- Internal service credentials.
- Privileged Wings access.
- Host-level Docker access.

All privileged operations must be authorized server-side.

Include a threat model identifying realistic attack scenarios and mitigations.

---

# 12. Database and data ownership

Determine which information should remain in Calagopus and which information, if any, should be stored by our custom functionality.

Calagopus should remain the authoritative source for its native data.

Avoid duplicating:
- Users.
- Servers.
- Permissions.
- Server state.
- Allocations.
- Existing configuration.

If additional data is required, design a minimal, clearly separated extension schema.

Document:
- Tables.
- Relationships.
- Indexes.
- Constraints.
- Migrations.
- Data retention.
- Backup and recovery.

Do not modify existing tables or data without a clear technical justification.

---

# 13. API and integration design

Create a detailed integration specification.

For every feature, identify:

1. Existing Calagopus API or extension interface.
2. Whether the feature can be implemented entirely through the existing API.
3. Whether a Rust backend extension is required.
4. Whether a frontend extension is required.
5. Whether Wings interaction is required.
6. Whether additional database storage is required.
7. Whether a new API endpoint or service is needed.

Separate features into:

- Existing functionality that can be reused.
- Functionality that needs a frontend extension.
- Functionality that needs a Rust backend extension.
- Functionality that needs changes to Calagopus core.
- Functionality that is currently unsupported.

Never invent endpoint names or claim that an API exists without verifying it.

Where relevant, include actual request and response examples from the source code or documentation.

---

# 14. Deployment and infrastructure

Inspect the existing deployment before proposing changes.

Do not assume that the development environment and production environment are identical.

Determine:
- Current operating system.
- CPU architecture.
- Docker configuration.
- Calagopus deployment method.
- Wings deployment.
- Reverse proxy.
- TLS configuration.
- Domain configuration.
- Database deployment.
- Redis/Valkey deployment, if applicable.
- Storage paths.
- Backup strategy.
- Existing server instances.

The production environment has previously included an Oracle Ubuntu ARM64 server and Docker-based deployments, but these details must be verified rather than assumed to remain current.

The design must support independent deployment and rollback of the custom frontend or extensions wherever the architecture allows.

Do not:
- Reset the database.
- Delete existing instances.
- Replace Wings unnecessarily.
- Reinstall Calagopus without justification.
- Expose internal services publicly without a security review.
- Break the existing panel as a side effect of deployment.

Document a safe deployment and rollback strategy.

---

# 15. Required output: plan.md

The primary deliverable must be a comprehensive `plan.md`.

This is not a short project overview.

It must be detailed enough that another experienced developer can use it as the technical blueprint for implementation without having to rediscover the architecture.

Use the following structure:

1. Executive summary.
2. Project goals and non-goals.
3. Existing Calagopus architecture.
4. Repository and version inventory.
5. Current infrastructure inventory.
6. Existing functionality and API inventory.
7. Extension system analysis.
8. Architectural decisions.
9. Proposed system architecture.
10. Frontend architecture.
11. Rust backend architecture.
12. API integration specification.
13. Authentication and authorization.
14. Database and data ownership.
15. Instance management.
16. Instance provisioning lifecycle.
17. First-time setup wizard.
18. Filesystem architecture.
19. Console implementation.
20. File manager implementation.
21. Player management.
22. Server properties.
23. Backups.
24. Databases.
25. Schedules.
26. Users and permissions.
27. Network and allocations.
28. Startup configuration.
29. Marketplace architecture.
30. Design system and component architecture.
31. Responsive behavior.
32. Security threat model.
33. Error handling and recovery.
34. Deployment architecture.
35. Migration and rollback.
36. Testing strategy.
37. Logging and monitoring.
38. Performance considerations.
39. Implementation roadmap.
40. Acceptance criteria.
41. Risks and unresolved questions.
42. Future extensibility.

For each feature, include:

- Purpose.
- User workflows.
- UI components.
- Frontend architecture.
- Backend architecture.
- Relevant Calagopus APIs.
- Database requirements.
- Permissions.
- Validation.
- Error states.
- Security considerations.
- Tests.
- Acceptance criteria.

Include diagrams where useful:

- System architecture.
- Request lifecycle.
- Server provisioning lifecycle.
- First-run wizard state machine.
- Filesystem structure.
- Authentication and authorization flow.
- Deployment topology.

Use Mermaid diagrams when appropriate.

Include actual technical examples where they clarify the design:
- API requests and responses.
- Rust interface examples.
- TypeScript types.
- Database schemas.
- Filesystem layouts.
- State diagrams.

Clearly distinguish verified facts from proposed designs and assumptions.

---

# 16. Implementation roadmap

Divide implementation into independently testable phases.

Suggested structure:

### Phase 0 — Repository and infrastructure discovery
Understand Calagopus, its extension system, the deployment, and existing functionality.

### Phase 1 — Technical specification
Finalize the architecture, integration strategy, API contracts, data model, and security model.

### Phase 2 — Frontend foundation
Establish the custom UI, design system, routing, state management, API integration, and authentication.

### Phase 3 — Calagopus integration
Implement the necessary extensions and connect the frontend to actual server-management functionality.

### Phase 4 — Core management
Implement dashboard, instance overview, console, lifecycle controls, and resource monitoring.

### Phase 5 — Instance manager
Implement instance listing, creation, configuration, and provisioning.

### Phase 6 — First-time setup wizard
Implement the blocking initial setup flow with backend-enforced access restrictions.

### Phase 7 — Management modules
Implement files, players, properties, backups, databases, schedules, users, network, and startup.

### Phase 8 — Marketplace
Implement the provider abstraction and initial integrations, if technically feasible.

### Phase 9 — Testing and hardening
Security testing, integration testing, performance testing, and recovery testing.

### Phase 10 — Production deployment
Deploy safely, verify compatibility, and preserve a rollback path.

For each phase, specify:
- Objectives.
- Dependencies.
- Files or modules likely to be affected.
- Required APIs.
- Tasks.
- Tests.
- Deliverables.
- Completion criteria.

Adjust the phases based on what you discover in Calagopus.

---

# 17. Research standards

Follow these rules throughout the investigation:

1. Inspect the actual repository before making architectural recommendations.
2. Use official Calagopus documentation and source code as primary sources.
3. Reference specific files, modules, functions, types, and interfaces wherever possible.
4. Record the repository commit or version used for the investigation.
5. Do not fabricate APIs, functions, data structures, or extension capabilities.
6. Do not assume Calagopus works like Pterodactyl or Pelican.
7. Do not assume that an implementation detail from another panel applies to Calagopus.
8. Explicitly identify uncertainty.
9. Explain trade-offs behind important decisions.
10. Prefer the smallest maintainable solution that integrates cleanly with Calagopus.

If you cannot access part of the repository or documentation, clearly state what you could not inspect and what information is needed.

Do not silently fill gaps with assumptions.

---

# 18. Final instructions

Your first task is research and planning only.

**Do not implement anything yet.**

Do not:
- Modify application source code.
- Create migrations.
- Change infrastructure.
- Install dependencies.
- Deploy services.
- Delete or move existing files.
- Change existing Calagopus configuration.

You may create the requested `plan.md` and supporting research notes.

Before finishing:

1. Verify that the plan covers the complete feature scope.
2. Verify that every proposed integration is grounded in actual Calagopus capabilities or explicitly marked as requiring development.
3. Identify architectural decisions that need my approval.
4. List unresolved questions.
5. Highlight any proposed feature that conflicts with Calagopus's design.
6. Provide a recommended implementation order.

The final result should be a professional, detailed technical specification — not a generic project proposal.

**The goal is to build our custom panel as a natural extension of Calagopus while preserving its underlying infrastructure and existing functionality.**