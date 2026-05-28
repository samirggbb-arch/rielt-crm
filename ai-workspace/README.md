# AI Workspace

Non-runtime materials for AI agents working on RieltCRM.

Nothing in this folder affects the running application.

---

## Structure

```
ai-workspace/
├── chats/           Raw or summarised conversation logs with agents
├── prompts/         Reusable prompt templates and system instructions
├── audits/          Agent-produced audit reports (security, ownership, QA)
├── tasks-drafts/    Task drafts before they are moved to /tasks/
├── decisions/       Architectural and product decision records
└── agent-training/  Examples, corrections and feedback used to shape agent behaviour
```

---

## Rules

- Files here are documentation only.
- Do not import or require anything from this folder in runtime code.
- Do not store secrets, tokens or credentials here.
- Prefer markdown for all documents.
- File names should be descriptive and lowercase with hyphens.

---

## Relationship to other folders

| Folder | Relationship |
|---|---|
| `/tasks/` | Finalised implementation tasks ready for agents to execute |
| `/instructions/` | Agent instruction files and completed audit reports |
| `AGENTS.md` | Root-level rules all agents must read first |
| `ai-workspace/tasks-drafts/` | Drafts that may graduate to `/tasks/` |
| `ai-workspace/audits/` | Draft audits that may graduate to `/instructions/audits/` |
