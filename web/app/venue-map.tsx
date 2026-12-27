import L from "leaflet";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, LocateFixed } from "lucide-react";
import type { Restaurant } from "./discover";
import { money } from "./api";

export default function VenueMap({
  places,
  focused,
  focus,
  radius,
  visit,
}: {
  places: Restaurant[];
  focused: string;
  focus: (id: string) => void;
  radius: number;
  visit: (r: Restaurant) => void;
}) {
  const container = useRef<HTMLDivElement>(null),
    view = useRef<L.Map | null>(null),
    fit = useRef<() => void>(() => {}),
    markers = useRef(new Map<string, L.Marker>());
  const [offline, report] = useState(false);
  const index = Math.max(
      0,
      places.findIndex((r) => r.id === focused),
    ),
    active = places[index];
  useEffect(() => {
    const node = container.current!;
    const map = L.map(node, {
      attributionControl: false,
      zoomControl: false,
      minZoom: 2,
      maxZoom: 18,
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
    });
    view.current = map;
    L.control.zoom({ position: "topleft" }).addTo(map);
    L.control.attribution({ prefix: false }).addTo(map);
    report(false);
    const tiles = L.tileLayer(
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        referrerPolicy: "origin",
        maxZoom: 18,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
      },
    );
    tiles.on("tileerror", () => report(true)).addTo(map);
    const center = places[0].origin;
    const bounds = L.latLngBounds([center, ...places]);
    if (radius) {
      L.circle(center, {
        radius: radius * 1000,
        color: "#08726b",
        weight: 2,
        dashArray: "6 5",
        fillColor: "#06b89a",
        fillOpacity: 0.12,
        className: "deliveryRing",
      }).addTo(map);
      bounds.extend(L.latLng(center).toBounds(radius * 2000));
    }
    fit.current = () =>
      map.fitBounds(bounds, { padding: [50, 48], maxZoom: 15, animate: false });
    fit.current();
    L.marker(center, {
      interactive: false,
      keyboard: false,
      icon: L.divIcon({ className: "geoOrigin", iconSize: [16, 16] }),
    }).addTo(map);
    const pins = markers.current;
    for (const r of places) {
      const label = document.createElement("span");
      label.textContent = "\u2605 " + r.rating.toFixed(1) + " / " + r.eta + "m";
      const marker = L.marker(r, {
        title: r.name,
        icon: L.divIcon({
          className: "venuePin",
          html: label,
          iconSize: [92, 36],
          iconAnchor: [46, 36],
        }),
      }).addTo(map);
      const el = marker.getElement()!;
      el.setAttribute(
        "aria-label",
        r.name + ", " + r.rating + " stars, " + r.eta + " minutes",
      );
      marker.on("click", () => focus(r.id));
      el.onkeydown = (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          focus(r.id);
        }
      };
      pins.set(r.id, marker);
    }
    const observer = new ResizeObserver(() =>
      map.invalidateSize({ pan: false }),
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      pins.clear();
      map.remove();
      view.current = null;
    };
  }, [places, radius, focus]);
  useEffect(() => {
    const map = view.current!;
    const update = () => {
      const occupied: L.Point[] = [];
      for (const r of [active, ...places.filter((p) => p !== active)]) {
        const pin = markers.current.get(r.id)!;
        const el = pin.getElement()!,
          point = map.latLngToContainerPoint(r);
        const crowded = occupied.some(
          (p) => Math.abs(p.x - point.x) < 96 && Math.abs(p.y - point.y) < 40,
        );
        if (!crowded) occupied.push(point);
        el.classList.toggle("compactPin", crowded);
        el.setAttribute("aria-pressed", String(active === r));
        pin.setZIndexOffset(active === r ? 3000 : 0);
      }
    };
    update();
    map.on("zoomend", update);
    map.panInside(active, { padding: [56, 50], animate: false });
    return () => {
      map.off("zoomend", update);
    };
  }, [active, places, radius]);
  const step = (n: number) =>
    focus(places[(index + n + places.length) % places.length].id);
  return (
    <section className="geoPanel" aria-label="Restaurant map">
      <div className="geoFrame">
        <div
          className="streetMap"
          ref={container}
          aria-label="Zoom or drag to explore restaurants"
        />
        <button
          className="fitGeo"
          aria-label="Fit all restaurants"
          onClick={() => fit.current()}
        >
          <LocateFixed />
        </button>
      </div>
      <div className="geoCard">
        <div className="between">
          <button
            aria-label="Previous restaurant"
            disabled={places.length === 1}
            onClick={() => step(-1)}
          >
            <ChevronLeft />
          </button>
          <div aria-live="polite">
            <small>
              {index + 1} / {places.length} &middot; {active.cuisine}
            </small>
            <strong>{active.name}</strong>
          </div>
          <button
            aria-label="Next restaurant"
            disabled={places.length === 1}
            onClick={() => step(1)}
          >
            <ChevronRight />
          </button>
        </div>
        <div className="geoFacts">
          &#9733; {active.rating} &middot; {active.distance_km.toFixed(1)} km
          &middot; {active.eta} min &middot; From {money(active.min_price)}
        </div>
        <button className="primary" onClick={() => visit(active)}>
          View menu
        </button>
      </div>
      <small>
        {offline && "Some streets are unavailable. "}Blue dot ={" "}
        {active.estimated_location
          ? "estimated city centre"
          : "saved coordinates"}
        . Straight-line distances and simulated delivery estimates. Zoom in for
        more labels.
      </small>
    </section>
  );
}
