import { createBrowserRouter, Link, useRouteError } from "react-router";
import { LandingPage } from "./routes/LandingPage";

function RouteError() {
  console.error("[outpace] page error", useRouteError());
  return (
    <section className="compose" role="alert">
      <h1>Something went wrong on this page.</h1>
      <p className="sub">Your positions on Phoenix aren't affected. <Link to="/matchups">Go to matchups</Link> or reload.</p>
    </section>
  );
}

// The landing page loads on its own. The app (shell, watchers and the Phoenix trading code) arrives with its first
// route, so visitors who only read about Outpace never download it.
const page = <T,>(load: () => Promise<T>, pick: (m: T) => React.ComponentType) => async () => ({ Component: pick(await load()) });

export const routes = [
  { path: "/", element: <LandingPage />, errorElement: <RouteError /> },
  {
    lazy: page(() => import("../components/layout/AppShell"), (m) => m.AppShell), errorElement: <RouteError />,
    children: [
      { path: "matchups", lazy: page(() => import("./routes/MatchupsPage"), (m) => m.MatchupsPage) },
      { path: "trade", lazy: page(() => import("./routes/TradeBuilderPage"), (m) => m.TradeBuilderPage) },
      { path: "trade/:long/:short", lazy: page(() => import("./routes/TradePage"), (m) => m.TradePage) },
      { path: "portfolio", lazy: page(() => import("./routes/PortfolioPage"), (m) => m.PortfolioPage) },
      { path: "how-it-works", lazy: page(() => import("./routes/HowItWorksPage"), (m) => m.HowItWorksPage) },
      { path: "*", lazy: page(() => import("./routes/NotFoundPage"), (m) => m.NotFoundPage) },
    ],
  },
];

export const router = createBrowserRouter(routes);
