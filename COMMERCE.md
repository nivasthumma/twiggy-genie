# Commerce API walkthrough

Run npm start after seeding. Use the README evaluator example with Bengaluru
and keep the session active until the demo ends. Every route below needs
Authorization: Bearer <token>. All amounts are whole rupees, without fees.

| Method | Path | Inputs and behavior |
| --- | --- | --- |
| GET | /api/restaurants | Open restaurants matching the profile and filters |
| GET | /api/restaurants/:id/menu | Same filters. A closed restaurant returns is_open false and no available dishes |
| GET | /api/cart | Current lines, eligibility, total, version, ETA and approval flags |
| POST | /api/cart/items | dish_id and optional quantity, defaults to one and increments existing lines |
| PUT | /api/cart/items/:id | quantity replaces the current count, range 1–99 |
| DELETE | /api/cart/items/:id | Remove the specified dish |
| POST | /api/orders/preview | Empty object. Returns cart, confirmation_id and expires_at |
| POST | /api/orders | confirmation_id and confirmed true. Returns 201 and order ID |
| GET | /api/orders/:id | Current simulated status and purchased items |
| POST | /api/orders/:id/cancel | Empty object. Allowed while placed or accepted |

Query example: `/api/restaurants?cuisine=South%20Indian&veg=true&max_price=350&min_rating=4&max_eta=30&min_spice=2&q=dosa`.
The price ceiling applies to one dish and the rating floor to the restaurant.
Every matching dish passes all filters together. Restaurant price and ETA
are separate minima across matching dishes. Choose a specific dish from
the menu for a precise quote. A false veg filter removes only the extra
vegetarian filter. Profile rules still apply.

## PowerShell demo

With a fresh Bengaluru veg evaluator, peanut allergy and budget 500,
run the following after creating $base and $headers from the README.

```powershell
$opts = @{Headers=$headers; ContentType='application/json'}
Invoke-RestMethod @opts "$base/restaurants/R001/menu?q=mysore"
Invoke-RestMethod @opts "$base/cart/items" -Method Post -Body '{"dish_id":"D0001"}'
$preview = Invoke-RestMethod @opts "$base/orders/preview" -Method Post -Body '{}'
$preview
```

Review the ₹343 item first. After approving the simulated order, run

```powershell
$body = @{confirmation_id=$preview.confirmation_id; confirmed=$true} | ConvertTo-Json
$order = Invoke-RestMethod @opts "$base/orders" -Method Post -Body $body
Invoke-RestMethod @opts "$base/orders/$($order.id)"
```

## Design decisions to explain

1. Search starts with the authenticated city. Menus use structured dish fields
   and omit restaurant descriptions. The dataset is small enough to filter
   one city's dishes in memory. At higher scale push filters into indexed SQL.
   Dietary rules use veg_type, jain_friendly and supplied allergen tags.
   Unrecognized profile allergens block eligibility. Source labels do not
   establish real-world food safety.
2. Haversine distance uses a 6,371 km Earth radius. Round up travel minutes
   at a constant 25 km/h and add prep minutes. Without coordinates, use the
   mean restaurant coordinates in the city and flag estimated_location.
   A one-restaurant cart uses the slowest dish assuming parallel preparation.
3. Cart edits lock the customer's records, check availability and safety and
   increment the version. A failed edit rolls back. Removal remains available
   when a changed profile makes a dish ineligible.
4. Preview stores a snapshot for five minutes. Checkout checks ownership,
   version, expiry, current prices, availability and the snapshot again.
   Above budget require approve_budget true. Above ₹2,000 also require
   confirm_high_value true. The calling UI or agent must collect separate
   approval before sending that flag. The API cannot establish human intent.
5. Consuming the preview, recording price snapshots, creating the order and
   clearing the cart commit together. On failure the transaction rolls back.
   Unique confirmation IDs on orders provide another duplicate-order check.
6. Tracking uses database time. Every 30 seconds advances one simulated
   stage from PLACED to ACCEPTED, PREPARING, OUT_FOR_DELIVERY and DELIVERED.
   Tracking and cancellation compute and save progress on access. An untouched
   database row can lag until read. Cancellation is terminal. No worker or
   long-running timer is required. The accelerated simulator is independent of ETA.

## Vercel deployment plan

Use a dedicated PostgreSQL database. Set DATABASE_URL privately to the
provider's pooled TLS connection string. From a trusted shell with that
environment variable and the cached ZIP, run `npm run seed:hosted` once.
This writes the schema and fixtures. Keep these tables private to the server.
Set the same variable in Vercel. The function in api/index.ts uses pg and
reuses its pool. Local npm start still uses PGlite. Do not upload .local,
the ZIP, or environment files. Test a preview deployment with a fresh
evaluator before submitting. The protocol test runs locally and does not
verify Vercel rewrites, production TLS or distributed concurrency.

See [Phase 5](GUARDRAILS.md) for the current approval sequence and limits.
