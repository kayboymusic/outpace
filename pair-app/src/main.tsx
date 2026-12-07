import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "./styles/tokens.css";
import "./styles/app.css";
import { Providers } from "./app/providers";
import { router } from "./app/router";
import "./stores/appStore"; // applies the saved theme before first paint

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Providers><RouterProvider router={router} /></Providers>
  </StrictMode>,
);
