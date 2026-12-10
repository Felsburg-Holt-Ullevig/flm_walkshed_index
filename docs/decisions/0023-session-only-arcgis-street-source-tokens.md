# 0023. Session-only ArcGIS street-source tokens

Status: Accepted for experimental development
Date: 2026-12-10

## Context

[Decision 0017](0017-experimental-browser-walkshed-polygons.md) defines the FeatureServer street source. Secured ArcGIS test layers require a credential. The public preview is a static site and users supply their own access token when needed.

## Decision

- Accept the token in a separate masked field. Attach it only to HTTPS requests for the configured layer's metadata and its `/query` endpoint. Reject redirects on authenticated requests.
- Send the token in the `X-Esri-Authorization` bearer header. Use `cache: 'no-store'` and bypass service-worker caching. Authenticated street queries send query parameters in a POST body.
- Keep the token in page and worker memory for the current tab. Reloading or closing the page discards it. Saving a replacement or a blank token replaces or clears it, respectively. A credential change invalidates the worker's street cache. Save only the normalized layer address, without a query or fragment, in browser local storage.
- Keep token values out of application messages, logs and diagnostics. Authenticated request failures use controlled messages and status codes. Discard raw server error text and exception details for those requests. If a credential appears in captured debug output, redact it before sharing and revoke or replace it if it was exposed.

## Alternatives considered

- Query-string tokens can enter saved URLs, browser history and request logs.
- Persisting a token across reloads leaves a credential on the device after the session ends.
- A credential proxy adds a backend and a separate trust boundary to the static preview.

## Consequences

Users must reenter a valid token after reloading. The configured street server receives the credential and the areas requested for analysis. Browser network inspection can expose request headers to the person inspecting the session. Shared diagnostics must omit authorization headers.

## Revisit when

Production authentication, delegated sign-in, a credential broker or persistent project sharing is proposed.
