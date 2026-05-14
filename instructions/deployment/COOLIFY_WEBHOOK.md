# Coolify Automatic Deploy

This project uses GitHub Actions as the GitHub -> Coolify webhook layer.

## Flow

- Push to `dev` deploys the staging app.
- Push to `main` deploys the production app.
- Manual deploy is available from GitHub Actions with `workflow_dispatch`.

The workflow builds and pushes one Docker image to GitHub Container Registry:

```text
ghcr.io/samirggbb-arch/rielt-crm:staging
ghcr.io/samirggbb-arch/rielt-crm:latest
```

After the image is pushed, GitHub Actions calls the Coolify deploy API for the selected environment.

## Required GitHub Environments

Create two GitHub environments in:

```text
Repository -> Settings -> Environments
```

Required environments:

```text
staging
production
```

Recommended: put the full Coolify deploy webhook URL into each environment:

```text
COOLIFY_DEPLOY_WEBHOOK
```

Use the staging deploy webhook URL in the `staging` environment and the production deploy webhook URL in the `production` environment.

Alternative: use the Coolify API token setup:

```text
COOLIFY_URL
COOLIFY_TOKEN
COOLIFY_APP_UUID
```

Example:

```text
COOLIFY_URL=https://coolify.example.com
COOLIFY_APP_UUID=<uuid of this environment's Coolify app>
```

Use the staging Coolify app UUID in the `staging` environment and the production Coolify app UUID in the `production` environment.

The workflow currently has fallback values for the existing Coolify URL and app UUIDs, so the minimum required API-token secret is:

```text
COOLIFY_TOKEN
```

For stricter separation, set `COOLIFY_URL`, `COOLIFY_TOKEN`, and `COOLIFY_APP_UUID` inside both GitHub environments and remove the fallback values from `.github/workflows/deploy.yml`.

If Coolify returns `401`, the workflow reached Coolify but the token is empty, expired, or does not have access to deploy the app. Using `COOLIFY_DEPLOY_WEBHOOK` avoids token/header mistakes because the full deploy URL is stored as one secret.

## Coolify Separation

Use two separate Coolify applications:

```text
rielt-crm-staging
rielt-crm-production
```

Staging should use:

```text
ghcr.io/samirggbb-arch/rielt-crm:staging
```

Production should use:

```text
ghcr.io/samirggbb-arch/rielt-crm:latest
```

Keep these separate per environment:

- domain
- database
- persistent volume
- Supabase project
- Telegram bot credentials
- Avito credentials
- JWT secret
- admin emails

Do not reuse production secrets in staging.

## Recommended Branch Rules

- Work and test on `dev`.
- Merge `dev` into `main` only after staging is verified.
- Add GitHub environment protection for `production` if manual approval is needed before prod deploys.

## Verification

After pushing to `dev` or `main`, check:

```text
GitHub -> Actions -> Build & Deploy
Coolify -> selected application -> Deployments
```

The final workflow step should call the Coolify deploy API successfully.
