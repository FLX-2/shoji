import { useState } from "react";
import { labelOf } from "../../runtime/src/models";
import type { Stack } from "../../runtime/src/stack";
import { sameStack } from "../stack/lock";
import { tierStack, TIERS, type Tier } from "../stack/tier";
import { modelName } from "../thread/fold";
import { ROUTE_NAMES, ROUTES, type Place, type Route, type RouteKind } from "../thread/route";
import { Menu, SEPARATOR, under, type MenuAt, type MenuEntry, type MenuGroup } from "./Menu";

/** The tiers, each with what it stands for and the model that would build on it from the stack picked for it, `name`. One that
 *  would run the task just as the stack does is left out, as Max is on a stack that already builds on its Plan model. */
export function qualityGroup(base: Stack | undefined, tier: Tier | null, onTier: (tier: Tier) => void, name: string = TIERS.balanced.is): MenuGroup {
  return {
    group: "Quality",
    items: (Object.keys(TIERS) as Tier[])
      .filter((id) => id === "balanced" || id === tier || !base || !sameStack(tierStack(base, id), base))
      .map((id) => ({
        label: TIERS[id].label,
        ...(base && { note: `${id === "balanced" ? name : TIERS[id].is}, ${modelName(tierStack(base, id).build.model)} builds` }),
        checked: tier === id,
        run: () => onTier(id),
      })),
  };
}

/** The routes a place offers, each with what it does in a few words. */
export function routeGroup(place: Place, route: RouteKind | undefined, onRoute: (kind: RouteKind) => void): MenuGroup {
  return {
    group: "Route",
    items: ROUTES[place].map((kind) => ({
      label: ROUTE_NAMES[kind].label,
      note: ROUTE_NAMES[kind].note,
      checked: kind === route,
      run: () => onRoute(kind),
    })),
  };
}

/** A route in the box: its name, and the model when the person named one for this message. */
export const routeSays = (route: Route) =>
  route.model ? `${ROUTE_NAMES[route.kind].label} on ${labelOf(route.model)}` : ROUTE_NAMES[route.kind].label;

/** How the message in the box is sent, in a few quiet words beside Send. They open the one menu that changes any
 *  of it. `picked` reads stronger: the person chose it, rather than Shoji guessing from the words. */
export function SendMenu({ says, title, picked, groups }: { says: string[]; title: string; picked: boolean; groups: MenuGroup[] }) {
  const [at, setAt] = useState<MenuAt | null>(null);
  return (
    <>
      <button
        type="button"
        className={picked ? "ctl how picked" : "ctl how"}
        aria-haspopup="menu"
        aria-expanded={!!at}
        aria-label={`How this is sent: ${says.join(", ")}`}
        title={title}
        onClick={(e) => setAt(at ? null : under(e.currentTarget))}
      >
        {says.join(" · ")}
        <svg className="dn" viewBox="0 0 12 12" aria-hidden="true">
          <path d="m3 4.5 3 3 3-3" />
        </svg>
      </button>
      {at && (
        <Menu
          at={at}
          label="How this is sent"
          items={groups.flatMap((g, i): MenuEntry[] => (i ? [SEPARATOR, g] : [g]))}
          onClose={() => setAt(null)}
        />
      )}
    </>
  );
}
