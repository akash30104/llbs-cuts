# Custom Domain Setup for LLBS Cuts Website

By default, `.github/workflows/deploy-website.yml` deploys to:
`https://akash30104.github.io/llbs-cuts/`

To attach a custom domain (for example `llbscuts.com` or `www.llbscuts.com`):

1. **Add the `CNAME` file**:
   Create `website/public/CNAME` containing your domain on a single line:
   ```text
   llbscuts.com
   ```
   Also update `siteUrl` in `website/src/content.ts` and `website/public/sitemap.xml` + `robots.txt`.

2. **Configure DNS at your domain registrar**:
   - **Apex domain (`llbscuts.com`)**: add four `A` records pointing to GitHub Pages:
     - `185.199.108.153`
     - `185.199.109.153`
     - `185.199.110.153`
     - `185.199.111.153`
   - **Subdomain (`www.llbscuts.com`)**: add a `CNAME` record pointing to:
     - `akash30104.github.io`

3. **Enable HTTPS in GitHub**:
   In GitHub repository **Settings → Pages**, verify your custom domain and check **Enforce HTTPS** once DNS propagates.
