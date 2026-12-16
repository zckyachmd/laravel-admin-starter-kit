# Account identifier and password policy

The sign-in form accepts an email address or the optional account username. Password recovery uses the account email.

- `api/app/Rules/AccountEmail.php` composes Laravel’s standard email rules in a custom validation rule: a required RFC-valid string, up to 254 characters. Recovery keeps its existing validation order and shares the same email limits.
- `api/app/Rules/NewAccountPassword.php` extends Laravel's password rule for new credentials: at least 8 characters. First-admin/account creation, password changes and recovery use it.
- `api/app/Rules/BcryptPasswordInput.php` rejects passwords over 72 UTF-8 bytes or containing a NUL. The new password minimum does not apply to existing sign-in or current-password proof.

When changing the rules, verify first-admin setup, existing sign-in, password change and recovery. Keep the configured minimum within bcrypt's byte limit and avoid weakening the email length and format checks.

## Account display timezone

Account preferences store an optional IANA timezone for display, independent of language.
An unset value or explicit `null` means follow the device; omitting `timezone` from a preference
update preserves it. The preference read and authorized session bootstrap return this value.
It does not change the server timezone, UTC database timestamps, audit records, or exports.

## Profile avatar

An authenticated session with the existing own-account permission can fetch, replace,
or remove its own avatar at `/api/v1/account/avatar`. The image is account-specific, not
team-specific, and is not shown in other users' directory responses. GET returns a
private PNG or 404 (render the initials fallback); POST accepts multipart `avatar`;
DELETE is idempotent. A successful write returns 204. Use the normal XSRF header for
writes and bind any operation originating in the account UI to the current identity
with `X-Expected-Account`. This route is not cacheable by the PWA.

The server accepts up to 768 KiB of JPEG, PNG or WebP only, checks the file type,
dimensions (4096 px per side and 4,194,304 total pixels) and decoder, center-crops the
first decoded frame, then stores only a 256 × 256 PNG without the input metadata, original
file or name. The UI should apply orientation when preparing a preview/crop if desired
(the server does not apply EXIF orientation). SVG and remotely hosted image URLs are not
accepted. The browser crop dialog can select a local source up to 5 MB, but should
crop, resize and encode it locally before submitting. The API limit remains 768 KiB
for all callers; a raw 5 MB upload is not accepted. The browser UI is not part of this
backend change. This keeps a normal multipart upload within Nginx's default 1 MiB
request cap and PHP's default 2 MiB upload cap. Configure any outer proxy to allow the
normalized multipart upload.

The Docker PHP stage includes GD with JPEG, PNG and WebP support. Non-Docker runtimes
must install the same GD codecs. Build new images when deploying this change; no
database reset is needed. Avatars use `FILESYSTEM_DISK` with the
`account-avatars/` prefix. Use only the private `local` disk or a private S3
bucket; the API rejects the public disk. Persist the disk alongside the database,
outside the public storage link. Multi-replica installations share it. If private file cleanup fails after a
successful replacement/removal, the obsolete file is no longer reachable through the
API; operators should investigate the cleanup warning and reconcile unreferenced files
when writes are paused. Restore a matching private storage backup on rollback.


### Avatar storage cutover

Existing S3 avatars already use `account-avatars/<key>.png`; no S3 move is
needed if the bucket stays the same. For local upgrades, pause avatar writes
and back up storage, then **copy** the old avatar PNG files from
`api/storage/app/account-avatars/` into
`api/storage/app/private/account-avatars/`, preserving filenames and
restricting permissions to the API runtime. If switching from local to S3,
copy those same files to the private bucket's `account-avatars/` prefix
before changing `FILESYSTEM_DISK`. Verify referenced avatars are readable on
the target disk before resuming writes. Retain the original copy until
rollback is no longer needed; no automatic move or public fallback is used.
