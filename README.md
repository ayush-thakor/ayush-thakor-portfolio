# Ayush Thakor — portfolio

Black-and-white, recruiter-focused portfolio built with Next.js App Router, TypeScript, and static export. It uses Next.js 16.5.0 and React 19.2.9.

## Edit content

Edit `data/resume.ts`. Page content, recruiter summary, metadata, and Person JSON-LD read from this source. Replace visible TODO values with verified links and availability.

## Resume PDF

Replace `public/resume.pdf` with the current PDF, keeping the filename.

## Run locally

```bash
npm install
npm run dev
```

## Lint and build

```bash
npm run lint
npm run build
```

Static output is written to `out/`. Set `NEXT_PUBLIC_SITE_URL` to your real canonical URL (for example, `https://your-domain.com`) in the deployment environment before building; it supplies the Open Graph image origin, sitemap, and robots sitemap. The current fallback is deliberately invalid and must be replaced. Vercel detects Next.js automatically. Netlify uses [`netlify.toml`](netlify.toml); Cloudflare Pages uses [`wrangler.toml`](wrangler.toml) with `out` as the build output. GitHub Pages deployment is configured in `.github/workflows/pages.yml`; add `NEXT_PUBLIC_SITE_URL` as a repository variable and, for a project site, set `basePath` and `assetPrefix` to `/repo` in `next.config.ts`.

## Vercel and custom domain

Push the repository, import it in Vercel, and add your domain in Project Settings → Domains. Add the DNS records shown by Vercel at your registrar. After verification and HTTPS issuance, set the preferred host as primary and redirect the other host (www or apex) to it. Vercel deploys `main` and creates preview deployments for pull requests.

```bash
git init
git add .
git commit -m "Build Ayush Thakor portfolio"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```

## Before launch

Replace TODO URLs and availability; run Lighthouse; inspect OG preview; check 375px, 768px, and 1440px widths; verify all links, resume download, keyboard navigation, reduced motion, custom domain, HTTPS, and host redirect.
