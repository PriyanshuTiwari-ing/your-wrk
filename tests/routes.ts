/** Every route from docs/upgrade/INVENTORY.md. The last one is a deliberate 404. */
export const routes = [
  { name: "home", path: "/", status: 200 },
  { name: "work-editorial-storefront", path: "/work/editorial-storefront", status: 200 },
  { name: "work-operations-dashboard", path: "/work/operations-dashboard", status: 200 },
  { name: "work-support-triage-agent", path: "/work/support-triage-agent", status: 200 },
  { name: "not-found", path: "/this-route-does-not-exist", status: 404 },
] as const;
