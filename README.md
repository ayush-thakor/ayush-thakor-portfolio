# Ayush Thakor — portfolio

Black-and-white, recruiter-focused portfolio built with Next.js App Router, TypeScript, and static export. It uses Next.js 16.5.0 and React 19.2.9.

## Edit content

Edit `data/resume.ts`. Page content, recruiter summary, metadata, and Person JSON-LD read from this source. Add project and social links only when you have verified URLs to share.

## Resume PDF

Replace `public/resume.pdf` with the current PDF, keeping the filename.

## Binary portrait

Replace `public/portrait.jpg` with the new portrait, then run `npm run bake:portrait` to regenerate `data/portrait-grid.json`. The baked grid is what the hero loads immediately; the original photo is also used for the accessible fallback. The build script rotates camera photos, keeps a face-first 4:5 crop, and downsamples the image. Visitor uploads are processed in a browser worker and stay on the visitor's device.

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

Static output is written to `out/`. GitHub Pages is configured for `https://ayush-thakor.github.io/ayush-thakor-portfolio/` and deploys the prebuilt `ayush-thakor-portfolio.zip` archive. Before pushing a site change, rebuild that archive from PowerShell:

```powershell
$env:NEXT_PUBLIC_SITE_URL = "https://ayush-thakor.github.io"
$env:NEXT_PUBLIC_BASE_PATH = "/ayush-thakor-portfolio"
npm run build
Compress-Archive -Path out -DestinationPath ayush-thakor-portfolio.zip -Force
git add .
git commit -m "Update Pages export"
git push origin main
```

In repository settings, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. For a different domain or host, set `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_BASE_PATH` before building. Vercel detects Next.js automatically. Netlify uses [`netlify.toml`](netlify.toml); Cloudflare Pages uses [`wrangler.toml`](wrangler.toml) with `out` as the build output.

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

Add verified project and social URLs when available; run Lighthouse; inspect OG preview; check 375px, 768px, and 1440px widths; verify all links, resume download, keyboard navigation, reduced motion, custom domain, HTTPS, and host redirect.
