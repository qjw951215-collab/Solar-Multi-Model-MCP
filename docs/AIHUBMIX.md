# AIHubMix opt-in consolidation

Solar retains existing logical route IDs, per-model switches and media consent flows. The private Worker administrator may configure an AIHubMix key in **API 密钥管理**. Use a dedicated, model-allowlisted key, with the provider's automatic top-up disabled. This is not enabled for public BYOK installations unless the owner explicitly configures and verifies it.

The owner-triggered test groups send one fixed, non-sensitive short question per candidate (128 max output tokens; no retries). Paid models may consume account balance. Only a successful same-model response replaces the existing text route. Failed or untested candidates remain on their original provider. Paid SiliconFlow models retain precedence, followed by verified paid AIHubMix routes, then free routes. Free-only AIHubMix IDs are checked against the provider's current anonymous zero-price catalog before generation.

Old provider keys are not revoked or erased automatically; providers without remaining text routes are archived rather than displayed as active. Existing media requests keep their existing authorized transport. Disabling AIHubMix restores old routes; changing the key requires fresh verification. The dashboard displays actual provider and model IDs.

No automatic recharge or model catalog substitution. Official balance observations use the owner-private official quota snapshot, optionally updated through the read-only account endpoint after successful owner verification. See [activation and verification](OFFICIAL-QUOTAS.md#optional-account-balance-synchronization). No inference is performed by quota monitoring.
