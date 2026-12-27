# Phase 28 | Restaurant map

Choose Discover, sort by Nearest and switch to Map. Set a delivery radius to draw the search circle. Tap a restaurant or use the previous and next controls. Select View menu, then Restaurants to return to the same search. The List button keeps the radius and sort.

The API uses the same great-circle distance calculation for restaurant distance and simulated travel time. ETA adds dish preparation time to travel at 25 km/h, rounded up to whole minutes. The restaurant marker uses the fastest eligible dish. A profile without coordinates uses the mean location of restaurants in that city. The radius is a discovery filter, not a checkout restriction or a real delivery guarantee.

The Leaflet view loads on demand. Its street layer requests visible tiles from OpenStreetMap with the site origin as referrer. The visible map area is therefore shared with the tile provider. Restaurant names and order details stay in the app. Without tiles, markers and radius controls still work on a grid. Fixture restaurants are fictional. The attribution link opens https://www.openstreetmap.org/copyright.
