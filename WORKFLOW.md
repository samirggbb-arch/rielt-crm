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
# → auto deploys to test.evometr.ru
```
