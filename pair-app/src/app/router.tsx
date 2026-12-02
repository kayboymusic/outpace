import { createBrowserRouter, Link, useRouteError } from "react-router";
import { AppShell } from "../components/layout/AppShell";
import { HowItWorksPage } from "./routes/HowItWorksPage";
import { MatchupsPage } from "./routes/MatchupsPage";
import { NotFoundPage } from "./routes/NotFoundPage";
import { PortfolioPage } from "./routes/PortfolioPage";
import { TradeBuilderPage } from "./routes/TradeBuilderPage";
import { TradePage } from "./routes/TradePage";

function RouteError() {
  console.error("[outpace] page error", useRouteError());
  return (
    <section className="compose" role="alert">
      <h1>Something went wrong on this page.</h1>
      <p className="sub">Your positions on Phoenix aren't affected. <Link to="/">Go to matchups</Link> or reload.</p>
    </section>
  );
}

export const routes = [
  {
    path: "/", element: <AppShell />, errorElement: <RouteError />,
    children: [
      { index: true, element: <MatchupsPage /> },
      { path: "trade", element: <TradeBuilderPage /> },
      { path: "trade/:long/:short", element: <TradePage /> },
      { path: "portfolio", element: <PortfolioPage /> },
      { path: "how-it-works", element: <HowItWorksPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
