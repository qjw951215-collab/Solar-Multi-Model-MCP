# Native model management (optional, owner-controlled)
 
The existing private Hub-to-model named binding retains its configuration/health-only overview and read-only metadata details. The optional XT detail projection contains aggregate active connection-code count, newest creation timestamp, compatibility mode and app release version/build/size only; it never returns code IDs, labels, raw credentials, credential hashes or private download links.
 
Existing human protection is unchanged. An independent model service login may be directed to a fixed tab at `/sso/login?view=models|tasks|balance|history|access|settings|providers`; no arbitrary redirect/URL is accepted, and the view enum is bound into the existing encrypted OIDC transaction. The same issuer, audience, subject, nonce, PKCE, state and owner session are verified before navigation.
 
## One-operation route setting intents (disabled by default)
 
`JT_NATIVE_MODEL_INTENTS_ENABLED=true` on this service is separately required in addition to the existing owner-pinned native model admin capability. The Hub must independently enable its matching feature and bind this exact deployed service. Apply migration `0021_native_model_route_intents.sql` to the existing D1 database before enabling; it only creates an intent table/index and does not edit any current route or credential.
 
- The overview returns an optional exact revision and route-intent availability only after the local intent table can be read.
- `prepareRouteIntent(proof,{route_id,enabled,confirm_tier,revision,request_id})`: a fixed `models:route:prepare` proof includes a SHA-256 base64url hash of exact sorted top-level JSON arguments. Stable UUID request IDs are idempotent. This records a bounded 10-minute pending intent only; no model route, provider, billing or inference is changed.
- `routeIntentStatus(proof,{id})`: fixed `models:route:status` read proof; returns only the exact request metadata and current state. Poll the original intent, never automatically create another.
- Only the independent model-owner confirmation page, opened with its real owner session, exact Origin and session-bound CSRF, can approve or deny a pending request. Framing is forbidden. Approval atomically checks the original route revision and exact requested fields; stale, expired, cancelled/denied or repeated actions never change the route. No credential is transmitted, no provider API called and no recharge.
 
Provider credentials, app connection-code issue/revoke and existing advanced settings continue through their original protected owner routes. No generic write or remote-proxy capability is added.
