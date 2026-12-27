# Collaborative ordering

## Try it in two separate browser profiles

1. In Genie chat choose Masala dosa. Open Group and optionally enter a hard cart cap. Create a link and copy it.
2. In a private window set the guest's profile preferences. Open the link in that same tab and choose View group menu. Check the restrictions before adding a dish. Repeat with another browser profile to see separate contributions.
3. Reopen Group in the host tab. Compare each subtotal with the shared total. Choose Review group checkout. Any subsequent guest change makes the preview stale. A fresh approval is needed and orders above INR 2,000 still need two.
4. Confirm the simulated order. The guest should see the invitation close. The link also expires after 30 minutes and the host can stop sharing.

## Implementation and limits

- db/008.sql adds group_shares keyed by host, member and dish, plus cleanup when a cart line disappears or the invitation changes. Apply this migration in the production schema and record version 8 in the same transaction before deploying. Hosted functions skip migrations.
- The authenticated POST /api/group/events stream sends only the current cart revision or a closure signal. It checks PostgreSQL approximately every 1.2 seconds, closes after 24 seconds and reconnects. The invitation key travels in the POST body. Clients fetch a fresh /api/group/menu snapshot on revision changes. The host's cart outside the modal continues its existing 2.5 second refresh.
- A guest addition locks the host cart, checks the current invitation and validates the dish against the host and adding guest. A shared dish may conflict with another participant. Each viewer sees individual warnings for their profile without publishing anyone's restrictions. Menu data does not establish kitchen cross-contact safety.
- The host's target is advisory unless a hard cap exists. An optional cap cannot exceed an earlier hard limit. It applies to the whole cart until checkout or reset. The add transaction updates the cart and guest share together. The browser cannot submit a different contributor identity or price.
- Guest numbers are anonymous labels in order of remaining contributions. The host owns unassigned portions. A host reduction consumes those first, then the newest guest shares. Replacing or stopping the invitation clears the contribution breakdown and retains dishes with the host. Totals describe the active cart only. Payments are simulated. A group link grants access to dish names and totals, so share privately.
