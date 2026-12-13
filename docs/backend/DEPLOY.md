# Deploying the backend

## Cloudflare R2 (admin media uploads)

The admin uploads images from the browser straight to R2 with a short-lived signed URL (`POST /api/admin/media/presign`), then asks the server to verify the object (`POST /api/admin/media/finalize`). Verified images are shown from the bucket's public domain (`R2_PUBLIC_BASE_URL`).

### Variables

| Variable | What it is |
|---|---|
| `R2_ACCOUNT_ID` | The Cloudflare account id; the S3 endpoint is `https://<account>.r2.cloudflarestorage.com`. |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | An R2 API token limited to **Object Read & Write on this one bucket**. Not an account-wide key. |
| `R2_BUCKET` | The bucket name. |
| `R2_PUBLIC_BASE_URL` | The bucket's public domain (a custom domain on the bucket, or its `r2.dev` URL). Objects are `media/<year>/<uuid>.<ext>`. |

### CORS on the bucket

The browser's `PUT` goes to the R2 endpoint, a different origin from the site, so the bucket needs a CORS rule that allows exactly that and nothing more. In the Cloudflare dashboard, R2, the bucket, Settings, CORS policy:

```json
[
  {
    "AllowedOrigins": ["https://savriol.com"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 3600
  }
]
```

Use the value of `APP_URL` for the origin (and add `http://localhost:3000` only on a development bucket). No `GET` is needed: the public domain serves the images, and the server reads objects back over the S3 API, not through the browser. Do not use `"*"` for origins or headers.

### Public access

Only the `media/` prefix is meant to be public. Anything the server rejects is deleted from the bucket, and a pending upload that is never finalized is an orphan with no link to it; a lifecycle rule that deletes objects older than a day under `media/` that are not referenced is a sensible clean-up for a later step.

### Content Security Policy

`next.config.ts` adds the S3 endpoint to `connect-src` and the public domain to `img-src` and to `images.remotePatterns` (`/media/**`), reading `R2_ACCOUNT_ID` and `R2_PUBLIC_BASE_URL` from the environment at build time. Change either variable and the site has to be rebuilt.

### What the server checks

Nothing the browser declares is believed. `finalize` reads the object back and checks: the size R2 reports equals the declared size and is at most 8 MiB; the file's magic bytes say AVIF, WebP, PNG or JPEG and match the declared type; the SHA-256 of the bytes matches the one the browser sent (when it sent one); the image header has a width and a height. Any failure deletes the object, marks the asset `rejected` and answers 400.
