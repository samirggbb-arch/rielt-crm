# Task 001: Prepare project for AI-agent development

## Goal

Prepare RieltCRM for safer AI-agent development by adding project rules, agent instructions and task workflow documentation.

## Business value

The project is growing quickly: backend, frontend, Telegram bot, Avito integration, Claude parsing and Prisma/Supabase hybrid data layer.

AI agents must have clear rules so they do not break auth, data ownership, integrations or production config.

## Scope

Allowed:
- AGENTS.md
- /tasks/README.md
- /instructions/product-builder-agent.md
- /instructions/backend-stabilizer-agent.md
- /instructions/qa-agent.md
- /instructions/integration-architect-agent.md

Forbidden:
- backend runtime code
- frontend runtime code
- telegram-bot runtime code
- Prisma schema
- Supabase migrations
- env files
- package.json

## Requirements

Create documentation/instruction files only.

Files must describe:
- project structure
- agent rules
- protected areas
- backend rules
- frontend rules
- Telegram rules
- Avito rules
- testing rules
- task workflow
- QA workflow

## Acceptance criteria

- AGENTS.md exists in project root.
- /tasks/README.md exists.
- /instructions folder contains agent instruction files.
- No application logic is changed.
- No dependencies are installed.
- No env or schema files are changed.

## Implementation instructions

1. Inspect current project structure.
2. Confirm folders exist.
3. Create missing documentation files.
4. Do not edit app logic.
5. Summarize created files.

## Manual testing

Check that files exist:

```bash
ls
ls tasks
ls instructions