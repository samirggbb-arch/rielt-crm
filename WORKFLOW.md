# Development Workflow

## Making changes:
```bash
git checkout dev
# make changes
git add .
git commit -m "feat: description"
git push origin dev
# → auto deploys to staging.evometr.ru
# → TEST HERE
```

## Releasing to production:
```bash
git checkout main
git merge dev
git push origin main
# → auto deploys to comisio.ru (production)
```

> Never force-push `main`; merge `dev → main` only with explicit product owner approval. Staging is `staging.evometr.ru` (not `test.evometr.ru`).
